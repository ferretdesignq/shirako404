// 月の満ち欠け（日付から計算。外部サービスは使わない）。
const SYNODIC = 29.530588853;
const NEW_MOON_2000 = Date.UTC(2000, 0, 6, 18, 14); // 基準の新月

// 0〜1（0=新月、0.5=満月）
export function phase(date = new Date()) {
  const days = (date.getTime() - NEW_MOON_2000) / 86400000;
  return (((days / SYNODIC) % 1) + 1) % 1;
}
// 確認用：URL に ?moon=0.25 のように付けると、その満ち欠けで表示する
const test = new URLSearchParams(location.search).get('moon');
export const tonight = () => (test !== null && !isNaN(+test) ? +test % 1 : phase());
export function age() { return tonight() * SYNODIC; }
// 8つの呼び名のどれか（ui.json の moon の並びに対応）
export function nameIndex() {
  const a = age();
  if (a < 1.5 || a >= 28.0) return 0; // 新月
  if (a < 6.0) return 1;   // 三日月
  if (a < 9.5) return 2;   // 上弦
  if (a < 13.8) return 3;  // 十三夜
  if (a < 16.0) return 4;  // 満月
  if (a < 20.0) return 5;  // 十六夜
  if (a < 24.0) return 6;  // 下弦
  return 7;                // 有明
}
// 背景に描かれた月（満月）に、欠けている部分の影を重ねる
export function drawShadow(ctx, bgData, p, box) {
  const [x0, y0, x1, y1] = box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = (x1 - x0) / 2;
  const lit = (1 - Math.cos(2 * Math.PI * p)) / 2; // 明るい割合
  // 月のまわりの光も、暗い夜は弱める
  const g = ctx.createRadialGradient(cx, cy, r, cx, cy, r * 3.2);
  g.addColorStop(0, `rgba(14,20,52,${0.75 * (1 - lit)})`);
  g.addColorStop(1, 'rgba(14,20,52,0)');
  ctx.fillStyle = g; ctx.fillRect(cx - r * 3.2, cy - r * 3.2, r * 6.4, r * 6.4);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = (y * bgData.width + x) * 4, d = bgData.data;
    if (d[i] + d[i + 1] + d[i + 2] < 520) continue; // 月の明るい画素だけ
    const nx = (x + 0.5 - cx) / r, ny = (y + 0.5 - cy) / r, w = Math.sqrt(Math.max(0, 1 - ny * ny));
    const t = Math.cos(2 * Math.PI * p) * w;
    const isLit = p < 0.5 ? nx > t : nx < -t; // 満ちる月は右から、欠ける月は右から暗くなる
    if (!isLit) { ctx.fillStyle = 'rgba(24,30,70,0.93)'; ctx.fillRect(x, y, 1, 1); }
  }
}
