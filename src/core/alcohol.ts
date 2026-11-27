// División de «Ocio» en «Alcohol» y «Ocio» (v1.1): detección y reclasificación determinista.
import type { Op, Tx } from './types';
import type { Store } from './store';
import type { Ledger } from './ledger';

export const ALCOHOL_RE = /(cervez|\bca[ñn]as?\b|birra|\bcopas?\b|cubata|chupito|\bvinos?\b|tinto|vermut|vermú|sidra|mojito|gin ?tonic|whisk|vodka|calimocho|kalimotxo|sangr[ií]a|botell[oó]n|litrona|\bquint|alcohol|\btercios?\b|\bjarras?\b)/i;

export const isAlcohol = (notes?: string) => !!notes && ALCOHOL_RE.test(notes);

/** Gastos de Ocio: primero los que parecen de alcohol (marcados), luego el resto. */
export function ocioCandidates(l: Ledger) {
  const ocio = l.txs.filter(t => t.type === 'gasto' && t.categoryId === 'cat-ocio');
  return { likely: ocio.filter(t => isAlcohol(t.notes)), others: ocio.filter(t => !isAlcohol(t.notes)) };
}

/** Operaciones deterministas: si se reclasifica lo mismo en dos dispositivos, las operaciones coinciden y no se duplican. */
export function reclassifyOps(store: Store, ids: string[]): Op[] {
  const out: Op[] = [];
  for (const rid of ids) {
    const head = store.winners.tx.get(rid);
    if (!head || !head.data) continue;
    const data = head.data as Tx;
    if (data.categoryId !== 'cat-ocio') continue;
    const [ms, c] = head.hlc.split(':');
    const hlc = `${ms}:${(parseInt(c, 36) + 1).toString(36).padStart(4, '0')}:mig`;
    out.push({ id: `mig-alcohol:${rid}:${head.id}`, hlc, dev: 'mig', col: 'tx', rid, prev: head.id, data: { ...data, categoryId: 'cat-alcohol' } });
  }
  return out;
}
