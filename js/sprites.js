// アイテムの小さなドット絵（コードで描く。16×16。背景と同じ1マス＝1画素）
const PAL = {
  k: '#1a1020', c: '#7a4a30', C: '#b07a4a', g: '#cfe3f0', w: '#ffffff',
  y: '#f2b632', Y: '#ffe08a', o: '#b8741c',
  b: '#5fa39a', B: '#9fd8c8', W: '#f4f1ea', d: '#3a6e6a', r: '#c9a46a',
  s: '#c9c6e0', l: '#e6d8ff',
  O: '#f4e3b0', p: '#c98a4a', P: '#e0b070', L: '#e6f25a', M: '#b8c83a', h: '#f0d8c8', H: '#d8a890'
};
const ART = {
  vial: [
    '......kkkk......',
    '......kcCk......',
    '......kcck......',
    '.....kkkkkk.....',
    '......kggk......',
    '......kggk......',
    '.....kgggwk.....',
    '....kgyyyywk....',
    '...kyYYyyyyok...',
    '...kyYyyyyyok...',
    '...kyyyyyyyok...',
    '...kyyyyyyook...',
    '...koyyyyyook...',
    '....kooooook....',
    '.....kkkkkk.....',
    '................'
  ],
  float: [
    '.....kkkkkk.....',
    '...kkbbbbbbkk...',
    '..kbbBBbbbbbbk..',
    '.kbBWBbbrbbbbbk.',
    '.kbBBbbbrbbbbbk.',
    'kbbbbbbbrbbbbbbk',
    'krrrrrrrrrrrrrrk',
    'kbbbbbbbrbbbbdbk',
    'kbbbbbbbrbbbbdbk',
    '.kbbbbbbrbbbdbk.',
    '.kbbbbbbrbbddbk.',
    '..kbbbbbrbddbk..',
    '...kkbbbrddkk...',
    '.....kkkkkk.....',
    '................',
    '................'
  ],
  town: [
    '................',
    '..........kk....',
    '.........kYYk...',
    '.........kYk....',
    '..........k.....',
    '....kk..........',
    '...kddk.........',
    '..kdddk.........',
    '..kddddk........',
    '....rk..........',
    'BBBBBBBBBBBBBBBB',
    'bbbbbbBBbbbbbbbb',
    'bbbbbbbbbbbBBbbb',
    'rrrrrrrrrrrrrrrr',
    'CrCrrCrrrCrrCrrC',
    '................'
  ],
  onion: [
    '.......k........',
    '......kbk.......',
    '......kbk.......',
    '.....kkpkk......',
    '....kPOOOPk.....',
    '...kPOOOOOPk....',
    '..kPOOWOOOOPk...',
    '..kPOWOOOOOpk...',
    '..kPOOOOOOOpk...',
    '..kPOOOOOOppk...',
    '...kPOOOOOpk....',
    '....kPPOPpk.....',
    '.....kkpkk......',
    '.......k........',
    '................',
    '................'
  ],
  ball: [
    '................',
    '................',
    '.....kkkkkk.....',
    '....kLLLWLLk....',
    '...kLLLLWLLMk...',
    '..kLWLLLLWLLMk..',
    '..kLLWWLLWLLMk..',
    '..kLLLLWWWLLMk..',
    '..kLLLLLLLWWMk..',
    '..kLLLLLLLLWMk..',
    '...kLLLLLLMMk...',
    '....kMMMMMMk....',
    '.....kkkkkk.....',
    '................',
    '................',
    '................'
  ],
  shell: [
    '................',
    '................',
    '................',
    '.......kk.......',
    '......khhk......',
    '.....khHhhk.....',
    '....khhHhHhk....',
    '...khHhhHhhHk...',
    '...khhHhHhHhk...',
    '..khHhhHhhHhHk..',
    '..khhHhHhHhHhk..',
    '...kHHHHHHHHk...',
    '....kkHHHHkk....',
    '......kkkk......',
    '................',
    '................'
  ],
  scale: [
    '................',
    '.......kk.......',
    '......kWWk......',
    '.....kWWWsk.....',
    '....kWWWWssk....',
    '....kWWWsssk....',
    '...kWWWWWsssk...',
    '...kWWWlWsssk...',
    '...kWWWllsssk...',
    '...kWWllWsssk...',
    '....kWlWWssk....',
    '....kWWWsssk....',
    '.....kWWssk.....',
    '......kWsk......',
    '.......kk.......',
    '................'
  ]
};
const cache = {};
// 1倍の画像（canvas）を返す
export function sprite(name) {
  if (cache[name]) return cache[name];
  const rows = ART[name], c = document.createElement('canvas');
  c.width = 16; c.height = 16;
  const x = c.getContext('2d');
  rows.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch !== '.' && PAL[ch]) { x.fillStyle = PAL[ch]; x.fillRect(i, j, 1, 1); }
  }));
  return (cache[name] = c);
}
// レコードプレイヤー（カウンター左に置く。幅30×高さ15。spin は回っているときの針の位置 0〜1）
export function drawPlayer(x, ox, oy, spin = -1) {
  const px = (i, j, c) => { x.fillStyle = c; x.fillRect(ox + i, oy + j, 1, 1); };
  // 木の箱
  for (let j = 8; j < 15; j++) for (let i = 0; i < 30; i++) {
    const edge = i === 0 || i === 29 || j === 14;
    px(i, j, edge ? '#1a1020' : j === 8 ? '#c48a52' : j === 9 ? '#a06a3c' : '#6e4228');
  }
  px(25, 11, '#f2b632'); px(27, 11, '#7a4a30');
  // 盤とレコード（少し上から見た楕円）
  const cx = 12.5, cy = 6.5, rx = 10.5, ry = 3.6;
  for (let j = 1; j < 11; j++) for (let i = 1; i < 25; i++) {
    const q = ((i + 0.5 - cx) / rx) ** 2 + ((j + 0.5 - cy) / ry) ** 2;
    if (q > 1) continue;
    let c = q > 0.82 ? '#0e0a14' : '#1c1424';
    if (q > 0.35 && q < 0.5) c = '#3a2e44';
    if (q < 0.12) c = '#c9564a';
    if (q < 0.02) c = '#f4e2c0';
    px(i, j, c);
  }
  if (spin >= 0) { // 盤の光が回る
    const a = spin * Math.PI * 2, i = Math.round(cx - 0.5 + Math.cos(a) * rx * 0.7), j = Math.round(cy - 0.5 + Math.sin(a) * ry * 0.7);
    px(i, j, '#8a7aa0');
  }
  // アーム
  px(26, 1, '#1a1020'); px(27, 1, '#1a1020'); px(26, 2, '#c9c6e0'); px(27, 2, '#9a96b0');
  [[26, 3], [25, 4], [25, 5], [24, 6], [23, 7]].forEach(([i, j]) => px(i, j, '#c9c6e0'));
  px(22, 7, '#9a96b0');
}
// 拡大した canvas（コースターや本棚の画面用）
export function big(name, scale = 8) {
  const s = sprite(name), c = document.createElement('canvas');
  c.width = 16 * scale; c.height = 16 * scale; c.className = 'px';
  const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
  x.drawImage(s, 0, 0, c.width, c.height);
  return c;
}
