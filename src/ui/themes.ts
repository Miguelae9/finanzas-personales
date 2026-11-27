// Temas (todos oscuros). Se guardan por dispositivo (localStorage), no se sincronizan.
export interface Theme {
  id: string; name: string; desc: string;
  v: {
    bg: string; bg2: string; card: string; card2: string; line: string; text: string; muted: string; dim: string;
    a1: string; a2: string; c3: string; c4: string; good: string; bad: string; warn: string;
    onPrimary: string; btn2: string; charts?: [string, string, string, string]; hero1: string; hero2: string; hero3: string; nav: string; tip: string;
  };
}

export const THEMES: Theme[] = [
  { id: 'miami', name: 'Miami 80', desc: 'Neón turquesa y fucsia sobre azul noche', v: {
    bg: '#070a1a', bg2: '#0c1029', card: '#111634', card2: '#161c42', line: '#262d5c', text: '#f2f4ff', muted: '#a3a9d6', dim: '#7a80b0',
    a1: '#2de2e6', a2: '#ff3fa4', c3: '#ffd166', c4: '#9d7bff', good: '#3ef0a5', bad: '#ff6b8b', warn: '#ffb547',
    onPrimary: '#ffffff', btn2: '#ff7a59', hero1: '#1a1446', hero2: '#120f33', hero3: '#0b1a3a', nav: 'rgba(9,12,32,.96)', tip: '#1c2350' } },
  { id: 'synthwave', name: 'Synthwave', desc: 'Atardecer naranja y morado', v: {
    bg: '#0d0618', bg2: '#140a24', card: '#1b0f30', card2: '#24143e', line: '#3b2560', text: '#fbf3ff', muted: '#c4aedb', dim: '#9179ad',
    a1: '#ffa04d', a2: '#c46bff', c3: '#4dd2ff', c4: '#ff6f91', good: '#5af0b0', bad: '#ff6b8b', warn: '#ffc857',
    onPrimary: '#ffffff', btn2: '#ff8a3d', hero1: '#2a0f3f', hero2: '#1d0b31', hero3: '#3a1530', nav: 'rgba(16,8,30,.96)', tip: '#2a1846' } },
  { id: 'oceano', name: 'Océano', desc: 'Azul petróleo y aguamarina, más sobrio', v: {
    bg: '#03121a', bg2: '#061a24', card: '#0a2330', card2: '#0f2d3c', line: '#1c4556', text: '#eefaff', muted: '#9fc3d1', dim: '#6f97a8',
    a1: '#4fd8c8', a2: '#6aa6ff', c3: '#f4c06a', c4: '#ee8fb6', good: '#58e6a2', bad: '#ff7d8f', warn: '#ffc062',
    onPrimary: '#03121a', btn2: '#4fd8c8', hero1: '#0b2c3c', hero2: '#08202c', hero3: '#0a3036', nav: 'rgba(4,18,26,.96)', tip: '#0f3242' } },
  { id: 'terminal', name: 'Terminal', desc: 'Negro y verde fósforo', v: {
    bg: '#030603', bg2: '#070d07', card: '#0b140b', card2: '#101c10', line: '#1f3a1f', text: '#dcffdc', muted: '#9ccf9c', dim: '#6c9b6c',
    a1: '#3dff6e', a2: '#ffb400', c3: '#5ec8ff', c4: '#ff6fa3', good: '#3dff6e', bad: '#ff6b6b', warn: '#ffb400',
    onPrimary: '#031003', btn2: '#9dff5a', charts: ['#3dff6e', '#ff6fa3', '#5ec8ff', '#ffb400'], hero1: '#0b1a0b', hero2: '#071107', hero3: '#0d1f12', nav: 'rgba(3,8,3,.96)', tip: '#102010' } },
  { id: 'grafito', name: 'Grafito', desc: 'Gris neutro con un solo acento, discreto', v: {
    bg: '#0f1012', bg2: '#141518', card: '#1a1c20', card2: '#212329', line: '#30333b', text: '#eeeff2', muted: '#a9adb8', dim: '#7d818c',
    a1: '#7aa7ff', a2: '#f2a65a', c3: '#7fd1a4', c4: '#c79be0', good: '#6fdc9c', bad: '#f07c7c', warn: '#f2b75a',
    onPrimary: '#0f1012', btn2: '#9ab9ff', hero1: '#1c1f26', hero2: '#17191e', hero3: '#1b2230', nav: 'rgba(15,16,18,.97)', tip: '#262930' } },
  { id: 'contraste', name: 'Alto contraste', desc: 'Máxima legibilidad, ideal a pleno sol', v: {
    bg: '#000000', bg2: '#050505', card: '#0b0b0b', card2: '#151515', line: '#6b6b6b', text: '#ffffff', muted: '#e6e6e6', dim: '#c2c2c2',
    a1: '#00e5ff', a2: '#ffd400', c3: '#ff7ac0', c4: '#a0ff6b', good: '#6bff9e', bad: '#ff8080', warn: '#ffd400',
    onPrimary: '#000000', btn2: '#ffe866', hero1: '#0b0b0b', hero2: '#000000', hero3: '#0b0b0b', nav: 'rgba(0,0,0,.98)', tip: '#1a1a1a' } },
];

const rgb = (hex: string) => { const n = parseInt(hex.slice(1), 16); return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`; };

export function themeVars(t: Theme): Record<string, string> {
  const v = t.v;
  return {
    '--bg': v.bg, '--bg2': v.bg2, '--card': v.card, '--card2': v.card2, '--line': v.line, '--text': v.text, '--muted': v.muted, '--dim': v.dim,
    '--cyan': v.a1, '--pink': v.a2, '--gold': v.c3, '--violet': v.c4, '--good': v.good, '--bad': v.bad, '--warn': v.warn,
    '--a1-rgb': rgb(v.a1), '--a2-rgb': rgb(v.a2), '--line-rgb': rgb(v.line), '--warn-rgb': rgb(v.warn), '--bg-rgb': rgb(v.bg),
    '--c1': (v.charts ?? [v.a1])[0], '--c2': v.charts?.[1] ?? v.a2, '--c3': v.charts?.[2] ?? v.c3, '--c4': v.charts?.[3] ?? v.c4,
    '--on-primary': v.onPrimary, '--btn2': v.btn2, '--hero1': v.hero1, '--hero2': v.hero2, '--hero3': v.hero3, '--navbg': v.nav, '--tip': v.tip,
  };
}

export const THEME_KEY = 'tema';
export function currentThemeId() { try { return localStorage.getItem(THEME_KEY) ?? 'miami'; } catch { return 'miami'; } }
export function applyTheme(id: string) {
  const t = THEMES.find(x => x.id === id) ?? THEMES[0];
  const root = document.documentElement;
  for (const [k, val] of Object.entries(themeVars(t))) root.style.setProperty(k, val);
  root.dataset.theme = t.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.v.bg);
  try { localStorage.setItem(THEME_KEY, t.id); } catch { /* sin almacenamiento */ }
  return t;
}
