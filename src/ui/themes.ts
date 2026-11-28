// Temas (todos oscuros). Se guardan por dispositivo (localStorage), no se sincronizan.
export interface Theme {
  id: string; name: string; desc: string; light?: boolean;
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
  { id: 'vaporwave', name: 'Vaporwave', desc: 'Rosa pastel y cian sobre violeta', v: {
    bg: '#150b26', bg2: '#1b0f31', card: '#22133d', card2: '#2b1a4c', line: '#46306e', text: '#fff4fb', muted: '#d3b9e6', dim: '#9f86b8',
    a1: '#7ef9ff', a2: '#ff8ad8', c3: '#ffe29a', c4: '#b49cff', good: '#7dffb5', bad: '#ff7a9c', warn: '#ffd27a',
    onPrimary: '#1b0f31', btn2: '#b49cff', hero1: '#2b1450', hero2: '#1f0f3b', hero3: '#2a1a4f', nav: 'rgba(21,11,38,.96)', tip: '#2e1c50' } },
  { id: 'cyberpunk', name: 'Cyberpunk', desc: 'Amarillo eléctrico y magenta', v: {
    bg: '#07080f', bg2: '#0c0e18', card: '#111423', card2: '#171b2e', line: '#2a3050', text: '#f7f7ff', muted: '#b1b6d6', dim: '#7c82a6',
    a1: '#fcee0a', a2: '#ff2079', c3: '#00e5ff', c4: '#a98bff', good: '#3cffb0', bad: '#ff4d6d', warn: '#ffb020',
    onPrimary: '#ffffff', btn2: '#ff6a3d', hero1: '#1a1630', hero2: '#0f1020', hero3: '#24102a', nav: 'rgba(7,8,15,.97)', tip: '#1d2138' } },
  { id: 'dracula', name: 'Drácula', desc: 'Morado, rosa y verde menta', v: {
    bg: '#1e1f29', bg2: '#232430', card: '#282a36', card2: '#30323f', line: '#44475a', text: '#f8f8f2', muted: '#c3c6d8', dim: '#8e93ad',
    a1: '#bd93f9', a2: '#ff79c6', c3: '#50fa7b', c4: '#8be9fd', good: '#50fa7b', bad: '#ff6e6e', warn: '#ffb86c',
    onPrimary: '#1e1f29', btn2: '#bd93f9', hero1: '#2f2a45', hero2: '#262836', hero3: '#33283f', nav: 'rgba(30,31,41,.97)', tip: '#363949' , charts: ['#bd93f9', '#50fa7b', '#ff79c6', '#8be9fd'] } },
  { id: 'artico', name: 'Ártico', desc: 'Azul hielo sobre gris pizarra', v: {
    bg: '#20252f', bg2: '#242a35', card: '#2b313d', card2: '#323946', line: '#434c5e', text: '#eceff4', muted: '#c2cad8', dim: '#8f9bb0',
    a1: '#88c0d0', a2: '#d08fbf', c3: '#ebcb8b', c4: '#a3be8c', good: '#a3be8c', bad: '#e07a84', warn: '#ebcb8b',
    onPrimary: '#20252f', btn2: '#81a1c1', hero1: '#2e3646', hero2: '#283040', hero3: '#2b3a48', nav: 'rgba(32,37,47,.97)', tip: '#3b4252' , charts: ['#88c0d0', '#ebcb8b', '#b48ead', '#a3be8c'] } },
  { id: 'bosque', name: 'Bosque', desc: 'Verde musgo y ámbar', v: {
    bg: '#0b120d', bg2: '#0f1812', card: '#142019', card2: '#1a2920', line: '#2c4234', text: '#eef6ea', muted: '#b4c8b0', dim: '#7f977c',
    a1: '#8fd16a', a2: '#f2a93b', c3: '#6ec6d8', c4: '#d98bb3', good: '#8fd16a', bad: '#ef7a6d', warn: '#f2c94c',
    onPrimary: '#0b120d', btn2: '#f2c94c', hero1: '#18301f', hero2: '#122017', hero3: '#2a2a14', nav: 'rgba(11,18,13,.97)', tip: '#1d2f24' , charts: ['#8fd16a', '#d98bb3', '#f2a93b', '#6ec6d8'] } },
  { id: 'volcan', name: 'Volcán', desc: 'Rojo lava y naranja sobre negro cálido', v: {
    bg: '#120806', bg2: '#180b08', card: '#1f0f0b', card2: '#28140f', line: '#4a2519', text: '#fff1ea', muted: '#d9b7a8', dim: '#a07f72',
    a1: '#ff8a3d', a2: '#ff4040', c3: '#ffd166', c4: '#e06bff', good: '#7ee08a', bad: '#ff6b6b', warn: '#ffb547',
    onPrimary: '#ffffff', btn2: '#ff9a3d', hero1: '#3a1208', hero2: '#220c07', hero3: '#3a1a08', nav: 'rgba(18,8,6,.97)', tip: '#2e1610',
    charts: ['#ff8a3d', '#7fd8ff', '#ffd166', '#e06bff'] } },
  { id: 'artdeco', name: 'Art déco', desc: 'Oro y marfil sobre negro', v: {
    bg: '#0b0a08', bg2: '#11100c', card: '#17150f', card2: '#1f1c14', line: '#3d3624', text: '#f6efdc', muted: '#cfc3a0', dim: '#9a8f70',
    a1: '#d4af37', a2: '#4fb0a5', c3: '#e07a5f', c4: '#a7c98a', good: '#9fc98a', bad: '#e07a5f', warn: '#e9c46a',
    onPrimary: '#0b0a08', btn2: '#f0d47a', hero1: '#221d10', hero2: '#15130d', hero3: '#1d1a10', nav: 'rgba(11,10,8,.97)', tip: '#26221a' } },
  { id: 'aurora', name: 'Aurora', desc: 'Verde boreal y violeta sobre azul noche', v: {
    bg: '#050b18', bg2: '#08112a', card: '#0c1733', card2: '#112040', line: '#1f3462', text: '#eef6ff', muted: '#a9bddf', dim: '#7489b0',
    a1: '#3ff5a6', a2: '#b07cff', c3: '#5cc8ff', c4: '#ffd36e', good: '#3ff5a6', bad: '#ff7a93', warn: '#ffc35c',
    onPrimary: '#050b18', btn2: '#5cc8ff', hero1: '#0b2a33', hero2: '#0a1530', hero3: '#1e1440', nav: 'rgba(5,11,24,.97)', tip: '#132448' } },
  { id: 'arena', name: 'Arena', desc: 'Claro y cálido, tonos papel', light: true, v: {
    bg: '#f6f1e8', bg2: '#efe8dc', card: '#fffdf8', card2: '#f3ece0', line: '#d9ccb6', text: '#2a2118', muted: '#5f5243', dim: '#85765f',
    a1: '#0f7f81', a2: '#c2185b', c3: '#a86a12', c4: '#5b5bd6', good: '#1e7d45', bad: '#c0392b', warn: '#a8650a',
    onPrimary: '#ffffff', btn2: '#e05a2b', hero1: '#fff6e5', hero2: '#fbefdc', hero3: '#f3e3cc', nav: 'rgba(246,241,232,.97)', tip: '#ffffff' , charts: ['#2f6fd6', '#c2185b', '#a86a12', '#0f7f81'] } },
  { id: 'nube', name: 'Nube', desc: 'Claro y fresco, blanco y azul', light: true, v: {
    bg: '#f2f5fa', bg2: '#e9eef6', card: '#ffffff', card2: '#eef2f8', line: '#cdd6e4', text: '#16202e', muted: '#4a586d', dim: '#707d91',
    a1: '#1769e0', a2: '#d6336c', c3: '#0f8f7e', c4: '#a35f00', good: '#1a7f4b', bad: '#c62828', warn: '#9a5b00',
    onPrimary: '#ffffff', btn2: '#7c4dff', hero1: '#ffffff', hero2: '#f3f6ff', hero3: '#e6efff', nav: 'rgba(242,245,250,.97)', tip: '#ffffff' , charts: ['#1769e0', '#d6336c', '#a35f00', '#0f8f7e'] } },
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
  root.style.colorScheme = t.light ? 'light' : 'dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.v.bg);
  try { localStorage.setItem(THEME_KEY, t.id); } catch { /* sin almacenamiento */ }
  return t;
}
