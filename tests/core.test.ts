import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseEuro, formatEuro, parseDec, decToString, valueCents } from '../src/core/money';
import { FinanzasApp, MemoryPersistence } from '../src/core/app';
import { Ledger } from '../src/core/ledger';
import { saveTx, swapChanges, deleteTx, valuationFrom } from '../src/core/actions';
import { demoOps, DEMO_CUTOFF } from '../src/core/demo';
import { exportCsv, previewCsv, importChanges } from '../src/core/csv';
import { buildBackup, parseBackup, planRestore } from '../src/core/backup';
import { NodeFolder, syncthingCopy } from './nodeFolder';
import type { FolderAdapter } from '../src/core/sync';

const none: FolderAdapter = { kind: 'none', status: async () => ({ configured: false, ok: false }), list: async () => [], read: async () => '', write: async () => {} };
const mk = (folder: FolderAdapter = none, name = 'A') => new FinanzasApp(new MemoryPersistence(), folder, { deviceName: name, autoFlushMs: -1 }).init();

describe('importes', () => {
  it('interpreta formatos españoles e internacionales', () => {
    expect(parseEuro('12,5')).toBe(1250);
    expect(parseEuro('1.234,56')).toBe(123456);
    expect(parseEuro('1234.56')).toBe(123456);
    expect(parseEuro('0,07')).toBe(7);
    expect(parseEuro('-3')).toBe(-300);
    expect(parseEuro('2,005')).toBe(201);
    expect(parseEuro('abc')).toBeNull();
    expect(formatEuro(123456)).toBe('1.234,56 €');
    expect(formatEuro(-50)).toBe('−0,50 €');
  });
  it('unidades exactas', () => {
    expect(decToString(parseDec('0,00082787')!)).toBe('0.00082787');
    expect(decToString(parseDec('25.13')! + parseDec('0.000001')!)).toBe('25.130001');
    expect(valueCents(parseDec('0.00082787')!, parseDec('58426.7')!)).toBe(4837);
  });
});

describe('escenario de la definición de completado', () => {
  it('gasto, ingreso, traspaso, venta BTC → compra MSCI y devolución parcial cuadran', async () => {
    const app = await mk();
    await app.importOps(demoOps());
    let l = new Ledger(app.store);
    const w0 = l.worth();
    expect(w0.liquid).toBe(63702);
    expect(w0.total).toBe(63702 + 30920 + 8418 + 6354);
    const day = '2026-11-20';
    await saveTx(app, l, { type: 'gasto', date: day, amountCents: 1250, accountId: 'acc-efectivo', categoryId: 'cat-alimentacion', notes: 'Menú' });
    await saveTx(app, l, { type: 'ingreso', date: day, amountCents: 10000, accountId: 'acc-efectivo', categoryId: 'cat-in-familia' });
    await saveTx(app, l, { type: 'traspaso', date: day, amountCents: 20000, accountId: 'acc-efectivo', toAccountId: 'demo-acc-tr' });
    l = new Ledger(app.store);
    const sw = swapChanges(l, {
      date: day,
      sell: { positionId: 'demo-pos-btc', units: '0.00082787', amountCents: 6000, feeCents: 10, accountId: 'demo-acc-binance' },
      buy: { positionId: 'demo-pos-msci', units: '4.5', amountCents: 5990, feeCents: 0, accountId: 'demo-acc-myi' },
    });
    await app.commit(sw.changes);
    l = new Ledger(app.store);
    const loanId = 'L1';
    await app.put('loan', loanId, { person: 'Israel', concept: 'Entradas', date: day, amountCents: 3000, accountId: 'acc-efectivo' });
    l = new Ledger(app.store);
    await saveTx(app, l, { type: 'devolucion', date: '2026-11-22', amountCents: 1000, accountId: 'acc-efectivo', loanId });
    l = new Ledger(app.store);
    await expect(saveTx(app, l, { type: 'devolucion', date: '2026-11-22', amountCents: 2500, accountId: 'acc-efectivo', loanId })).rejects.toThrow(/supera/);

    const bal = (id: string) => l.accountBalance(l.account(id)!);
    expect(bal('acc-efectivo')).toBe(34500 - 1250 + 10000 - 20000 - 3000 + 1000);
    expect(bal('demo-acc-tr')).toBe(29195 + 20000);
    expect(bal('demo-acc-binance')).toBe(0); // 60 € − 0,10 comisión → traspasados 59,90 a MyInvestor
    expect(bal('demo-acc-myi')).toBe(7 + 5990 - 5990);
    const btc = l.positionState(l.position('demo-pos-btc')!);
    const msci = l.positionState(l.position('demo-pos-msci')!);
    expect(btc.units).toBe(0n);
    expect(decToString(msci.units)).toBe('29.63');
    const totals = l.periodTotals('2026-11-01', '2026-11-30');
    expect(totals.income).toBe(10000); // ni la venta, ni el traspaso, ni la devolución cuentan como ingreso
    expect(totals.expense).toBe(1250); // ni la compra ni el préstamo cuentan como gasto
    expect(totals.fees).toBe(10);
    const loan = l.loanStates().find(s => s.id === loanId)!;
    expect(loan.pendingCents).toBe(2000);
    expect(loan.status).toBe('parcial');
    // el patrimonio: ahorro + revalorización − comisiones explica la variación
    const v = l.variation('2026-11-01', '2026-11-30');
    expect(v.change).toBe(v.savings + v.reval - v.fees + v.adjust + v.openings);
    // borrar una pata de la compraventa borra las tres
    await deleteTx(app, l, sw.changes[0].rid);
    l = new Ledger(app.store);
    expect(l.txs.filter(t => t.linkId === sw.linkId)).toHaveLength(0);
  });

  it('objetivos iniciales 15/75/10 desde el primer uso', async () => {
    const app = await mk();
    const l = new Ledger(app.store);
    expect(l.targets).toEqual({ liquidBp: 1500, fundsBp: 7500, otherBp: 1000 });
    await app.importOps(demoOps());
    const a = new Ledger(app.store).allocation();
    expect(a.rows.map(r => r.targetPct)).toEqual([15, 75, 10]);
    const liq = a.rows[0];
    expect(liq.devCents).toBe(liq.real - Math.round(a.base * 0.15));
  });

  it('valoración manual por valor total', async () => {
    const app = await mk(); await app.importOps(demoOps());
    const l = new Ledger(app.store);
    const v = valuationFrom(l, 'demo-pos-msci', '2026-11-24', { totalCents: 31555 });
    await app.put('valuation', 'v1', v);
    expect(new Ledger(app.store).positionState(l.position('demo-pos-msci')!).valueCents).toBe(31555);
  });
});

describe('demo del Excel', () => {
  it('carga sin duplicar y separa préstamos', async () => {
    const app = await mk();
    const n1 = await app.importOps(demoOps());
    const n2 = await app.importOps(demoOps());
    expect(n1).toBeGreaterThan(100); expect(n2).toBe(0);
    const l = new Ledger(app.store);
    expect(l.txs.filter(t => t.type === 'gasto' && /mamá comprar comida/i.test(t.notes ?? ''))).toHaveLength(0);
    expect(l.loanStates().every(s => s.status === 'devuelto')).toBe(true);
    expect(l.loansPending()).toBe(0);
    // movimientos previos a la fecha de corte no alteran el saldo inicial
    expect(l.accountBalance(l.account('acc-efectivo')!)).toBe(34500);
    expect(l.txs.some(t => t.date < DEMO_CUTOFF)).toBe(true);
    await app.removeDemo();
    const l2 = new Ledger(app.store);
    expect(l2.txs).toHaveLength(0);
    expect(l2.accounts).toHaveLength(1);
  });
});

describe('sincronización por carpeta (Syncthing)', () => {
  let dirA: string, dirB: string;
  beforeEach(() => { dirA = mkdtempSync(path.join(tmpdir(), 'syncA-')); dirB = mkdtempSync(path.join(tmpdir(), 'syncB-')); });

  it('movimientos creados sin conexión en ambos aparecen una sola vez en los dos', async () => {
    const fa = new NodeFolder(dirA), fb = new NodeFolder(dirB);
    const A = await mk(fa, 'Móvil'), B = await mk(fb, 'PC');
    await saveTx(A, new Ledger(A.store), { type: 'gasto', date: '2026-11-24', amountCents: 450, accountId: 'acc-efectivo', categoryId: 'cat-ocio', notes: 'Cerveza (móvil)' });
    await saveTx(B, new Ledger(B.store), { type: 'gasto', date: '2026-11-24', amountCents: 450, accountId: 'acc-efectivo', categoryId: 'cat-ocio', notes: 'Cerveza (PC)' });
    await A.sync(); await B.sync();
    // Syncthing transfiere en ambos sentidos
    await syncthingCopy(dirA, dirB); await syncthingCopy(dirB, dirA);
    const ra = await A.sync(), rb = await B.sync();
    expect(ra.ops).toBe(1); expect(rb.ops).toBe(1);
    for (const app of [A, B]) {
      const notes = new Ledger(app.store).txs.map(t => t.notes).sort();
      expect(notes).toEqual(['Cerveza (PC)', 'Cerveza (móvil)']);
    }
    // volver a leer no duplica
    A.meta.applied = []; const again = await A.ingest();
    expect(again.ops).toBe(0);
    expect(new Ledger(A.store).txs).toHaveLength(2);
    expect(A.meta.lastApplied?.devices).toContain('PC');
    expect(A.meta.peers[B.meta.deviceId]?.name).toBe('PC');
  });

  it('edición simultánea del mismo movimiento: mismo resultado en ambos, aviso y elección', async () => {
    const fa = new NodeFolder(dirA), fb = new NodeFolder(dirB);
    const A = await mk(fa, 'Móvil'), B = await mk(fb, 'PC');
    const id = await saveTx(A, new Ledger(A.store), { type: 'gasto', date: '2026-11-24', amountCents: 1000, accountId: 'acc-efectivo', categoryId: 'cat-ocio', notes: 'Cena' });
    await A.sync(); await syncthingCopy(dirA, dirB); await B.sync();
    expect(B.store.get('tx', id)?.amountCents).toBe(1000);
    // ambos editan sin conexión
    await A.put('tx', id, { ...A.store.get('tx', id)!, amountCents: 1100, notes: 'Cena (A)' });
    await new Promise(r => setTimeout(r, 5));
    await B.put('tx', id, { ...B.store.get('tx', id)!, amountCents: 1200, notes: 'Cena (B)' });
    await A.sync(); await B.sync();
    await syncthingCopy(dirA, dirB); await syncthingCopy(dirB, dirA);
    await A.sync(); await B.sync();
    expect(A.store.get('tx', id)).toEqual(B.store.get('tx', id));
    expect(A.store.get('tx', id)?.notes).toBe('Cena (B)'); // gana la edición más reciente
    expect(A.store.openConflicts()).toHaveLength(1);
    expect(B.store.openConflicts()).toHaveLength(1);
    // en A el usuario elige la otra versión
    const c = A.store.openConflicts()[0];
    await A.resolveConflict(c, c.loserId);
    expect(A.store.get('tx', id)?.notes).toBe('Cena (A)');
    await A.sync(); await syncthingCopy(dirA, dirB); await B.sync();
    expect(B.store.get('tx', id)?.notes).toBe('Cena (A)');
    expect(B.store.openConflicts()).toHaveLength(0); // la elección cierra el aviso también en el otro
  });

  it('archivo a medio transferir se reintenta y los cambios previos a configurar la carpeta se envían', async () => {
    const off: FolderAdapter = { ...none };
    const pers = new MemoryPersistence();
    const A0 = await new FinanzasApp(pers, off, { autoFlushMs: -1 }).init();
    await saveTx(A0, new Ledger(A0.store), { type: 'ingreso', date: '2026-11-24', amountCents: 500, accountId: 'acc-efectivo', categoryId: 'cat-in-otros' });
    // se configura la carpeta después
    const A = await new FinanzasApp(pers, new NodeFolder(dirA), { autoFlushMs: -1 }).init();
    expect(A.meta.pending.length).toBe(1);
    await A.sync();
    expect(A.meta.pending.length).toBe(0);
    const fb = new NodeFolder(dirB); const B = await mk(fb, 'PC');
    await syncthingCopy(dirA, dirB);
    // corromper un archivo como si estuviera a medias
    const { promises: fs } = await import('node:fs');
    const devDir = path.join(dirB, 'FinanzasSync/v1', A.meta.deviceId);
    const f = (await fs.readdir(devDir)).find(n => n !== 'device.json')!;
    const good = await fs.readFile(path.join(devDir, f), 'utf8');
    await fs.writeFile(path.join(devDir, f), good.slice(0, 30));
    expect((await B.sync()).ops).toBe(0);
    await fs.writeFile(path.join(devDir, f), good);
    expect((await B.sync()).ops).toBe(1);
  });

  it('persistencia: el estado se reconstruye al reabrir', async () => {
    const pers = new MemoryPersistence();
    const A = await new FinanzasApp(pers, none, { autoFlushMs: -1 }).init();
    await A.importOps(demoOps());
    const t1 = new Ledger(A.store).worth().total;
    const A2 = await new FinanzasApp(pers, none, { autoFlushMs: -1 }).init();
    expect(new Ledger(A2.store).worth().total).toBe(t1);
    expect(A2.meta.deviceId).toBe(A.meta.deviceId);
  });
});

describe('CSV', () => {
  it('exporta e importa sin duplicar y conserva duplicados legítimos', async () => {
    const A = await mk();
    await A.importOps(demoOps());
    const csv = exportCsv(new Ledger(A.store));
    // reimportar el propio CSV: todo es duplicado (mismo id)
    const p1 = previewCsv(csv, new Ledger(A.store), 'acc-efectivo');
    expect(p1.summary.nuevo).toBe(0);
    expect(p1.summary.error).toBe(0);
    expect(p1.summary.duplicado).toBe(p1.rows.length);
    // en una app vacía todo es nuevo, incluidos dos movimientos idénticos de 5 € el 17/07 (100 montaditos)
    const B = await mk();
    await B.put('account', 'demo-acc-tr', { name: 'Cash Trade Republic', platform: 'Trade Republic', kind: 'broker', openingCents: 0, openingDate: '2000-01-01' });
    await B.put('account', 'demo-acc-myi', { name: 'Cash MyInvestor', platform: 'MyInvestor', kind: 'broker', openingCents: 0, openingDate: '2000-01-01' });
    const lb = new Ledger(B.store);
    const p2 = previewCsv(csv, lb, 'acc-efectivo');
    expect(p2.summary.nuevo).toBe(p1.rows.length);
    const ch = importChanges(p2, () => Math.random().toString(36).slice(2), new Set());
    await B.commit(ch);
    const l2 = new Ledger(B.store);
    expect(l2.txs.filter(t => t.date === '2026-07-17' && t.amountCents === 500)).toHaveLength(2);
    const ta = new Ledger(A.store).periodTotals('2000-01-01', '2100-01-01'), tb = l2.periodTotals('2000-01-01', '2100-01-01');
    expect([tb.income, tb.expense]).toEqual([ta.income, ta.expense]); // préstamos y devoluciones van en la copia JSON, no en el CSV
    // CSV externo sin id: detecta el duplicado existente, pero la segunda fila idéntica es nueva
    const ext = 'Fecha;Tipo;Importe;Cuenta;Categoría;Notas\n17/07/2026;gasto;5,00;Efectivo;Ocio;100 montaditos con Israel\n17/07/2026;gasto;5,00;Efectivo;Ocio;100 montaditos con Israel\n17/07/2026;gasto;5,00;Efectivo;Ocio;100 montaditos con Israel\nxx;gasto;5;Efectivo;Ocio;\n01/08/2026;gasto;7;Efectivo;Mascotas;Pienso\n';
    const p3 = previewCsv(ext, l2, 'acc-efectivo');
    expect(p3.rows.map(r => r.status)).toEqual(['duplicado', 'duplicado', 'nuevo', 'error', 'nuevo']);
    expect(p3.rows[4].warnings.join()).toMatch(/Mascotas/);
  });
});

describe('copia completa', () => {
  it('restaura cuentas, movimientos, inversiones, préstamos, categorías, objetivos e histórico con sus relaciones', async () => {
    const A = await mk();
    await A.importOps(demoOps());
    let l = new Ledger(A.store);
    await A.put('settings', 'targets', { liquidBp: 2000, fundsBp: 7000, otherBp: 1000 });
    await A.commit(swapChanges(l, { date: '2026-11-20', sell: { positionId: 'demo-pos-btc', units: '0.0004', amountCents: 3000, feeCents: 0, accountId: 'demo-acc-binance' }, buy: { positionId: 'demo-pos-msci', units: '2', amountCents: 3000, feeCents: 0, accountId: 'demo-acc-myi' } }).changes);
    const text = JSON.stringify(buildBackup(A.store));
    const before = new Ledger(A.store);
    const B = await mk();
    await saveTx(B, new Ledger(B.store), { type: 'gasto', date: '2026-11-01', amountCents: 999, accountId: 'acc-efectivo', categoryId: 'cat-ocio' });
    const plan = planRestore(B.store, parseBackup(text));
    expect(plan.warnings).toEqual([]);
    expect(plan.removed).toBe(1);
    await B.commit(plan.changes);
    const after = new Ledger(B.store);
    expect(after.worth()).toEqual(before.worth());
    expect(after.targets).toEqual({ liquidBp: 2000, fundsBp: 7000, otherBp: 1000 });
    expect(after.loanStates().map(s => s.repaidCents)).toEqual(before.loanStates().map(s => s.repaidCents));
    expect(B.store.list('snapshot')).toHaveLength(5);
    const linked = after.txs.filter(t => t.linkId);
    expect(linked).toHaveLength(3);
    expect(new Set(linked.map(t => t.linkId)).size).toBe(1);
    expect(() => parseBackup('{"x":1}')).toThrow();
  });
});

describe('v1.1: Alcohol, presupuestos y valoraciones', () => {
  it('Alcohol existe desde el inicio y Ocio cambia sus ejemplos sin duplicar', async () => {
    const A = await mk();
    const l = new Ledger(A.store);
    expect(l.category('cat-alcohol')?.name).toBe('Alcohol');
    expect(l.category('cat-ocio')?.examples).toMatch(/sin alcohol/);
    expect(l.categories.filter(c => c.name === 'Ocio')).toHaveLength(1);
    expect(A.store.openConflicts()).toHaveLength(0);
  });
  it('la reclasificación es determinista: hecha en dos dispositivos no crea conflictos ni duplicados', async () => {
    const { mkdtempSync } = await import('node:fs');
    const dA = mkdtempSync(path.join(tmpdir(), 'alcA-')), dB = mkdtempSync(path.join(tmpdir(), 'alcB-'));
    const A = await mk(new NodeFolder(dA), 'Móvil'), B = await mk(new NodeFolder(dB), 'PC');
    const id1 = await saveTx(A, new Ledger(A.store), { type: 'gasto', date: '2026-11-01', amountCents: 280, accountId: 'acc-efectivo', categoryId: 'cat-ocio', notes: 'Cervezas con Isra' });
    await saveTx(A, new Ledger(A.store), { type: 'gasto', date: '2026-11-01', amountCents: 900, accountId: 'acc-efectivo', categoryId: 'cat-ocio', notes: 'Cine' });
    await A.sync(); await syncthingCopy(dA, dB); await B.sync();
    const { ocioCandidates, reclassifyOps } = await import('../src/core/alcohol');
    const cA = ocioCandidates(new Ledger(A.store));
    expect(cA.likely.map(t => t.notes)).toEqual(['Cervezas con Isra']);
    expect(cA.others.map(t => t.notes)).toEqual(['Cine']);
    // ambos confirman la misma selección sin conexión
    await A.importOps(reclassifyOps(A.store, [id1]));
    await B.importOps(reclassifyOps(B.store, [id1]));
    await A.sync(); await B.sync(); await syncthingCopy(dA, dB); await syncthingCopy(dB, dA); await A.sync(); await B.sync();
    for (const X of [A, B]) {
      expect(X.store.get('tx', id1)?.categoryId).toBe('cat-alcohol');
      expect(X.store.openConflicts()).toHaveLength(0);
      expect(new Ledger(X.store).txs).toHaveLength(2);
    }
  });
  it('presupuesto mensual y aviso de valoraciones antiguas', async () => {
    const A = await mk(); await A.importOps(demoOps());
    await A.put('category', 'cat-alcohol', { ...A.store.get('category', 'cat-alcohol')!, budgetCents: 4000 });
    await saveTx(A, new Ledger(A.store), { type: 'gasto', date: '2026-11-10', amountCents: 3500, accountId: 'acc-efectivo', categoryId: 'cat-alcohol' });
    const b = new Ledger(A.store).budgets('2026-11-27')[0];
    expect([b.cat.name, b.spent, b.left, Math.round(b.pct)]).toEqual(['Alcohol', 3500, 500, 88]);
    const stale = new Ledger(A.store).staleValuations(15, '2026-11-27');
    expect(stale.map(s => s.pos.name).sort()).toEqual(['Bitcoin', 'EORS EUR', 'Fondo MSCI World']);
    expect(stale[0].age).toBe(54);
    expect(new Ledger(A.store).staleValuations(60, '2026-11-27')).toHaveLength(0);
  });
  it('la demo clasifica las cervezas del Excel como Alcohol', async () => {
    const A = await mk(); await A.importOps(demoOps());
    const l = new Ledger(A.store);
    const alc = l.txs.filter(t => t.categoryId === 'cat-alcohol');
    expect(alc.some(t => /Cervezas con Isra/.test(t.notes ?? ''))).toBe(true);
    expect(l.txs.find(t => t.notes === 'Lunacid')?.categoryId).toBe('cat-ocio');
  });
});

describe('v1.2: movimientos fijos', async () => {
  const R = await import('../src/core/recurring');
  const base = { name: 'Gimnasio', type: 'gasto' as const, amountCents: 3500, accountId: 'acc-efectivo', categoryId: 'cat-estilo-vida', freq: 'mensual' as const, day: 31, startDate: '2026-01-31', generateFrom: '2026-01-31' };
  it('fechas: día 31, anual y cada N meses, fin y número de cobros', () => {
    expect(R.occurrences(base, '2026-01-01', '2026-04-30').map(o => o.date)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    expect(R.occurrences({ ...base, freq: 'anual', day: 15, startDate: '2025-03-15' }, '2025-01-01', '2027-12-31').map(o => o.date)).toEqual(['2025-03-15', '2026-03-15', '2027-03-15']);
    expect(R.occurrences({ ...base, freq: 'cadaN', everyMonths: 3, day: 10, startDate: '2026-01-10' }, '2026-01-01', '2026-12-31').map(o => o.date)).toEqual(['2026-01-10', '2026-04-10', '2026-07-10', '2026-10-10']);
    expect(R.occurrences({ ...base, maxCount: 2 }, '2026-01-01', '2026-12-31')).toHaveLength(2);
    expect(R.occurrences({ ...base, endDate: '2026-03-01' }, '2026-01-01', '2026-12-31')).toHaveLength(2);
    expect(R.monthlyEquivalent({ ...base, freq: 'anual', amountCents: 4990 })).toBe(416);
    expect(R.describeFreq({ ...base, day: 5 })).toBe('El día 5 de cada mes');
  });
  it('registra los vencidos una sola vez, sin atrasados si no se piden, y respeta los borrados', async () => {
    const A = await mk();
    await A.put('recurring', 'gym', { ...base, day: 5, startDate: '2026-09-05', generateFrom: '2026-11-01' });
    const r1 = await A.runRecurring('2026-11-28');
    expect(r1.created.map(c => c.date)).toEqual(['2026-11-05']); // septiembre y octubre no (sin atrasados)
    expect((await A.runRecurring('2026-11-28')).created).toHaveLength(0);
    const l = new Ledger(A.store);
    const t = l.txs.find(x => x.recurringId === 'gym')!;
    expect([t.id, t.type, t.amountCents, t.notes]).toEqual(['rec-gym-2026-11', 'gasto', 3500, 'Gimnasio']);
    expect(l.accountBalance(l.account('acc-efectivo')!)).toBe(-3500);
    await A.del('tx', t.id); // el usuario borra el cobro de este mes
    expect((await A.runRecurring('2026-11-28')).created).toHaveLength(0);
    expect((await A.runRecurring('2026-12-06')).created.map(c => c.date)).toEqual(['2026-12-05']);
    // con atrasados
    const B = await mk();
    await B.put('recurring', 'gym', { ...base, day: 5, startDate: '2026-09-05', generateFrom: '2026-09-05' });
    expect((await B.runRecurring('2026-11-28')).created.map(c => c.date)).toEqual(['2026-09-05', '2026-10-05', '2026-11-05']);
  });
  it('si móvil y PC registran el mismo cobro, al sincronizar queda uno y sin conflictos', async () => {
    const { mkdtempSync } = await import('node:fs');
    const dA = mkdtempSync(path.join(tmpdir(), 'recA-')), dB = mkdtempSync(path.join(tmpdir(), 'recB-'));
    const A = await mk(new NodeFolder(dA), 'Móvil'), B = await mk(new NodeFolder(dB), 'PC');
    await A.put('recurring', 'prime', { ...base, name: 'Amazon Prime', amountCents: 499, categoryId: 'cat-suscripciones', day: 12, startDate: '2026-11-12', generateFrom: '2026-11-12' });
    await A.sync(); await syncthingCopy(dA, dB); await B.sync();
    await A.runRecurring('2026-12-20'); await B.runRecurring('2026-12-20');
    await A.sync(); await B.sync(); await syncthingCopy(dA, dB); await syncthingCopy(dB, dA); await A.sync(); await B.sync();
    for (const X of [A, B]) {
      expect(new Ledger(X.store).txs.filter(t => t.recurringId === 'prime').map(t => t.date)).toEqual(['2026-12-12', '2026-11-12']);
      expect(X.store.openConflicts()).toHaveLength(0);
    }
  });
  it('confirmación, aportaciones con participaciones estimadas e ingresos', async () => {
    const A = await mk(); await A.importOps(demoOps());
    await A.put('recurring', 'luz', { ...base, name: 'Luz', day: 3, startDate: '2026-11-03', generateFrom: '2026-11-03', confirm: true });
    await A.put('recurring', 'aport', { name: 'Aportación MSCI', type: 'aportacion', amountCents: 5000, accountId: 'demo-acc-myi', positionId: 'demo-pos-msci', freq: 'mensual', day: 5, startDate: '2026-11-05', generateFrom: '2026-11-05' });
    await A.put('recurring', 'nomina', { name: 'Nómina', type: 'ingreso', amountCents: 120000, accountId: 'acc-efectivo', categoryId: 'cat-in-trabajo', freq: 'mensual', day: 28, startDate: '2026-11-28', generateFrom: '2026-11-28' });
    const r = await A.runRecurring('2026-11-28');
    expect(r.created.map(c => c.rule.name).sort()).toEqual(['Aportación MSCI', 'Nómina']);
    expect(r.pending.map(p => [p.rule.name, p.reason])).toEqual([['Luz', 'confirmar']]);
    const l = new Ledger(A.store);
    const ap = l.txs.find(t => t.recurringId === 'aport')!;
    expect(ap.type).toBe('compra'); expect(ap.unitsPending).toBe(true);
    expect(Number(ap.units)).toBeCloseTo(5000 / 100 / (30920 / 100 / 25.13), 4); // 50 € al precio de 12,30 €/part.
    expect(l.accountBalance(l.account('demo-acc-myi')!)).toBe(7 - 5000);
    expect(l.periodTotals('2026-11-01', '2026-11-30').income).toBe(120000);
  });
  it('avisa si un cobro previsto dejará una cuenta en negativo', async () => {
    const A = await mk(); await A.importOps(demoOps());
    const day = new Date(); day.setDate(day.getDate() + 3);
    const d = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    await A.put('recurring', 'gym', { ...base, accountId: 'demo-acc-myi', day: day.getDate(), startDate: d, generateFrom: d });
    const w = R.forecastShortfalls(A.store, new Ledger(A.store), 31);
    expect(w).toHaveLength(1);
    expect([w[0].accountId, w[0].date, w[0].needed]).toEqual(['demo-acc-myi', d, 3493]);
    expect(R.upcoming(A.store, 31)[0].rule.name).toBe('Gimnasio');
  });
});
