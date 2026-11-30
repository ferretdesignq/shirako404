// 入口の壁：夜の路地裏の、少し古びたレンガ（ドット）と、ネオンの照り返し。
// 1ドット = 画面の数px。毎回同じ並びになるよう、乱数は位置から決める。
const BW = 14, BH = 5;               // レンガ1個（目地を含む）の大きさ（ドット）
const BASES = [                      // 深いネイビーを中心に、紫・暗い赤褐色を混ぜる
  [26, 28, 56], [24, 27, 52], [30, 28, 60], [34, 27, 58], [40, 28, 56],
  [46, 28, 44], [52, 30, 40], [42, 26, 36], [22, 24, 46], [36, 30, 50]
];
const MORTAR = [10, 9, 20];
const DIM = 0.68;                    // 壁全体の明るさ（看板より目立たせない）
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function rng(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = v => (v < 0 ? 0 : v > 255 ? 255 : v);

// 壁の表面を作る：色、目地かどうか、面の向き（縁の明暗・照り返し用）、凹凸
export function makeSurface(cols, rows) {
  const n = cols * rows;
  const rgb = new Float32Array(n * 3), kind = new Uint8Array(n), nx = new Int8Array(n), ny = new Int8Array(n), bump = new Int8Array(n);
  for (let y = 0; y < rows; y++) {
    const row = Math.floor(y / BH), by = y % BH, off = (row % 2) * (BW >> 1);   // 段ごとに半分ずらす（長手積み）
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x, gx = x + off, bx = gx % BW, bi = Math.floor(gx / BW);
      const br = rng(row * 7919 + bi * 104729 + 17);
      const base = BASES[Math.floor(br() * BASES.length)], tint = (br() - 0.5) * 8, worn = br();
      // 欠け：レンガごとに角や縁を1〜2ドット欠く
      const chips = [];
      if (br() < 0.35) chips.push([br() < 0.5 ? 0 : BW - 2, br() < 0.5 ? 0 : BH - 2]);
      if (br() < 0.25) chips.push([1 + Math.floor(br() * (BW - 3)), br() < 0.6 ? 0 : BH - 2]);
      const pr = rng(i * 2654435761 + 7);
      const isMortar = by === BH - 1 || bx === BW - 1 || chips.some(([cx, cy]) => cx === bx && cy === by);
      let r, g, b;
      if (isMortar) {
        const v = (pr() - 0.5) * 5 + (pr() < 0.05 ? 6 : 0);
        [r, g, b] = [MORTAR[0] + v, MORTAR[1] + v, MORTAR[2] + v];
      } else {
        kind[i] = 1;
        let d = tint;
        if (by === 0) { d += 9; ny[i] = -1; }            // 上の縁：ハイライト
        else if (by === BH - 2) { d -= 8; ny[i] = 1; }   // 下の縁：影
        if (bx === 0) { d += 6; nx[i] = -1; }             // 左の縁
        else if (bx === BW - 2) { d -= 6; nx[i] = 1; }    // 右の縁
        // 欠けのとなりは少し明るい（角が立つ）
        if (chips.some(([cx, cy]) => Math.abs(cx - bx) + Math.abs(cy - by) === 1)) { d += 8; ny[i] = ny[i] || -1; }
        const v = pr();
        if (v < 0.07) { d -= 13; bump[i] = -1; }          // 小さなへこみ
        else if (v > 0.93) { d += 8; bump[i] = 1; ny[i] = ny[i] || -1; }  // 小さな出っぱり
        else d += (pr() - 0.5) * 5;
        if (worn > 0.8 && pr() < 0.35) d -= 6;            // 古びて、まだらになったレンガ
        [r, g, b] = [base[0] + d, base[1] + d * 0.9, base[2] + d * 0.8];
      }
      // 路地の暗さ：上下と左右の端を少し落とす
      const ex = Math.abs(x / cols - 0.5) * 2, ey = y / rows;
      const shade = DIM * (1 - 0.28 * ex * ex - 0.22 * Math.max(0, ey - 0.55) / 0.45);
      rgb[i * 3] = clamp(r * shade); rgb[i * 3 + 1] = clamp(g * shade); rgb[i * 3 + 2] = clamp(b * shade);
    }
  }
  return { cols, rows, rgb, kind, nx, ny, bump };
}

export function drawBase(canvas, S) {
  canvas.width = S.cols; canvas.height = S.rows;
  const c = canvas.getContext('2d'), im = c.createImageData(S.cols, S.rows);
  for (let i = 0; i < S.cols * S.rows; i++) {
    im.data[i * 4] = S.rgb[i * 3]; im.data[i * 4 + 1] = S.rgb[i * 3 + 1]; im.data[i * 4 + 2] = S.rgb[i * 3 + 2]; im.data[i * 4 + 3] = 255;
  }
  c.putImageData(im, 0, 0);
}

// ネオンの照り返し。lights: [{x, y, color:[r,g,b], power, radius}]（ドット単位）
// 光に向いた縁や出っぱりは強く、目地やへこみは弱く光る。段階に分けて、ドットらしく網かけする
export function drawLight(canvas, S, lights) {
  canvas.width = S.cols; canvas.height = S.rows;
  const c = canvas.getContext('2d'), im = c.createImageData(S.cols, S.rows), STEP = 255 / 16;
  for (let y = 0; y < S.rows; y++) for (let x = 0; x < S.cols; x++) {
    const i = y * S.cols + x;
    const lum = (S.rgb[i * 3] + S.rgb[i * 3 + 1] + S.rgb[i * 3 + 2]) / 3;
    const albedo = 0.85 * Math.min(1.4, Math.max(0.35, lum / (34 * DIM)));
    let R = 0, G = 0, B = 0;
    for (const L of lights) {
      const dx = L.x - x, dy = L.y - y, d = Math.hypot(dx, dy) || 1;
      const q = 1 + (d * d) / (L.radius * L.radius), fall = L.power * 1.7 / (q * Math.sqrt(q));   // 遠くほど早く暗くなる
      let f;
      if (!S.kind[i]) f = 0.22;                                       // 目地
      else if (S.bump[i] < 0) f = 0.3;                                // へこみ
      else {
        const face = (S.nx[i] * dx + S.ny[i] * dy) / d * -1;          // 縁が光の方を向いているほど明るい
        f = (S.nx[i] || S.ny[i]) ? 0.55 + 1.1 * Math.max(0, -face) - 0.35 * Math.max(0, face) : 0.62;
        if (S.bump[i] > 0) f += 0.35;
      }
      const k = fall * f * albedo;
      R += L.color[0] * k; G += L.color[1] * k; B += L.color[2] * k;
    }
    const t = BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.5;
    const q = v => clamp(Math.round(v / STEP + t * 0.9) * STEP);
    im.data[i * 4] = q(R); im.data[i * 4 + 1] = q(G); im.data[i * 4 + 2] = q(B); im.data[i * 4 + 3] = 255;
  }
  c.putImageData(im, 0, 0);
}
