/* Hand-drawn SVG icons. Gradients are defined once in <Defs> and shared. */
const g = (id, a, b, c) => `<linearGradient id="${id}" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="${a}"/>${c ? `<stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/>` : `<stop offset="1" stop-color="${b}"/>`}</linearGradient>`;
export const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${g('gk', '#c9dc63', '#7fa032', '#3f6420')}${g('gs', '#fff3ea', '#ffb7a4', '#e47a6c')}${g('gr', '#ffe08a', '#f39a22', '#a94d0c')}${g('gc', '#ffb68a', '#d4622c', '#7a2f17')}${g('gm', '#fff8dc', '#ffc95e')}</defs></svg>`;
const w = (body, box = '0 0 32 32') => `<svg viewBox="${box}" aria-hidden="true">${body}</svg>`;
const line = b => `<g fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">${b}</g>`;
export const ICON = {
  kelp: w('<path d="M15 30C10 25 19 21 14 15S15 6 11 2c8 2 10 7 7 12s5 9 0 16z" fill="url(#gk)"/><path d="M17 27c2-6 8-5 10-12-6 0-10 3-11 7zM14 21C12 15 7 16 4 10c6 0 10 3 11 7z" fill="url(#gk)"/><path d="M15.6 28c-1-5 2-7 0-13s1-7-1-11" fill="none" stroke="#e9f5a0" stroke-width=".9" opacity=".8"/>'),
  shell: w('<path d="M16 28 5 19C0 9 8 3 16 3s16 6 11 16z" fill="url(#gs)"/><path d="M16 27 7.500 17M16 27 11 7M16 27V4M16 27 21 7M16 27l8.500-10" stroke="#c85f55" stroke-width="1.1" opacity=".6"/><path d="M11 26h10l-2 4h-6z" fill="#e47a6c"/><path d="M8 11c1-3 3-4.500 5-5" stroke="#fff" stroke-width="1.800" fill="none" stroke-linecap="round"/>'),
  resin: w('<path d="M16 2c5 8 10 12 10 18a10 10 0 0 1-20 0C6 14 11 10 16 2z" fill="url(#gr)"/><path d="M10 19c0-3 2-5 3-7" stroke="#fff6cf" stroke-width="2.200" fill="none" stroke-linecap="round"/><path d="M17 26c3-.5 5-2 5.500-5" stroke="#ffdf8c" stroke-width="1.400" fill="none" stroke-linecap="round" opacity=".8"/>'),
  copper: w('<path d="m3 21 6-13 9-4 8 6 3 11-8 8H9z" fill="url(#gc)"/><path d="m9 8 4 7 5-11 8 6-6 6-7-1-4 14M20 16l1 13" stroke="#ffd0ac" stroke-width="1" fill="none" opacity=".65"/><path d="m13 15 7 1 1 13H9z" fill="#5fc9ae" opacity=".55"/><path d="m18 4-5 11-4-7z" fill="#fff" opacity=".25"/>'),
  glow: w('<circle cx="16" cy="16" r="15" fill="#ffc95e" opacity=".2"/><path d="m16 3 3 9 10 4-10 4-3 9-3-9-10-4 10-4z" fill="url(#gm)"/>'),
  gather: w(line('<path d="M5 14h22l-3 13H8zM10 14c0-10 12-10 12 0M12 19v4M16 19v4M20 19v4"/>')),
  lamp: w(line('<path d="M16 3v3M9 11l7-5 7 5zM11 11v11h10V11M9 22h14M14 28h4M16 22v6"/>') + '<circle cx="16" cy="17" r="2.600" fill="#ffd36a"/>'),
  tower: w(line('<path d="M12 11h8l2 18H10zM10 11h12M12 11V7l4-4 4 4v4M11.400 17h9.400M10.800 23h10.600"/><path d="m24 7 5-2M24 10l5 1M8 7 3 5M8 10l-5 1" stroke="#ffd36a"/>')),
  trade: w(line('<path d="M5 11h20l-5-6M27 21H7l5 6"/>')),
  order: w(line('<path d="M8 4h13l4 4v20H8zM12 12h9M12 17h9M12 22h5"/>')),
  row: w(line('<path d="M4 19c3 5 21 5 24 0zM22 5 10 24M8 28c2-3 4-3 3-6-3 0-4 2-6 4z"/>')),
  ship: w(line('<path d="M4 21h24l-4 7H9zM15 21V4c5 3 8 8 9 13h-9M12 8c-3 3-5 6-6 9h6"/>')),
  undo: w(line('<path d="M11 6 5 12l6 6M5 12h14a7 7 0 0 1 0 14h-6"/>')),
  end: w(line('<path d="M23 20A11 11 0 1 1 13 6a9 9 0 0 0 10 14zM21 6h7M25 3l3 3-3 3"/>')),
  menu: w(line('<path d="M6 9h20M6 16h20M6 23h20"/>')), close: w(line('<path d="m8 8 16 16M24 8 8 24"/>')), fast: w(line('<path d="m6 7 9 9-9 9M16 7l9 9-9 9"/>')),
  clear: w(line('<path d="M23 20A11 11 0 1 1 13 6a9 9 0 0 0 10 14z"/>')), tradewind: w(line('<path d="M3 12h16a4 4 0 1 0-4-4M3 18h22a4 4 0 1 1-4 4M3 24h9"/>')), fog: w(line('<path d="M5 9h15M9 14h18M4 19h17M10 24h15"/>')),
  market: w(line('<path d="M5 13h22l-3-8H8zM7 13v14h18V13M12 27v-8h8v8"/>')), shimmer: w(line('<path d="M12 5v10M7 10h10M22 14v12M16 20h12M8 21v6M5 24h6"/>')), slack: w(line('<path d="M4 12c4-3 8-3 12 0s8 3 12 0M4 21h24"/>')),
  squall: w(line('<path d="M9 17a6 6 0 1 1 2-11 7 7 0 0 1 13 4 4 4 0 0 1-1 7zM10 22l-2 5M17 22l-2 5M24 22l-2 5"/>')), festival: w(line('<path d="M16 3v4M10 7h12c4 5 4 11 0 16H10C6 18 6 12 10 7zM16 7v16M13 23v5M19 23v5"/>')),
};
