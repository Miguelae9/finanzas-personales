import { useMemo, useState } from 'react';
import { useApp, type Sheet as SheetT } from './ctx';
import { Sheet, AmountInput, Field, Seg, Money, amountStr, toCents } from './components';
import { saveTx, deleteTx, swapChanges, checkLoan, valuationFrom, ValidationError } from '../core/actions';
import { uid } from '../core/store';
import { today, formatDate, type Tx, type AccountKind, type AssetClass, type Category } from '../core/types';
import { parseDec, formatDec, decToString, formatEuro, priceFrom } from '../core/money';
import { ASSET_CLASS_LABEL } from '../core/ledger';
import { ocioCandidates, reclassifyOps } from '../core/alcohol';
import { describeFreq, occurrences, nextOccurrence } from '../core/recurring';
import type { Recurring, RecurringType, RecurringFreq } from '../core/types';
import { valueCents } from '../core/money';

function useSubmit() {
  const { open, toast } = useApp();
  const [err, setErr] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try { setErr(null); await fn(); open(null); toast(ok); }
    catch (e: any) { setErr(e instanceof ValidationError ? e.message : `Error: ${e?.message ?? e}`); }
  };
  return { err, setErr, run };
}
const Err = ({ e }: { e: string | null }) => (e ? <p className="err" role="alert">{e}</p> : null);
const lastAcc = { get: (k: string) => { try { return localStorage.getItem('last-acc-' + k) ?? undefined; } catch { return undefined; } }, set: (k: string, v: string) => { try { localStorage.setItem('last-acc-' + k, v); } catch { /* */ } } };

function AccountChips({ value, onChange, label = 'Cuenta' }: { value?: string; onChange: (id: string) => void; label?: string }) {
  const { l } = useApp();
  const accs = l.accountStates();
  return (
    <div className="f" style={{ marginBottom: 14 }} role="radiogroup" aria-label={label}>
      <span className="flabel">{label}</span>
      <div className="chips">
        {accs.map(a => (
          <button type="button" key={a.id} role="radio" aria-checked={value === a.id} className={`chip ${value === a.id ? 'on' : ''}`} onClick={() => onChange(a.id)}>
            <span className="ellipsis">{a.acc.name}</span> <span className="dim small num">{formatEuro(a.balanceCents)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function AccountSelect({ value, onChange, label, exclude }: { value?: string; onChange: (id: string) => void; label: string; exclude?: string }) {
  const { l } = useApp();
  return (
    <Field label={label}>
      <select className="in" value={value ?? ''} onChange={e => onChange(e.target.value)} aria-label={label}>
        <option value="" disabled>Elige…</option>
        {l.accountStates().filter(a => a.id !== exclude).map(a => <option key={a.id} value={a.id}>{a.acc.name} · {a.acc.platform} ({formatEuro(a.balanceCents)})</option>)}
      </select>
    </Field>
  );
}

// ---------------- gasto / ingreso ----------------
export function TxForm({ type: initialType, id }: { type: 'gasto' | 'ingreso'; id?: string }) {
  const { app, l, open } = useApp();
  const ex = id ? l.txs.find(t => t.id === id) : undefined;
  const [type, setType] = useState<'gasto' | 'ingreso'>((ex?.type as any) ?? initialType);
  const [amount, setAmount] = useState(amountStr(ex?.amountCents));
  const [acc, setAcc] = useState<string | undefined>(ex?.accountId ?? (l.account(lastAcc.get(type)) ? lastAcc.get(type) : l.accounts[0]?.id));
  const [cat, setCat] = useState<string | undefined>(ex?.categoryId);
  const [date, setDate] = useState(ex?.date ?? today());
  const [notes, setNotes] = useState(ex?.notes ?? '');
  const [help, setHelp] = useState(false);
  const { err, run } = useSubmit();
  const cats = l.categories.filter(c => c.kind === type && (!c.archived || c.id === cat));
  const submit = () => run(async () => {
    const cents = toCents(amount);
    if (cents === null || cents <= 0) throw new ValidationError('Escribe un importe mayor que 0.');
    const t: Tx = { type, date, amountCents: cents, accountId: acc!, categoryId: cat, notes: notes.trim() || undefined, recurringId: ex?.recurringId };
    await saveTx(app, l, t, id);
    lastAcc.set(type, acc!);
  }, id ? 'Cambios guardados' : type === 'gasto' ? 'Gasto registrado' : 'Ingreso registrado');
  return (
    <Sheet title={id ? `Editar ${type}` : type === 'gasto' ? 'Nuevo gasto' : 'Nuevo ingreso'} onClose={() => open(null)}>
      {ex?.recurringId && <p className="tiny muted" style={{ marginTop: 0 }}>🔁 Generado por «{l.recurrings.find(r => r.id === ex.recurringId)?.name ?? 'un movimiento fijo'}». Si lo cambias, solo afecta a este mes.</p>}
      {!id && <div style={{ marginBottom: 12 }}><Seg value={type} options={[['gasto', 'Gasto'], ['ingreso', 'Ingreso']]} onChange={v => { setType(v); setCat(undefined); }} /></div>}
      <AmountInput value={amount} onChange={setAmount} autoFocus={!id} id="importe" />
      <AccountChips value={acc} onChange={setAcc} label={type === 'gasto' ? 'Cuenta (de dónde sale)' : 'Cuenta (dónde entra)'} />
      <div className="f" style={{ marginBottom: 14 }}>
        <span className="flabel" id="catlbl">Categoría
          <button type="button" className="help" aria-label="¿Qué categoría pongo?" title="¿Qué categoría pongo?" aria-expanded={help} onClick={() => setHelp(!help)}>?</button>
        </span>
        {help && <div className="helpbox" role="note"><dl>{cats.map(c => <FragmentRow key={c.id} c={c} />)}</dl></div>}
        <div className="catgrid" role="radiogroup" aria-labelledby="catlbl">
          {cats.map(c => (
            <button type="button" key={c.id} role="radio" aria-checked={cat === c.id} className={`cat ${cat === c.id ? 'on' : ''}`} onClick={() => setCat(c.id)}>
              <span className="e" aria-hidden>{c.icon}</span>{c.name}
            </button>
          ))}
        </div>
      </div>
      <div className="grid2">
        <Field label="Fecha"><input className="in" type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
        <Field label="Notas (opcional)"><input className="in" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Ej.: cena con Isra" /></Field>
      </div>
      <Err e={err} />
      <div className="btns">
        <button className="btn primary" onClick={submit}>Guardar</button>
        {id && <DeleteBtn id={id} />}
      </div>
    </Sheet>
  );
}
function FragmentRow({ c }: { c: Category }) { return <><dt>{c.icon} {c.name}</dt><dd>{c.examples || '—'}</dd></>; }

function DeleteBtn({ id }: { id: string }) {
  const { app, l, open, toast } = useApp();
  const [sure, setSure] = useState(false);
  const t = l.txs.find(x => x.id === id);
  const linked = t?.linkId ? l.txs.filter(x => x.linkId === t.linkId).length : 1;
  return sure
    ? <button className="btn danger" onClick={async () => { await deleteTx(app, l, id); open(null); toast('Movimiento borrado'); }}>Confirmar borrado{linked > 1 ? ` (${linked} vinculados)` : ''}</button>
    : <button className="btn danger" onClick={() => setSure(true)}>Borrar</button>;
}

// ---------------- mover dinero ----------------
export function TransferForm({ id, from, to }: { id?: string; from?: string; to?: string }) {
  const { app, l, open } = useApp();
  const ex = id ? l.txs.find(t => t.id === id) : undefined;
  const [amount, setAmount] = useState(amountStr(ex?.amountCents));
  const [a, setA] = useState(ex?.accountId ?? from ?? 'acc-efectivo');
  const [b, setB] = useState(ex?.toAccountId ?? to ?? l.accounts.find(x => x.id !== (from ?? 'acc-efectivo'))?.id ?? '');
  const [fee, setFee] = useState(amountStr(ex?.feeCents));
  const [date, setDate] = useState(ex?.date ?? today());
  const [notes, setNotes] = useState(ex?.notes ?? '');
  const { err, run } = useSubmit();
  return (
    <Sheet title={id ? 'Editar traspaso' : 'Mover dinero'} onClose={() => open(null)}>
      <p className="muted small" style={{ marginTop: 0 }}>Pasa dinero entre tus cuentas (p. ej. de efectivo a Trade Republic). No cuenta como gasto ni como ingreso.</p>
      <AmountInput value={amount} onChange={setAmount} autoFocus={!id} />
      <div className="grid2">
        <AccountSelect label="Desde" value={a} onChange={setA} />
        <AccountSelect label="Hacia" value={b} onChange={setB} exclude={a} />
      </div>
      <div className="grid2">
        <Field label="Fecha"><input className="in" type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
        <AmountInput big={false} label="Comisión (opcional)" value={fee} onChange={setFee} />
      </div>
      <Field label="Notas (opcional)"><input className="in" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Ej.: ingreso en cajero" /></Field>
      <Err e={err} />
      <div className="btns">
        <button className="btn primary" onClick={() => run(async () => {
          const c = toCents(amount); if (c === null || c <= 0) throw new ValidationError('Escribe un importe mayor que 0.');
          const f = fee ? toCents(fee) : 0; if (f === null || f < 0) throw new ValidationError('La comisión no es válida.');
          await saveTx(app, l, { type: 'traspaso', date, amountCents: c, accountId: a, toAccountId: b, feeCents: f || undefined, notes: notes.trim() || undefined, linkId: ex?.linkId, recurringId: ex?.recurringId }, id);
        }, 'Traspaso guardado')}>Guardar</button>
        {id && <DeleteBtn id={id} />}
      </div>
    </Sheet>
  );
}

// ---------------- compra / venta / cambio ----------------
function Leg({ title, side, st, set, holdUnits }: { title: string; side: 'compra' | 'venta'; st: LegState; set: (s: LegState) => void; holdUnits?: bigint }) {
  const { l } = useApp();
  return (
    <div className="card" style={{ padding: 12, background: 'var(--bg)' }}>
      <h3>{title}</h3>
      <Field label="Inversión">
        <select className="in" value={st.positionId} onChange={e => { const p = l.position(e.target.value); set({ ...st, positionId: e.target.value, accountId: p?.accountId ?? st.accountId }); }}>
          <option value="" disabled>Elige…</option>
          {l.positionStates().map(p => <option key={p.id} value={p.id}>{p.pos.name} · {p.pos.platform} ({formatDec(p.units)} u.)</option>)}
        </select>
      </Field>
      <div className="grid2">
        <Field label="Unidades" extra={side === 'venta' && holdUnits !== undefined && holdUnits > 0n ? <button type="button" className="badge cyan" style={{ background: 'none', cursor: 'pointer' }} onClick={() => set({ ...st, units: decToString(holdUnits).replace('.', ',') })}>todas</button> : undefined}>
          <input className="in num" inputMode="decimal" value={st.units} onChange={e => set({ ...st, units: e.target.value.replace(/[^\d.,]/g, '') })} placeholder="0,00082787" />
        </Field>
        <AmountInput big={false} label={side === 'compra' ? 'Importe invertido' : 'Importe de la venta'} value={st.amount} onChange={v => set({ ...st, amount: v })} />
      </div>
      <div className="grid2">
        <AmountInput big={false} label="Comisión" value={st.fee} onChange={v => set({ ...st, fee: v })} />
        <AccountSelect label={side === 'compra' ? 'Se paga desde' : 'El dinero entra en'} value={st.accountId} onChange={v => set({ ...st, accountId: v })} />
      </div>
      {holdUnits !== undefined && side === 'venta' && <p className="tiny muted" style={{ margin: 0 }}>Tienes {formatDec(holdUnits)} unidades.</p>}
    </div>
  );
}
interface LegState { positionId: string; units: string; amount: string; fee: string; accountId: string }

export function TradeForm({ mode: m0, positionId, id }: { mode: 'compra' | 'venta' | 'cambio'; positionId?: string; id?: string }) {
  const { app, l, open } = useApp();
  const ex = id ? l.txs.find(t => t.id === id) : undefined;
  const [mode, setMode] = useState<'compra' | 'venta' | 'cambio'>((ex?.type as any) ?? m0);
  const p0 = l.position(ex?.positionId ?? positionId);
  const init = (pid?: string): LegState => { const p = l.position(pid); return { positionId: pid ?? '', units: ex ? (ex.units ?? '').replace('.', ',') : '', amount: amountStr(ex?.amountCents), fee: amountStr(ex?.feeCents), accountId: ex?.accountId ?? p?.accountId ?? '' }; };
  const [a, setA] = useState<LegState>(init(p0?.id));
  const [b, setB] = useState<LegState>({ positionId: '', units: '', amount: '', fee: '', accountId: '' });
  const [date, setDate] = useState(ex?.date ?? today());
  const [notes, setNotes] = useState(ex?.notes ?? '');
  const { err, run } = useSubmit();
  const held = (pid: string) => { const p = l.position(pid); return p ? l.positionState(p).units + (ex && ex.type === 'venta' && ex.positionId === pid ? parseDec(ex.units) ?? 0n : 0n) : undefined; };
  const leg = (s: LegState) => {
    const amountCents = toCents(s.amount); const feeCents = s.fee ? toCents(s.fee) : 0;
    if (amountCents === null || amountCents <= 0) throw new ValidationError('Indica el importe.');
    if (feeCents === null || feeCents < 0) throw new ValidationError('La comisión no es válida.');
    const u = parseDec(s.units); if (u === null || u <= 0n) throw new ValidationError('Indica las unidades.');
    return { positionId: s.positionId, units: decToString(u), amountCents, feeCents, accountId: s.accountId };
  };
  const preview = useMemo(() => {
    try { const s = leg(a); const pr = priceFrom(s.amountCents, parseDec(s.units)!); return pr ? `Precio implícito: ${formatDec(pr, 4)} €/unidad` : ''; } catch { return ''; }
  }, [a.units, a.amount]);
  return (
    <Sheet title={id ? `Editar ${mode}` : 'Comprar o vender inversión'} onClose={() => open(null)}>
      {!id && <div style={{ marginBottom: 12 }}><Seg value={mode} options={[['compra', 'Comprar'], ['venta', 'Vender'], ['cambio', 'Vender y comprar']]} onChange={setMode} /></div>}
      {ex?.unitsPending && <p className="note">🔁 Aportación periódica: las participaciones ({formatDec(parseDec(ex.units) ?? 0n, 6)}) son una estimación con el último precio conocido. Escribe las reales que te indica tu bróker y guarda.</p>}
      {mode === 'cambio' && <p className="muted small" style={{ marginTop: 0 }}>Para casos como Bitcoin → MSCI World: la venta y la compra quedan vinculadas. Si el dinero llega a una cuenta y la compra se paga desde otra, se añade el traspaso entre ellas.</p>}
      <Leg title={mode === 'compra' ? 'Compra' : 'Venta'} side={mode === 'compra' ? 'compra' : 'venta'} st={a} set={setA} holdUnits={mode !== 'compra' && a.positionId ? held(a.positionId) : undefined} />
      {preview && <p className="tiny muted" style={{ marginTop: -6 }}>{preview}</p>}
      {mode === 'cambio' && <Leg title="Compra" side="compra" st={b} set={setB} />}
      <div className="grid2">
        <Field label="Fecha"><input className="in" type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
        <Field label="Notas (opcional)"><input className="in" value={notes} onChange={e => setNotes(e.target.value)} /></Field>
      </div>
      <Err e={err} />
      <div className="btns">
        <button className="btn primary" onClick={() => run(async () => {
          if (mode === 'cambio') {
            const sw = swapChanges(l, { date, sell: leg(a), buy: leg(b), notes: notes.trim() || undefined });
            await app.commit(sw.changes);
          } else {
            const s = leg(a);
            if (mode === 'venta') { const h = held(s.positionId) ?? 0n; if (parseDec(s.units)! > h) throw new ValidationError('No puedes vender más unidades de las que tienes.'); }
            await saveTx(app, l, { type: mode, date, ...s, feeCents: s.feeCents || undefined, notes: notes.trim() || undefined, linkId: ex?.linkId, recurringId: ex?.recurringId }, id);
          }
        }, mode === 'cambio' ? 'Venta y compra registradas' : mode === 'compra' ? 'Compra registrada' : 'Venta registrada')}>Guardar</button>
        {id && <DeleteBtn id={id} />}
      </div>
    </Sheet>
  );
}

// ---------------- préstamos ----------------
export function LoanForm({ id }: { id?: string }) {
  const { app, l, open, toast } = useApp();
  const ex = id ? l.loans.find(x => x.id === id) : undefined;
  const [person, setPerson] = useState(ex?.person ?? '');
  const [concept, setConcept] = useState(ex?.concept ?? '');
  const [amount, setAmount] = useState(amountStr(ex?.amountCents));
  const [acc, setAcc] = useState(ex?.accountId ?? 'acc-efectivo');
  const [date, setDate] = useState(ex?.date ?? today());
  const [sure, setSure] = useState(false);
  const { err, run } = useSubmit();
  const people = [...new Set(l.loans.map(x => x.person))];
  const st = id ? l.loanStates().find(s => s.id === id) : undefined;
  return (
    <Sheet title={id ? 'Editar préstamo' : 'Nuevo préstamo'} onClose={() => open(null)}>
      <p className="muted small" style={{ marginTop: 0 }}>Dinero que prestas. Sale de tu cuenta, pero no es un gasto: queda como pendiente de cobrar.</p>
      <AmountInput value={amount} onChange={setAmount} autoFocus={!id} />
      <div className="grid2">
        <Field label="¿A quién?"><input className="in" list="people" value={person} onChange={e => setPerson(e.target.value)} placeholder="Mamá" /></Field>
        <Field label="Concepto"><input className="in" value={concept} onChange={e => setConcept(e.target.value)} placeholder="Comprar comida" /></Field>
      </div>
      <datalist id="people">{people.map(p => <option key={p} value={p} />)}</datalist>
      <AccountChips value={acc} onChange={setAcc} label="Sale de" />
      <Field label="Fecha"><input className="in" type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
      <Err e={err} />
      <div className="btns">
        <button className="btn primary" onClick={() => run(async () => {
          const c = toCents(amount); if (c === null || c <= 0) throw new ValidationError('Escribe un importe mayor que 0.');
          if (st && c < st.repaidCents) throw new ValidationError('El importe no puede ser menor que lo ya devuelto.');
          const loan = { person: person.trim(), concept: concept.trim(), date, amountCents: c, accountId: acc };
          checkLoan(loan, l);
          await app.put('loan', id ?? uid('l'), loan);
        }, 'Préstamo guardado')}>Guardar</button>
        {id && (sure
          ? <button className="btn danger" onClick={async () => { await app.commit([{ col: 'loan', rid: id, data: null }, ...(st?.repayments ?? []).map(r => ({ col: 'tx' as const, rid: r.id, data: null }))]); open(null); toast('Préstamo borrado'); }}>Confirmar (y sus devoluciones)</button>
          : <button className="btn danger" onClick={() => setSure(true)}>Borrar</button>)}
      </div>
    </Sheet>
  );
}

export function RepayForm({ loanId, id }: { loanId?: string; id?: string }) {
  const { app, l, open } = useApp();
  const ex = id ? l.txs.find(t => t.id === id) : undefined;
  const states = l.loanStates();
  const [lid, setLid] = useState(ex?.loanId ?? loanId ?? states.find(s => s.pendingCents > 0)?.id ?? '');
  const st = states.find(s => s.id === lid);
  const [amount, setAmount] = useState(amountStr(ex?.amountCents ?? st?.pendingCents));
  const [acc, setAcc] = useState(ex?.accountId ?? st?.loan.accountId ?? 'acc-efectivo');
  const [date, setDate] = useState(ex?.date ?? today());
  const { err, run } = useSubmit();
  return (
    <Sheet title={id ? 'Editar devolución' : 'Registrar devolución'} onClose={() => open(null)}>
      <p className="muted small" style={{ marginTop: 0 }}>Lo que te devuelven reduce lo pendiente y vuelve a tu cuenta. No cuenta como ingreso.</p>
      <Field label="Préstamo">
        <select className="in" value={lid} onChange={e => { setLid(e.target.value); const s = states.find(x => x.id === e.target.value); if (s && !id) { setAmount(amountStr(s.pendingCents)); setAcc(s.loan.accountId); } }}>
          <option value="" disabled>Elige…</option>
          {states.filter(s => s.pendingCents > 0 || s.id === lid).map(s => <option key={s.id} value={s.id}>{s.loan.person} · {s.loan.concept || 'sin concepto'} — pendiente {formatEuro(s.pendingCents)}</option>)}
        </select>
      </Field>
      <AmountInput value={amount} onChange={setAmount} label="Importe devuelto" />
      <AccountChips value={acc} onChange={setAcc} label="Entra en" />
      <Field label="Fecha"><input className="in" type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
      <Err e={err} />
      <div className="btns">
        <button className="btn primary" onClick={() => run(async () => {
          const c = toCents(amount); if (c === null || c <= 0) throw new ValidationError('Escribe un importe mayor que 0.');
          await saveTx(app, l, { type: 'devolucion', date, amountCents: c, accountId: acc, loanId: lid, notes: ex?.notes }, id);
        }, 'Devolución registrada')}>Guardar</button>
        {id && <DeleteBtn id={id} />}
      </div>
    </Sheet>
  );
}

// ---------------- cuentas e inversiones ----------------
const KINDS: Array<[AccountKind, string]> = [['efectivo', '💶 Efectivo'], ['banco', '🏦 Banco'], ['bolsillo', '👛 Bolsillo'], ['broker', '📊 Bróker'], ['cripto', '🪙 Cripto'], ['otro', '📁 Otro']];
export function AccountForm({ id }: { id?: string }) {
  const { app, l, open, toast } = useApp();
  const ex = l.account(id);
  const [name, setName] = useState(ex?.name ?? '');
  const [platform, setPlatform] = useState(ex?.platform ?? '');
  const [kind, setKind] = useState<AccountKind>(ex?.kind ?? 'banco');
  const [opening, setOpening] = useState(amountStr(ex?.openingCents ?? 0));
  const [od, setOd] = useState(ex?.openingDate ?? today());
  const [archived, setArchived] = useState(!!ex?.archived);
  const { err, run } = useSubmit();
  const used = id ? l.txs.some(t => t.accountId === id || t.toAccountId === id) || l.loans.some(x => x.accountId === id) || l.positions.some(p => p.accountId === id) : false;
  const platforms = [...new Set([...l.accounts.map(a => a.platform), ...l.positions.map(p => p.platform)])];
  return (
    <Sheet title={id ? 'Editar cuenta' : 'Nueva cuenta'} onClose={() => open(null)}>
      <Field label="Nombre"><input className="in" value={name} onChange={e => setName(e.target.value)} placeholder="Cash Trade Republic" autoFocus={!id} /></Field>
      <Field label="Plataforma (para agrupar)"><input className="in" list="platforms" value={platform} onChange={e => setPlatform(e.target.value)} placeholder="Trade Republic" /></Field>
      <datalist id="platforms">{platforms.map(p => <option key={p} value={p} />)}</datalist>
      <div className="f" style={{ marginBottom: 14 }}><span className="flabel">Tipo</span><div className="chips">{KINDS.map(([k, n]) => <button type="button" key={k} className={`chip ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>{n}</button>)}</div></div>
      <div className="grid2">
        <AmountInput big={false} label="Saldo inicial" value={opening} onChange={setOpening} />
        <Field label="Al inicio del día"><input className="in" type="date" value={od} onChange={e => setOd(e.target.value)} /></Field>
      </div>
      <p className="tiny muted" style={{ marginTop: -6 }}>Los movimientos de esa fecha en adelante se suman o restan a este saldo. Los anteriores se ven en listas y gráficos, pero no cambian el saldo.</p>
      {id && <label className="row" style={{ margin: '6px 0 14px', minHeight: 44 }}><input type="checkbox" checked={archived} onChange={e => setArchived(e.target.checked)} style={{ width: 22, height: 22 }} /> Archivar (ocultar si el saldo es 0)</label>}
      <Err e={err} />
      <div className="btns">
        <button className="btn primary" onClick={() => run(async () => {
          if (!name.trim()) throw new ValidationError('Pon un nombre.');
          const c = toCents(opening || '0'); if (c === null) throw new ValidationError('Saldo inicial no válido.');
          await app.put('account', id ?? uid('a'), { name: name.trim(), platform: platform.trim() || name.trim(), kind, openingCents: c, openingDate: od, archived: archived || undefined, order: ex?.order ?? l.accounts.length });
        }, 'Cuenta guardada')}>Guardar</button>
        {id && !used && id !== 'acc-efectivo' && <button className="btn danger" onClick={async () => { await app.del('account', id); open(null); toast('Cuenta borrada'); }}>Borrar</button>}
      </div>
      {id && <button className="btn ghost block" style={{ marginTop: 10 }} onClick={() => open({ kind: 'adjust', accountId: id })}>Ajustar saldo al real…</button>}
    </Sheet>
  );
}

export function AdjustForm({ accountId }: { accountId: string }) {
  const { app, l, open } = useApp();
  const acc = l.account(accountId)!;
  const cur = l.accountBalance(acc);
  const [real, setReal] = useState(amountStr(cur));
  const [date, setDate] = useState(today());
  const { err, run } = useSubmit();
  const c = toCents(real);
  return (
    <Sheet title={`Ajustar ${acc.name}`} onClose={() => open(null)}>
      <p className="muted small" style={{ marginTop: 0 }}>Si el saldo de la app no coincide con el real, escribe el real. Se guarda un ajuste por la diferencia (no cuenta como gasto ni ingreso).</p>
      <p>Saldo en la app: <b><Money c={cur} /></b></p>
      <AmountInput value={real} onChange={setReal} label="Saldo real" autoFocus />
      {c !== null && c !== cur && <p className="small">Diferencia: <Money c={c - cur} sign cls={c - cur < 0 ? 'neg' : 'pos'} /></p>}
      <Field label="Fecha"><input className="in" type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
      <Err e={err} />
      <button className="btn primary block" onClick={() => run(async () => {
        if (c === null) throw new ValidationError('Importe no válido.');
        const diff = c - l.accountBalance(acc, date);
        if (diff === 0) throw new ValidationError('No hay diferencia que ajustar en esa fecha.');
        await saveTx(app, l, { type: 'ajuste', date, amountCents: diff, accountId, notes: 'Ajuste de saldo' });
      }, 'Saldo ajustado')}>Guardar ajuste</button>
    </Sheet>
  );
}

const CLASSES: Array<[AssetClass, string]> = [['fondo', 'Fondo'], ['etf', 'ETF'], ['accion', 'Acción'], ['cripto', 'Cripto'], ['otro', 'Otro']];
export function PositionForm({ id }: { id?: string }) {
  const { app, l, open, toast } = useApp();
  const ex = l.position(id);
  const [name, setName] = useState(ex?.name ?? '');
  const [ticker, setTicker] = useState(ex?.ticker ?? '');
  const [cls, setCls] = useState<AssetClass>(ex?.assetClass ?? 'fondo');
  const [accountId, setAccountId] = useState(ex?.accountId ?? '');
  const [platform, setPlatform] = useState(ex?.platform ?? '');
  const [units, setUnits] = useState((ex?.openingUnits ?? '0').replace('.', ','));
  const [cost, setCost] = useState(amountStr(ex?.openingCostCents ?? 0));
  const [costMode, setCostMode] = useState<'total' | 'unidad'>('total');
  const [unitPrice, setUnitPrice] = useState('');
  const [od, setOd] = useState(ex?.openingDate ?? today());
  const uBig = parseDec(units || '0') ?? 0n;
  const totalCost: number | null = costMode === 'total' ? toCents(cost || '0') : (() => { const p = parseDec(unitPrice || '0'); return p === null ? null : valueCents(uBig, p); })();
  const curValue = ex ? l.positionState(ex).valueCents : null;
  const suspicious = totalCost !== null && curValue !== null && curValue > 0 && uBig > 0n && (totalCost < curValue / 4 || totalCost > curValue * 4);
  const [archived, setArchived] = useState(!!ex?.archived);
  const { err, run } = useSubmit();
  const used = id ? l.txs.some(t => t.positionId === id) : false;
  return (
    <Sheet title={id ? 'Editar inversión' : 'Nueva inversión'} onClose={() => open(null)}>
      <div className="grid2">
        <Field label="Nombre"><input className="in" value={name} onChange={e => setName(e.target.value)} placeholder="Fondo MSCI World" autoFocus={!id} /></Field>
        <Field label="Ticker / ISIN (opcional)"><input className="in" value={ticker} onChange={e => setTicker(e.target.value)} /></Field>
      </div>
      <div className="f" style={{ marginBottom: 14 }}><span className="flabel">Tipo de activo</span><div className="chips">{CLASSES.map(([k, n]) => <button type="button" key={k} className={`chip ${cls === k ? 'on' : ''}`} onClick={() => setCls(k)}>{n}</button>)}</div>
        <p className="tiny muted">Los fondos cuentan para el objetivo de «Fondos»; ETFs, acciones, cripto y otros para «ETFs y otros activos».</p></div>
      <AccountSelect label="Cuenta de efectivo asociada (compras y ventas)" value={accountId} onChange={v => { setAccountId(v); if (!platform) setPlatform(l.account(v)?.platform ?? ''); }} />
      <Field label="Plataforma"><input className="in" list="platforms2" value={platform} onChange={e => setPlatform(e.target.value)} placeholder="MyInvestor" /></Field>
      <datalist id="platforms2">{[...new Set(l.accounts.map(a => a.platform))].map(p => <option key={p} value={p} />)}</datalist>
      <div className="grid2">
        <Field label="Unidades iniciales"><input className="in num" inputMode="decimal" value={units} onChange={e => setUnits(e.target.value.replace(/[^\d.,]/g, ''))} /></Field>
        {costMode === 'total'
          ? <AmountInput big={false} label="Coste TOTAL de esas unidades" value={cost} onChange={setCost} />
          : <Field label="Precio medio por unidad (€)"><input className="in num" inputMode="decimal" value={unitPrice} onChange={e => setUnitPrice(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="11,94" /></Field>}
      </div>
      <div className="row wrap" style={{ marginTop: -6, marginBottom: 12, gap: 8 }}>
        <Seg cls="cyan" label="Cómo indicas el coste" value={costMode} onChange={v => { if (v === 'unidad' && totalCost !== null && uBig > 0n) setUnitPrice(formatDec(priceFrom(totalCost, uBig)!, 4)); if (v === 'total' && totalCost !== null) setCost(amountStr(totalCost)); setCostMode(v); }} options={[['total', 'Sé el coste total'], ['unidad', 'Sé el precio medio']]} />
        <span className="tiny muted">{totalCost !== null && uBig > 0n ? <>= {formatDec(uBig)} u. × {formatDec(priceFrom(totalCost, uBig) ?? 0n, 4)} €/u. = <b className="num">{formatEuro(totalCost)}</b> en total</> : 'Lo que pagaste en total por todas esas unidades (con comisiones).'}</span>
      </div>
      {suspicious && <p className="note" role="alert">⚠️ El coste ({formatEuro(totalCost!)}) es muy distinto del valor actual ({formatEuro(curValue!)}). ¿Has puesto el precio de <b>una</b> unidad en lugar del coste total? Si no sabes lo que pagaste, pon el valor actual.</p>}
      <Field label="Fecha de las unidades iniciales"><input className="in" type="date" value={od} onChange={e => setOd(e.target.value)} /></Field>
      <p className="tiny muted" style={{ marginTop: -6 }}>Si empiezas de cero, deja 0 y registra compras. Después añade el valor actual con «Actualizar valor».</p>
      {id && <label className="row" style={{ margin: '6px 0 14px', minHeight: 44 }}><input type="checkbox" checked={archived} onChange={e => setArchived(e.target.checked)} style={{ width: 22, height: 22 }} /> Archivar (ocultar si no quedan unidades)</label>}
      <Err e={err} />
      <div className="btns">
        <button className="btn primary" onClick={() => run(async () => {
          if (!name.trim()) throw new ValidationError('Pon un nombre.');
          if (!l.account(accountId)) throw new ValidationError('Elige la cuenta de efectivo asociada.');
          const u = parseDec(units || '0'); if (u === null || u < 0n) throw new ValidationError('Unidades no válidas.');
          const c = totalCost; if (c === null || c < 0) throw new ValidationError('Coste no válido.');
          await app.put('position', id ?? uid('p'), { name: name.trim(), ticker: ticker.trim() || undefined, assetClass: cls, accountId, platform: platform.trim() || l.account(accountId)!.platform, openingUnits: decToString(u), openingCostCents: c, openingDate: od, archived: archived || undefined });
        }, 'Inversión guardada')}>Guardar</button>
        {id && !used && <button className="btn danger" onClick={async () => { await app.commit([{ col: 'position', rid: id, data: null }, ...l.valuations.filter(v => v.positionId === id).map(v => ({ col: 'valuation' as const, rid: v.id, data: null }))]); open(null); toast('Inversión borrada'); }}>Borrar</button>}
      </div>
    </Sheet>
  );
}

export function ValuationForm({ positionId }: { positionId: string }) {
  const { app, l, open, toast } = useApp();
  const pos = l.position(positionId)!;
  const st = l.positionState(pos);
  const [mode, setMode] = useState<'total' | 'precio'>('total');
  const [val, setVal] = useState('');
  const [date, setDate] = useState(today());
  const { err, run } = useSubmit();
  const hist = l.valuations.filter(v => v.positionId === positionId).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8);
  return (
    <Sheet title={`Actualizar valor · ${pos.name}`} onClose={() => open(null)}>
      <p className="small">Tienes <b className="num">{formatDec(st.units)}</b> unidades. Valor actual: <b><Money c={st.valueCents} /></b>{st.priceDate && <span className="muted"> (a {formatDate(st.priceDate)})</span>}</p>
      <div style={{ marginBottom: 12 }}><Seg value={mode} options={[['total', 'Valor total en €'], ['precio', 'Precio por unidad']]} onChange={setMode} /></div>
      {mode === 'total'
        ? <AmountInput value={val} onChange={setVal} label="Valor total de la posición" autoFocus />
        : <Field label="Precio por unidad (€)"><input className="in num amount-in" inputMode="decimal" value={val} onChange={e => setVal(e.target.value.replace(/[^\d.,]/g, ''))} autoFocus /></Field>}
      <Field label="Fecha de la valoración"><input className="in" type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
      <Err e={err} />
      <button className="btn primary block" onClick={() => run(async () => {
        const v = mode === 'total' ? valuationFrom(l, positionId, date, { totalCents: toCents(val) ?? undefined }) : valuationFrom(l, positionId, date, { price: val });
        await app.put('valuation', uid('v'), v);
      }, 'Valor actualizado')}>Guardar valor</button>
      {hist.length > 0 && <>
        <h3 style={{ marginTop: 18 }}>Valoraciones anteriores</h3>
        <div className="list">{hist.map(v => (
          <div className="item" key={v.id} style={{ minHeight: 48 }}>
            <div className="grow"><div className="t small">{formatDate(v.date)}</div><div className="s">{formatDec(parseDec(v.price)!, 4)} €/u.{v.note ? ` · ${v.note}` : ''}</div></div>
            <button className="btn sm danger" aria-label="Borrar valoración" onClick={async () => { await app.del('valuation', v.id); toast('Valoración borrada'); }}>Borrar</button>
          </div>))}</div>
      </>}
    </Sheet>
  );
}

// ---------------- categorías ----------------
export function CategoryForm({ id, type }: { id?: string; type?: 'gasto' | 'ingreso' }) {
  const { app, l, open } = useApp();
  const ex = l.category(id);
  const [name, setName] = useState(ex?.name ?? '');
  const [icon, setIcon] = useState(ex?.icon ?? '🏷️');
  const [kind, setKind] = useState<'gasto' | 'ingreso'>(ex?.kind ?? type ?? 'gasto');
  const [examples, setExamples] = useState(ex?.examples ?? '');
  const [archived, setArchived] = useState(!!ex?.archived);
  const [budget, setBudget] = useState(ex?.budgetCents ? amountStr(ex.budgetCents) : '');
  const { err, run } = useSubmit();
  return (
    <Sheet title={id ? 'Editar categoría' : 'Nueva categoría'} onClose={() => open(null)}>
      {!id && <div style={{ marginBottom: 12 }}><Seg value={kind} options={[['gasto', 'De gasto'], ['ingreso', 'De ingreso']]} onChange={setKind} /></div>}
      <div className="grid2" style={{ gridTemplateColumns: '90px 1fr' }}>
        <Field label="Icono"><input className="in" value={icon} onChange={e => setIcon(e.target.value)} maxLength={4} style={{ textAlign: 'center', fontSize: '1.4rem' }} /></Field>
        <Field label="Nombre"><input className="in" value={name} onChange={e => setName(e.target.value)} autoFocus={!id} /></Field>
      </div>
      <Field label="Ejemplos (se muestran en «¿Qué categoría pongo?»)"><textarea className="in" value={examples} onChange={e => setExamples(e.target.value)} /></Field>
      {kind === 'gasto' && <><AmountInput big={false} label="Presupuesto mensual (opcional)" value={budget} onChange={setBudget} />
        <p className="tiny muted" style={{ marginTop: -8 }}>Déjalo vacío si no quieres límite. Verás en Inicio cuánto llevas gastado este mes.</p></>}
      {id && <label className="row" style={{ margin: '6px 0 14px', minHeight: 44 }}><input type="checkbox" checked={archived} onChange={e => setArchived(e.target.checked)} style={{ width: 22, height: 22 }} /> Ocultar al registrar (se conservan los movimientos)</label>}
      <Err e={err} />
      <button className="btn primary block" onClick={() => run(async () => {
        if (!name.trim()) throw new ValidationError('Pon un nombre.');
        if (l.categories.some(c => c.id !== id && c.kind === kind && c.name.toLowerCase() === name.trim().toLowerCase())) throw new ValidationError('Ya existe una categoría con ese nombre.');
        const b = budget.trim() ? toCents(budget) : 0;
        if (b === null || b < 0) throw new ValidationError('Presupuesto no válido.');
        await app.put('category', id ?? uid('c'), { name: name.trim(), icon: icon || '🏷️', kind, examples: examples.trim(), color: ex?.color ?? '#8d99ae', order: ex?.order ?? 300 + l.categories.length, archived: archived || undefined, budgetCents: kind === 'gasto' && b ? b : undefined });
      }, 'Categoría guardada')}>Guardar</button>
    </Sheet>
  );
}

// ---------------- movimientos fijos ----------------
const REC_TYPES: Array<[RecurringType, string]> = [['gasto', 'Gasto'], ['ingreso', 'Ingreso'], ['traspaso', 'Traspaso'], ['aportacion', 'Aportación']];
export function RecurringForm({ id, type: t0 }: { id?: string; type?: RecurringType }) {
  const { app, l, open, toast } = useApp();
  const ex = l.recurrings.find(r => r.id === id);
  const [type, setType] = useState<RecurringType>(ex?.type ?? t0 ?? 'gasto');
  const [name, setName] = useState(ex?.name ?? '');
  const [amount, setAmount] = useState(amountStr(ex?.amountCents));
  const [acc, setAcc] = useState<string | undefined>(ex?.accountId ?? l.accounts[0]?.id);
  const [toAcc, setToAcc] = useState<string | undefined>(ex?.toAccountId);
  const [cat, setCat] = useState<string | undefined>(ex?.categoryId);
  const [pos, setPos] = useState<string | undefined>(ex?.positionId);
  const [fee, setFee] = useState(amountStr(ex?.feeCents));
  const [freq, setFreq] = useState<RecurringFreq>(ex?.freq ?? 'mensual');
  const [everyN, setEveryN] = useState(String(ex?.everyMonths ?? 3));
  const [start, setStart] = useState(ex?.startDate ?? today());
  const [backfill, setBackfill] = useState(false);
  const [endMode, setEndMode] = useState<'nunca' | 'fecha' | 'cobros'>(ex?.endDate ? 'fecha' : ex?.maxCount ? 'cobros' : 'nunca');
  const [endDate, setEndDate] = useState(ex?.endDate ?? '');
  const [maxCount, setMaxCount] = useState(String(ex?.maxCount ?? 12));
  const [confirm, setConfirm] = useState(!!ex?.confirm);
  const [paused, setPaused] = useState(!!ex?.paused);
  const [notes, setNotes] = useState(ex?.notes ?? '');
  const [sure, setSure] = useState(false);
  const { err, run } = useSubmit();
  const day = Number(start.slice(8, 10)) || 1;
  const draft = { freq, everyMonths: Number(everyN) || 1, day, startDate: start };
  const missed = !id && start < today() ? occurrences({ ...draft, name, type, amountCents: 0, accountId: '', generateFrom: start }, start, today()).length : 0;
  const cats = l.categories.filter(c => c.kind === (type === 'ingreso' ? 'ingreso' : 'gasto') && !c.archived);
  const build = (): Recurring => {
    if (!name.trim()) throw new ValidationError('Pon un nombre (p. ej. «Amazon Prime»).');
    const c = toCents(amount); if (c === null || c <= 0) throw new ValidationError('Escribe un importe mayor que 0.');
    if (!l.account(acc)) throw new ValidationError('Elige la cuenta.');
    if ((type === 'gasto' || type === 'ingreso') && !l.category(cat)) throw new ValidationError('Elige una categoría.');
    if (type === 'traspaso' && (!l.account(toAcc) || toAcc === acc)) throw new ValidationError('Elige una cuenta de destino distinta.');
    if (type === 'aportacion' && !l.position(pos)) throw new ValidationError('Elige la inversión.');
    const n = Number(everyN); if (freq === 'cadaN' && (!Number.isInteger(n) || n < 1 || n > 60)) throw new ValidationError('«Cada N meses» debe ser un número entre 1 y 60.');
    const f = fee ? toCents(fee) : 0; if (f === null || f < 0) throw new ValidationError('Comisión no válida.');
    const mc = Number(maxCount); if (endMode === 'cobros' && (!Number.isInteger(mc) || mc < 1)) throw new ValidationError('Indica cuántos cobros.');
    if (endMode === 'fecha' && (!endDate || endDate < start)) throw new ValidationError('La fecha de fin debe ser posterior al primer cobro.');
    return {
      name: name.trim(), type, amountCents: c, accountId: acc!, toAccountId: type === 'traspaso' ? toAcc : undefined,
      categoryId: type === 'gasto' || type === 'ingreso' ? cat : undefined, positionId: type === 'aportacion' ? pos : undefined,
      feeCents: (type === 'traspaso' || type === 'aportacion') && f ? f : undefined, notes: notes.trim() || undefined,
      freq, everyMonths: freq === 'cadaN' ? n : undefined, day, startDate: start,
      generateFrom: ex ? (ex.generateFrom < start ? start : ex.generateFrom) : (backfill || start >= today() ? start : today()),
      endDate: endMode === 'fecha' ? endDate : undefined, maxCount: endMode === 'cobros' ? mc : undefined,
      paused: paused || undefined, confirm: type !== 'aportacion' && confirm ? true : undefined,
    };
  };
  const nxt = (() => { try { const r = build(); return nextOccurrence(r, today()); } catch { return null; } })();
  return (
    <Sheet title={id ? 'Editar movimiento fijo' : 'Nuevo movimiento fijo'} onClose={() => open(null)}>
      <div style={{ marginBottom: 12 }}><Seg value={type} options={REC_TYPES} onChange={v => { setType(v); setCat(undefined); }} /></div>
      <div className="grid2">
        <Field label="Nombre"><input className="in" value={name} onChange={e => setName(e.target.value)} placeholder={type === 'ingreso' ? 'Nómina' : type === 'aportacion' ? 'Aportación MSCI' : type === 'traspaso' ? 'Ahorro mensual' : 'Amazon Prime'} autoFocus={!id} /></Field>
        <AmountInput big={false} label="Importe" value={amount} onChange={setAmount} />
      </div>
      {(type === 'gasto' || type === 'ingreso') && <>
        <AccountChips value={acc} onChange={setAcc} label={type === 'gasto' ? 'Se cobra desde' : 'Entra en'} />
        <div className="f" style={{ marginBottom: 14 }}>
          <span className="flabel" id="rcat">Categoría</span>
          <div className="catgrid" role="radiogroup" aria-labelledby="rcat">
            {cats.map(c => <button type="button" key={c.id} role="radio" aria-checked={cat === c.id} className={`cat ${cat === c.id ? 'on' : ''}`} onClick={() => setCat(c.id)}><span className="e" aria-hidden>{c.icon}</span>{c.name}</button>)}
          </div>
        </div>
      </>}
      {type === 'traspaso' && <div className="grid2"><AccountSelect label="Desde" value={acc} onChange={setAcc} /><AccountSelect label="Hacia" value={toAcc} onChange={setToAcc} exclude={acc} /></div>}
      {type === 'aportacion' && <>
        <Field label="Inversión">
          <select className="in" value={pos ?? ''} onChange={e => { setPos(e.target.value); const p = l.position(e.target.value); if (p) setAcc(p.accountId); }}>
            <option value="" disabled>Elige…</option>
            {l.positionStates().map(p => <option key={p.id} value={p.id}>{p.pos.name} · {p.pos.platform}</option>)}
          </select>
        </Field>
        <AccountSelect label="Se paga desde" value={acc} onChange={setAcc} />
        <p className="tiny muted" style={{ marginTop: -6 }}>Se registra con las participaciones estimadas al último precio conocido. Inicio te pedirá las reales cuando las sepas.</p>
      </>}
      {(type === 'traspaso' || type === 'aportacion') && <AmountInput big={false} label="Comisión (opcional)" value={fee} onChange={setFee} />}
      <div className="f" style={{ marginBottom: 12 }}><span className="flabel">Frecuencia</span>
        <Seg cls="cyan" value={freq} onChange={setFreq} options={[['mensual', 'Mensual'], ['anual', 'Anual'], ['cadaN', 'Cada N meses']]} /></div>
      <div className="grid2">
        <Field label={id ? 'Fecha del primer cobro' : 'Fecha del primer cobro (fija el día)'}><input className="in" type="date" value={start} onChange={e => e.target.value && setStart(e.target.value)} /></Field>
        {freq === 'cadaN' ? <Field label="Cada cuántos meses"><input className="in num" inputMode="numeric" value={everyN} onChange={e => setEveryN(e.target.value.replace(/\D/g, ''))} /></Field> : <div />}
      </div>
      <p className="small" style={{ marginTop: -6 }}>📅 {describeFreq(draft)}{nxt ? <> · próximo: <b>{formatDate(nxt.date)}</b></> : null}</p>
      {missed > 0 && <label className="row" style={{ minHeight: 44, marginBottom: 10 }}><input type="checkbox" checked={backfill} onChange={e => setBackfill(e.target.checked)} style={{ width: 22, height: 22 }} /> Registrar también los {missed} cobro{missed === 1 ? '' : 's'} desde esa fecha hasta hoy</label>}
      <div className="f" style={{ marginBottom: 12 }}><span className="flabel">Termina</span>
        <Seg cls="cyan" value={endMode} onChange={setEndMode} options={[['nunca', 'Nunca'], ['fecha', 'En una fecha'], ['cobros', 'Tras N cobros']]} /></div>
      {endMode === 'fecha' && <Field label="Último cobro como muy tarde"><input className="in" type="date" value={endDate} onChange={e => setEndDate(e.target.value)} /></Field>}
      {endMode === 'cobros' && <Field label="Número total de cobros"><input className="in num" inputMode="numeric" value={maxCount} onChange={e => setMaxCount(e.target.value.replace(/\D/g, ''))} /></Field>}
      {type !== 'aportacion' && <label className="row" style={{ minHeight: 44 }}><input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)} style={{ width: 22, height: 22 }} /> Pedir confirmación del importe (para cobros que cambian, como la luz)</label>}
      {id && <label className="row" style={{ minHeight: 44 }}><input type="checkbox" checked={paused} onChange={e => setPaused(e.target.checked)} style={{ width: 22, height: 22 }} /> Pausado (no se registran cobros nuevos)</label>}
      <Field label="Notas (opcional)"><input className="in" value={notes} onChange={e => setNotes(e.target.value)} /></Field>
      <Err e={err} />
      <div className="btns">
        <button className="btn primary" onClick={() => run(async () => {
          await app.put('recurring', id ?? uid('r'), build());
          const r = await app.runRecurring();
          if (r.created.length) setTimeout(() => toast(`Registrado${r.created.length > 1 ? 's' : ''} ${r.created.length} cobro${r.created.length > 1 ? 's' : ''} vencido${r.created.length > 1 ? 's' : ''}`), 2700);
        }, id ? 'Movimiento fijo actualizado' : 'Movimiento fijo creado')}>Guardar</button>
        {id && (sure ? <button className="btn danger" onClick={async () => { await app.del('recurring', id); open(null); toast('Movimiento fijo borrado (los cobros ya registrados se conservan)'); }}>Confirmar borrado</button>
          : <button className="btn danger" onClick={() => setSure(true)}>Borrar</button>)}
      </div>
      {id && <p className="tiny dim" style={{ marginTop: 10 }}>Los cambios solo afectan a los cobros futuros. Los ya registrados son movimientos normales: edítalos desde Movimientos.</p>}
    </Sheet>
  );
}

// ---------------- reclasificar Ocio → Alcohol ----------------
export function AlcoholSheet() {
  const { app, l, open, toast } = useApp();
  const { likely, others } = ocioCandidates(l);
  const [sel, setSel] = useState<Set<string>>(() => new Set(likely.map(t => t.id)));
  const tog = (id: string) => { const n = new Set(sel); n.has(id) ? n.delete(id) : n.add(id); setSel(n); };
  const done = () => { try { localStorage.setItem('alcohol-revisado', '1'); } catch { /* */ } };
  const row = (t: (typeof likely)[number]) => (
    <label className="item" key={t.id} style={{ minHeight: 52 }}>
      <input type="checkbox" checked={sel.has(t.id)} onChange={() => tog(t.id)} style={{ width: 22, height: 22, flex: 'none' }} aria-label={`Pasar a Alcohol: ${t.notes ?? ''}`} />
      <div className="grow"><div className="t small ellipsis">{t.notes || 'Sin nota'}</div><div className="s">{formatDate(t.date)}</div></div>
      <div className="amt num small">{formatEuro(t.amountCents)}</div>
    </label>
  );
  return (
    <Sheet title="Separar Alcohol de Ocio" onClose={() => { done(); open(null); }}>
      <p className="small muted" style={{ marginTop: 0 }}>Marca los gastos de Ocio que en realidad eran de alcohol. He preseleccionado los que en la nota mencionan cerveza, tinto, copas, etc. Revisa la lista antes de confirmar.</p>
      {likely.length > 0 && <><div className="group-title"><span>Parecen de alcohol ({likely.length})</span></div><div className="list">{likely.map(row)}</div></>}
      {others.length > 0 && <><div className="group-title"><span>Resto de Ocio ({others.length})</span></div><div className="list">{others.map(row)}</div></>}
      {!likely.length && !others.length && <div className="empty">No quedan gastos en Ocio.</div>}
      <div className="btns stickybar" style={{ position: 'sticky', bottom: 0, background: 'var(--bg2)', paddingTop: 10 }}>
        <button className="btn primary" disabled={!sel.size} onClick={async () => { const n = await app.importOps(reclassifyOps(app.store, [...sel])); done(); open(null); toast(`${n} gastos pasados a Alcohol`); }}>Pasar {sel.size} a Alcohol</button>
        <button className="btn ghost" onClick={() => { done(); open(null); }}>Ahora no</button>
      </div>
    </Sheet>
  );
}

// ---------------- detalle y enrutado ----------------
export function SheetHost() {
  const { sheet, l, open } = useApp();
  if (!sheet) return null;
  const s: SheetT = sheet;
  switch (s.kind) {
    case 'tx': return <TxForm key={s.id ?? s.type} type={s.type} id={s.id} />;
    case 'transfer': return <TransferForm id={s.id} from={s.from} to={s.to} />;
    case 'trade': return <TradeForm mode={s.mode} positionId={s.positionId} id={s.id} />;
    case 'loan': return <LoanForm id={s.id} />;
    case 'repay': return <RepayForm loanId={s.loanId} id={s.id} />;
    case 'account': return <AccountForm id={s.id} />;
    case 'position': return <PositionForm id={s.id} />;
    case 'valuation': return <ValuationForm positionId={s.positionId} />;
    case 'adjust': return <AdjustForm accountId={s.accountId} />;
    case 'category': return <CategoryForm id={s.id} type={s.type} />;
    case 'alcohol': return <AlcoholSheet />;
    case 'recurring': return <RecurringForm id={s.id} type={s.type} />;
    case 'txDetail': {
      const t = l.txs.find(x => x.id === s.id);
      if (!t) { open(null); return null; }
      if (t.type === 'gasto' || t.type === 'ingreso') return <TxForm type={t.type} id={t.id} />;
      if (t.type === 'traspaso') return <TransferForm id={t.id} />;
      if (t.type === 'compra' || t.type === 'venta') return <TradeForm mode={t.type} id={t.id} />;
      if (t.type === 'devolucion') return <RepayForm id={t.id} />;
      return <AjusteDetail id={t.id} />;
    }
  }
}
function AjusteDetail({ id }: { id: string }) {
  const { l, open } = useApp();
  const t = l.txs.find(x => x.id === id)!;
  return (
    <Sheet title="Ajuste de saldo" onClose={() => open(null)}>
      <p>{l.account(t.accountId)?.name} · {formatDate(t.date)} · <Money c={t.amountCents} sign /></p>
      <div className="btns"><DeleteBtn id={id} /></div>
    </Sheet>
  );
}
