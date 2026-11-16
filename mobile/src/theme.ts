export const colores = {
  fondo: '#0d1117',
  panel: '#161b22',
  panelAlt: '#1a2029',
  borde: '#2d333b',
  texto: '#e6edf3',
  textoSub: '#8b949e',
  acento: '#f59e0b',
  acentoSuave: '#fbbf24',
  ok: '#3fb950',
  peligro: '#f85149',
  info: '#2f81f7',
};

export const formatoUsd = (n: number) =>
  `$${(Number(n) || 0).toFixed(2)}`;

export const formatoVes = (n: number) =>
  `Bs ${(Number(n) || 0).toFixed(2)}`;
