// Datos iniciales deterministas: mismos ids y mismo contenido en todos los dispositivos,
// así al sincronizar no se duplican.
import type { Category, Op, Account, Targets } from './types';
import { DEFAULT_TARGETS } from './ledger';
import type { Store } from './store';

export const EXPENSE_CATEGORIES: Array<[string, string, string, string, string]> = [
  // id, nombre, icono, color, ejemplos
  ['cat-alimentacion', 'Alimentación', '🍔', '#ff9f1c', 'Supermercado, comidas y cenas fuera, cafés, comida rápida, chicles.'],
  ['cat-ocio', 'Ocio', '🍻', '#ff2a6d', 'Cervezas y copas, videojuegos, cine, conciertos, quedadas con amigos.'],
  ['cat-estilo-vida', 'Estilo de vida', '✨', '#c77dff', 'Gimnasio, cosmética y cuidado personal, compras para ti.'],
  ['cat-servicios-personales', 'Servicios personales', '💈', '#2de2e6', 'Peluquería, barbería, lavandería, tintorería.'],
  ['cat-formacion', 'Formación', '📚', '#4cc9f0', 'Cursos, libros, herramientas de estudio o IA para aprender.'],
  ['cat-transporte', 'Transporte', '🚇', '#00f5d4', 'Recarga de metro o bus, taxi, gasolina, billetes de tren o avión.'],
  ['cat-suscripciones', 'Suscripciones', '🔁', '#f15bb5', 'Pagos que se repiten: Amazon Prime, streaming, apps, música.'],
  ['cat-salud', 'Salud', '🩺', '#80ffdb', 'Farmacia, médico, dentista, óptica, crema solar.'],
  ['cat-hogar', 'Hogar', '🏠', '#fee440', 'Alquiler, luz, agua, internet, móvil, cosas para casa.'],
  ['cat-ropa', 'Ropa', '👕', '#9b5de5', 'Ropa, calzado y complementos.'],
  ['cat-regalos', 'Regalos', '🎁', '#ff70a6', 'Regalos e invitaciones a otras personas.'],
  ['cat-viajes', 'Viajes', '🧳', '#00bbf9', 'Viajes y escapadas: billetes, alojamiento, gastos del viaje.'],
  ['cat-extras', 'Extras', '📦', '#8d99ae', 'Gastos puntuales que no encajan en otra categoría.'],
];

export const INCOME_CATEGORIES: Array<[string, string, string, string, string]> = [
  ['cat-in-trabajo', 'Trabajo', '💼', '#2de2e6', 'Nómina, trabajos puntuales, encargos pagados.'],
  ['cat-in-familia', 'Familia y regalos', '💝', '#ff2a6d', 'Dinero de familia, regalos de cumpleaños, pagas.'],
  ['cat-in-intereses', 'Intereses', '📈', '#00f5d4', 'Intereses de cuentas remuneradas, dividendos cobrados en efectivo.'],
  ['cat-in-promociones', 'Promociones', '🎟️', '#fee440', 'Bonos de bienvenida, invita a un amigo, cashback.'],
  ['cat-in-reembolsos', 'Reembolsos', '↩️', '#c77dff', 'Te devuelven algo que pagaste por otra persona (Bizum de una cena).'],
  ['cat-in-ventas', 'Ventas', '🏷️', '#ff9f1c', 'Venta de cosas de segunda mano.'],
  ['cat-in-otros', 'Otros ingresos', '➕', '#8d99ae', 'Cualquier otro ingreso.'],
];

export const SEED_ACCOUNT: [string, Account] = ['acc-efectivo', { name: 'Efectivo', platform: 'Efectivo', kind: 'efectivo', openingCents: 0, openingDate: '2000-01-01', order: 0 }];

function seedOp(col: Op['col'], rid: string, data: unknown): Op {
  return { id: `seed:${col}:${rid}`, hlc: `000000000000000:0000:seed`, dev: 'seed', col, rid, data, prev: null };
}

export function seedOps(): Op[] {
  const ops: Op[] = [];
  EXPENSE_CATEGORIES.forEach(([id, name, icon, color, examples], i) => ops.push(seedOp('category', id, { name, kind: 'gasto', icon, color, examples, order: i } satisfies Category)));
  INCOME_CATEGORIES.forEach(([id, name, icon, color, examples], i) => ops.push(seedOp('category', id, { name, kind: 'ingreso', icon, color, examples, order: 100 + i } satisfies Category)));
  ops.push(seedOp('settings', 'targets', { ...DEFAULT_TARGETS } satisfies Targets));
  ops.push(seedOp('account', SEED_ACCOUNT[0], SEED_ACCOUNT[1]));
  return ops;
}

export function applySeeds(store: Store) {
  for (const op of seedOps()) store.apply(op);
}
