// 「海を見る」：窓の外の夜の海を、画面いっぱいのドット絵で描く（コードで描く。画像なし）。
// 空（段階の色＋網かけ）、月明かりに縁が光る雲、大小の星、今夜の形の月と光の輪、
// 横に伸びる波の筋、月の光の道（横に長い光のきらめき）、斜めに続く九十九里の浜と寄せる白波、
// 遠くの防風林。12コマ／秒ほどで静かに動く。
let cv, ctx, img, cols, rows, timer = null, phase = 0.5, reduce = false, cloudMask = null, stars = [];
const DOT = 4; // 1ドットの大きさ（画面のpx）

const hash = (x, y) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = s => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
// 4×4 の網かけ（ドット絵らしい色の移り変わり）
const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bay = (x, y) => (B4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
const ramp = (pal, pos, x, y) => { let i = Math.floor(pos); if (pos - i > bay(x, y)) i++; return pal[Math.max(0, Math.min(pal.length - 1, i))]; };
// なめらかな乱れ（雲・波の形）
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y) => vnoise(x, y) * 0.55 + vnoise(x * 2.1 + 17, y * 2.1 + 9) * 0.3 + vnoise(x * 4.3 + 41, y * 4.3 + 3) * 0.15;

const SKY = ['#060920', '#0a1029', '#0f1735', '#141f44', '#1a2853', '#213262', '#2a3c70', '#34477d', '#40548c', '#50659c', '#6378ac'].map(hex);
const SEA = ['#070d2a', '#0a1334', '#0e1a40', '#12214c', '#172a59', '#1d3366', '#243e74'].map(hex);
const SAND = ['#221d2e', '#2d2638', '#393043', '#463a4f', '#55475b', '#665567', '#7a6773', '#8f7b82'].map(hex);
const CLOUD = ['#11173a', '#1a2350', '#263264', '#364478', '#4c5c90', '#6f80b0', '#a4b2d4'].map(hex);
const FOAM = hex('#dfe8f6'), FOAM2 = hex('#9fb6dc'), WASH = hex('#3b5d96'), TREE = hex('#070b18'), TREE2 = hex('#132036');
const MOON = hex('#f6f1d8'), MOON2 = hex('#ddd8bd'), MOON3 = hex('#c3c0aa'), MOONDARK = hex('#1c2347');
const WET = hex('#4f5b86'), WET2 = hex('#8a97bb'), SWASH2 = hex('#2e4a80');
const PATH1 =hex('#fbf6de'), PATH2 = hex('#c9d4ea'), PATH3 = hex('#7f98c8');

export function start(canvas, moonPhase) {
  cv = canvas; phase = moonPhase; reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const r = cv.parentElement.getBoundingClientRect();
  cols = Math.ceil(r.width / DOT); rows = Math.ceil(r.height / DOT);
  cv.width = cols; cv.height = rows;
  cv.style.width = cols * DOT + 'px'; cv.style.height = rows * DOT + 'px';
  setup();
  stop();
  const tick = () => draw(performance.now());
  tick();
  if (!reduce) timer = setInterval(tick, 85);
}
// 告知動画用：大きさを決めた canvas に、決まった時刻（ms）の1コマだけ描く（タイマーは使わない）
export function renderAt(canvas, moonPhase, tMs) {
  if (cv !== canvas || cols !== canvas.width || rows !== canvas.height) { stop(); cv = canvas; cols = canvas.width; rows = canvas.height; setup(); }
  phase = moonPhase; reduce = false;
  draw(tMs);
}
function setup() {
  ctx = cv.getContext('2d'); img = ctx.createImageData(cols, rows);
  cloudMask = new Uint8Array(cols * rows);
  // 明るい星（十字に光る）の場所を決めておく
  stars = [];
  const n = Math.round(cols * rows * 0.0009) + 3;
  for (let i = 0; i < n; i++) stars.push({ x: Math.floor(hash(i, 7) * cols), y: Math.floor(hash(i, 13) ** 1.6 * rows * 0.42), p: hash(i, 29) * 6.3, big: hash(i, 31) < 0.35 });
}
export function stop() { if (timer) clearInterval(timer); timer = null; }

function draw(t) {
  const d = img.data, H = rows, W = cols;
  const s = reduce ? 0 : t / 1000;
  const horizon = Math.round(H * 0.52);
  const mx = Math.round(W * 0.68), my = Math.round(H * 0.2), mr = Math.max(5, Math.round(Math.min(W, H * 1.3) * 0.075));
  const lit = (1 - Math.cos(2 * Math.PI * phase)) / 2; // 月の明るさ（0=新月、1=満月）
  const glow = 0.2 + 0.8 * lit;
  const put = (x, y, c) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; };
  // 浜の線：左奥（水平線ぎわ）から右手前へ斜めに下りてくる
  const xs = W * 0.6;
  const shoreY = x => horizon + 1 + (H - horizon + 4) * Math.pow(Math.max(0, x) / xs, 1.45) + (vnoise(x * 0.08, 3) - 0.5) * 2;
  // 遠くの防風林（左端、水平線の上に低く）
  const treeW = W * 0.2;
  const treeTop = x => horizon - (1 - x / treeW) * H * 0.045 - Math.round(vnoise(x * 0.35, 11) * 3) - 1;
  const ldx = mx, ldy = my; // 雲を照らす光の向き（月）

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const h = hash(x, y);
      let c;
      if (y < horizon) {
        const yn = y / horizon;
        const dm = Math.hypot(x - mx, (y - my) * 1.0) / mr;
        // 空：上は濃紺、水平線に近いほど明るく。月のまわりは段になった光の輪
        let pos = 1 + yn * yn * 4.6;
        if (dm > 1) pos += glow * (3.6 * Math.max(0, 1 - (dm - 1) / 5.5) ** 2 + (dm < 1.6 ? 1.2 : dm < 2.3 ? 0.6 : 0));
        c = ramp(SKY, pos, x, y);
        cloudMask[y * W + x] = 0;
        // 雲：横に流れる。月の側の縁が光る
        if (dm > 1.15) {
          const cx = (x + s * 0.7) * 0.028, cy = y * 0.075;
          const band = Math.exp(-((yn - 0.3) ** 2) / 0.012) + 0.85 * Math.exp(-((yn - 0.72) ** 2) / 0.008);
          const thr = 0.66 - 0.2 * band;
          const den = fbm(cx, cy) - thr;
          if (den > 0) {
            cloudMask[y * W + x] = 1;
            const vx = ldx - x, vy = ldy - y, vl = Math.hypot(vx, vy) || 1;
            const toward = fbm((x + vx / vl * 2.2 + s * 0.7) * 0.028, (y + vy / vl * 2.2) * 0.075) - thr;
            const near = Math.max(0, 1 - dm / 9) * glow; // 月に近い雲ほど明るい
            let cp = 1.2 + yn * 1.3 + near * 2.2 - Math.min(den, 0.15) * 6;
            if (toward < 0.015) cp += 1.6 + near * 2.4; // 月に向いた縁
            else if (den < 0.03) cp += 0.8;
            c = ramp(CLOUD, cp, x, y);
          }
        }
        // 小さな星（雲と月の光の中には出さない。水平線に近いほど少ない）
        if (!cloudMask[y * W + x] && dm > 2.6 && h > 0.982 + yn * 0.014) {
          const tw = reduce ? 0.7 : 0.45 + 0.55 * Math.sin(s * (1.5 + h * 3) + h * 80);
          c = mix(c, h > 0.994 ? [235, 236, 255] : [150, 160, 205], Math.max(0.25, tw));
        }
        // 月
        if (dm <= 1) {
          const nx = (x + 0.5 - mx) / mr, ny = (y + 0.5 - my) / mr, w = Math.sqrt(Math.max(0, 1 - ny * ny));
          const tt = Math.cos(2 * Math.PI * phase) * w;
          const isLit = phase < 0.5 ? nx > tt : nx < -tt;
          if (isLit) {
            const cr = vnoise(x * 0.42 + 5, y * 0.42 + 2) + vnoise(x * 0.9, y * 0.9) * 0.4; // 月の模様
            c = cr > 1.0 ? MOON3 : cr > 0.82 ? MOON2 : MOON;
            if (nx * nx + ny * ny > 0.8 && (nx + ny) > 0.3) c = MOON2; // 縁の影
          } else c = MOONDARK;
        }
        // 遠くの防風林
        if (x < treeW && y >= treeTop(x)) c = (y === Math.ceil(treeTop(x)) && h < 0.5) ? TREE2 : TREE;
      } else {
        const sy = shoreY(x);
        const k = (y - horizon) / (H - horizon); // 0=沖、1=手前
        if (y < sy) {
          // 海：沖は暗く、手前ほど少し明るい
          let pos = 0.4 + Math.pow(k, 0.8) * 5;
          const pk = 0.35 + k * 2.2;
          // 横に伸びる波の筋（手前ほど長く太い）
          const n = vnoise((x + s * 1.5 * (0.4 + k)) * 0.16 / pk, y * 1.15 / (0.45 + k * 1.3) + s * 0.18);
          const dxm = Math.abs(x - mx);
          const side = Math.max(0, 1 - dxm / (W * 0.45)) * glow; // 月の側ほど波頭が光る
          if (n > 0.74) pos += 1.4 + side * 1.4;
          else if (n > 0.66) pos += 0.6 + side * 0.6;
          else if (n < 0.22) pos -= 1;
          c = ramp(SEA, pos, x, y);
          if (n > 0.8 && side > 0.25 && h < side) c = mix(c, PATH3, 0.6);
          // 月の光の道：月の真下に、横長の光のきらめき
          const width = 1.2 + k * W * 0.11 * (0.6 + 0.4 * lit) + Math.sin(y * 0.7 + s) * k * 2;
          if (dxm < width && lit > 0.04) {
            const m = 1 - dxm / width;
            const sn = vnoise((x + 13) * 0.22 / pk, y * 0.9 + Math.floor(s * 5) * 0.53);
            const lim = 1 - (0.25 + m * 0.75) * (0.45 + 0.55 * glow);
            if (sn > lim) {
              const e = (sn - lim) / (1 - lim);
              c = e > 0.55 && m > 0.35 ? PATH1 : e > 0.25 ? PATH2 : PATH3;
            } else if (m > 0.5 && h < 0.15 * glow) c = PATH3;
          }
          // 寄せる白波（浜に近い所。浜の線と同じ向きに並ぶ）
          const pz = 0.15 + Math.min(1.6, (sy - horizon) / (H - horizon));
          const zz = (sy - y) / (1.5 + pz * 9); // 浜からの距離（遠近をならした値）
          if (zz < 3.4) {
            const w = (zz + s * 0.32) % 1.25;
            const brk = vnoise(x * 0.25 / pz + 7, Math.floor((zz + s * 0.32) / 1.25) * 3.1);
            const fade = 1 - zz / 3.4;
            if (w < 0.07 + fade * 0.1 && brk > 0.38 - fade * 0.3) c = brk > 0.58 ? FOAM : FOAM2;
            else if (w < 0.2 + fade * 0.08 && brk > 0.42 - fade * 0.3 && bay(x, y) < 0.55) c = FOAM2;
            else if (w < 0.55 && brk > 0.45 - fade * 0.25 && bay(x, y) < fade * 0.75) c = WASH;
          }
          if (y === horizon) c = ramp(SKY, 6.5, x, y);
        } else {
          // 浜：うすく寄せては返す水と、ぬれた砂
          const pz = 0.15 + Math.min(1.6, (sy - horizon) / (H - horizon));
          const swash = (0.5 + 0.5 * Math.sin(s * 0.7 + x * 0.015)) * (1 + pz * 5) + (vnoise(x * 0.2, s * 0.5) - 0.5) * 2 * pz;
          const dy = y - sy;
          const dist = (y - sy) / Math.max(1, H - sy + 1);
          if (dy < swash - 0.6) c = bay(x, y) < 0.5 ? WASH : SWASH2;
          else if (dy < swash + 0.6) c = h < 0.75 ? FOAM : FOAM2;
          else if (dy < swash + 1 + pz * 5) {
            c = ramp(SAND, 2.2, x, y); // ぬれた砂（暗く、月の光が映る）
            if (bay(x, y) < 0.3 * glow) c = WET;
            if (h < 0.05 * glow) c = WET2;
          } else {
            const px = x / xs;
            // 乾いた砂：波打ちぎわに近いほど月に照らされて明るい。風紋の筋
            const ripple = vnoise(x * 0.09 + y * 0.05, y * 0.5 / (0.3 + k)) - 0.5;
            c = ramp(SAND, 2.4 + (4.2 - dist * 3.2) * (0.4 + 0.6 * glow) * (0.5 + 0.5 * px) - (1 - k) * 0.8 + ripple * 1.6, x, y);
            if (h < 0.01) c = SAND[7];
            else if (h < 0.03) c = SAND[5];
            else if (h > 0.985) c = SAND[1];
          }
        }
      }
      put(x, y, c);
    }
  }
  // 明るい星（十字にまたたく）
  for (const st of stars) {
    const i = st.y * W + st.x;
    if (st.y >= horizon - 2 || cloudMask[i] || Math.hypot(st.x - mx, st.y - my) < mr * 2.8) continue;
    if (st.x < treeW) continue;
    const tw = reduce ? 0.8 : 0.5 + 0.5 * Math.sin(s * 1.3 + st.p);
    put(st.x, st.y, [245, 245, 255]);
    if (st.big && tw > 0.35) { const a = [160, 170, 220]; put(st.x - 1, st.y, a); put(st.x + 1, st.y, a); put(st.x, st.y - 1, a); put(st.x, st.y + 1, a); }
  }
  // 遠くの舟の灯り（ゆっくり左から右へ）
  const bx = Math.floor(((s * 0.6) % (W + 20)) - 10) + Math.floor(treeW), by = horizon - 1;
  if (bx >= treeW && bx < W) { put(bx, by, [255, 200, 110]); put(bx, by + 2, [120, 100, 70]); }
  ctx.putImageData(img, 0, 0);
}
