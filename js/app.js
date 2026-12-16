// LCL NIGHT BAR 本体：場面の描画、会話の進行、アイテムの受け渡し、標本棚、月、音楽、言語。
import * as store from './store.js';
import * as moon from './moon.js';
import { sprite, big, drawPlayer } from './sprites.js';
import * as town from './town.js';
import * as sea from './sea.js';
import { ScriptResponder } from './responder.js';
import { makeSurface, drawBase, drawLight } from './wall.js';

const $ = id => document.getElementById(id);
const getJSON = p => fetch(p).then(r => { if (!r.ok) throw new Error(p); return r.json(); });

// ---- 画面の定数（背景 426×237 の格子に合わせる） ----
const G = { GW: 426, GH: 237, OX: 140, OY: 58, CY: 149, box: [9, 174, 416, 231] };
const ITEM_POS = { x: 262, y: 133 };          // カウンターの上（消したグラスの位置）
const COASTER_POS = { x: 271, y: 153 };       // 話のあとに残るコースター
const PLAYER_POS = { x: 103, y: 139 };        // 描き足すレコードプレイヤー
// 店の中で押せる物（背景の格子の範囲。見た目より少し広め）
const HOT = {
  map: [16, 76, 50, 116],       // 左の壁の額＝白子町の地図
  books: [52, 128, 100, 156],   // 本の山＝町の本棚（一覧）
  player: [100, 134, 136, 156], // レコードプレイヤー＝レコード棚
  window: [322, 4, 424, 126]    // 窓＝ただ海を見る
};
// 押せる物のしるし（光の粒）を置く位置
const SPARK = { map: [47, 79], books: [96, 132], player: [133, 138], window: [338, 22] };
const MOON_BOX = [386, 29, 403, 46];
// マスターがいる夜（満月の夜と、はじめての夜）：しーらっこは左に寄り、右にマスターが並ぶ
const PAIR = { otterX: 96, otterScale: 0.82, masterX: 178, masterY: 68 }; // 並ぶ夜は、しーらっこを少し小さく（カウンターの線はそろえる）
// 2人が並ぶと、カウンターの上の本とランプより前に出てしまうので、描いたあとで店の絵から戻す
const FRONT = [[52, 131, 99, 150], [287, 104, 316, 150]];
let masterHere = false;          // 背景に描かれた月の範囲
let masterVisit = false;          // マスターの話のあいだだけ、奥から出てきて隣に立つ
const IMG = ['bg', 'ov', 'm_base', 'm_blink', 'm_talk', 'f_base', 'f_blink', 'f_smile', 'f_small', 'f_open', ...Array.from({ length: 10 }, (_, i) => 'w' + i)];

let UI, SCRIPT, ITEMS, MUSIC, BOARD, responder, lang;
const IM = {};
let bgData;

// ---- このバーについて：作品の考え。下に控えめな文字リンク（資料・運営情報は URL が決まったら ui.json の infoExtUrl に入れる） ----
function fillConcept() {
  const box = $('conceptBody'); box.innerHTML = '';
  for (const b of UI.aboutConcept) {
    const el = document.createElement(b.t === 'title' ? 'h2' : b.t === 'h' ? 'h3' : 'p');
    if (b.t === 'credit') { el.className = 'credit'; const s = document.createElement('small'); s.textContent = tr(b.label); const n = document.createElement('b'); n.textContent = tr(b); el.append(s, n); }
    else { if (b.t === 'title') el.className = 'cTitle'; el.textContent = tr(b); }
    box.append(el);
  }
  const ext = $('infoExt'); ext.hidden = !UI.infoExtUrl; ext.textContent = tr(UI.infoExt); if (UI.infoExtUrl) ext.href = UI.infoExtUrl;
  // つくった人の話（LCL の「はじまりの話」/story/。別のサイトなので新しいタブで開く）
  const story = $('infoStory'); story.hidden = !UI.infoStoryUrl; story.textContent = tr(UI.infoStory); if (UI.infoStoryUrl) story.href = UI.infoStoryUrl;
}

// ---- 言語 ----
const tr = o => (o && (o[lang] || o.ja)) || '';
const colon = () => lang === 'en' ? ': ' : '：';
const moonName = () => (UI.moon[lang] && UI.moon[lang].length ? UI.moon[lang] : UI.moon.ja)[moon.nameIndex()];
const fill = s => s.replace(/\{moon\}/g, moonName());

// ---- 描画 ----
const cv = $('c'), ctx = cv.getContext('2d');
ctx.imageSmoothingEnabled = false;
let anim = { mTalking: false, mBlinkUntil: 0, mNextBlink: 0, talking: false, smileUntil: 0, blinkUntil: 0, nextBlink: 0, wave: null, item: null, coaster: null };
let hoverHot = null, seaMode = false, peekKey = null, focusKey = null;
let focusFrom = 0;
function setFocus(k) { if (k !== focusKey) focusFrom = performance.now(); focusKey = k; document.body.classList.toggle('guiding', !!k); document.querySelectorAll('#places button').forEach(b => b.classList.toggle('focus', b.dataset.k === k)); $('btnInfo').classList.toggle('focus', k === 'info'); }
const audio = $('audio');        // 店のBGM
const song = new Audio(); song.loop = true; song.preload = 'none'; // レコード棚・コースターの裏で選んだ曲（止めるとBGMに戻れるよう、BGMと分けておく）
const sounding = () => !audio.paused || !song.paused;

function drawFrame(t) {
  ctx.clearRect(0, 0, G.GW, G.GH);
  ctx.drawImage(IM.bg, 0, 0);
  moon.drawShadow(ctx, bgData, moon.tonight(), MOON_BOX);

  // しーらっこ（話すときだけ口が出る）
  let key;
  if (anim.wave && t < anim.wave.end) key = 'w' + (Math.floor((t - anim.wave.start) / 100) % 10);
  else {
    anim.wave = null;
    let f = 'base';
    if (anim.talking) f = ['small', 'open', 'small', 'open', 'smile', 'small', 'open', 'small'][Math.floor(t / 130) % 8];
    else if (t < anim.smileUntil) f = 'smile';
    if (t < anim.blinkUntil && !anim.talking) f = 'blink';
    key = 'f_' + f;
  }
  const ox = masterHere ? PAIR.otterX : G.OX;
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, G.GW, G.CY); ctx.clip();
  if (masterHere) { const im = IM[key] || IM.f_base, k = PAIR.otterScale; ctx.imageSmoothingEnabled = false; ctx.drawImage(im, ox, Math.round(G.CY - (G.CY - G.OY) * k), Math.round(im.width * k), Math.round(im.height * k)); }
  else ctx.drawImage(IM[key] || IM.f_base, ox, G.OY);
  // マスター（話すときは口が開き、ときどきまばたき）
  if (masterHere) {
    let m = 'm_base';
    if (anim.mTalking && Math.floor(t / 160) % 2 === 0) m = 'm_talk';
    if (t > anim.mNextBlink) { anim.mBlinkUntil = t + 180; anim.mNextBlink = t + 2600 + Math.random() * 3800; }
    if (t < anim.mBlinkUntil) m = 'm_blink';
    ctx.drawImage(IM[m], PAIR.masterX, PAIR.masterY);
  }
  ctx.restore();
  const sg = ctx.createLinearGradient(0, G.CY - 6, 0, G.CY);
  sg.addColorStop(0, 'rgba(12,6,24,0)'); sg.addColorStop(1, 'rgba(12,6,24,0.5)');
  ctx.fillStyle = sg; ctx.fillRect(ox, G.CY - 6, masterHere ? 82 : 99, 6);
  if (masterHere) {
    ctx.fillRect(PAIR.masterX, G.CY - 6, IM.m_base.width, 6);
    FRONT.forEach(([x0, y0, x1, y1]) => ctx.drawImage(IM.bg, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0));
  }

  // ランタンとライトのゆらぎ
  const k = G.GW / 1672, fl = 0.5 + 0.5 * Math.sin(t / 260) + 0.25 * Math.sin(t / 97);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  [[1185 * k, 500 * k, 22 * k * 2.6, 0.10], [435 * k, 175 * k, 40 * k * 1.6, 0.10]].forEach(p => {
    const g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], p[2]), a = p[3] * (0.6 + 0.5 * fl);
    g.addColorStop(0, `rgba(255,170,80,${a})`); g.addColorStop(1, 'rgba(255,170,80,0)');
    ctx.fillStyle = g; ctx.fillRect(p[0] - p[2], p[1] - p[2], p[2] * 2, p[2] * 2);
  });
  ctx.restore();

  // レコードプレイヤー（曲が鳴っているあいだは盤の光が回る）
  drawPlayer(ctx, PLAYER_POS.x, PLAYER_POS.y, sounding() ? (t / 1800) % 1 : -1);

  // 話のあとに残ったコースター（カウンターの上の小さな丸）
  if (anim.coaster && !anim.item) {
    const { x, y } = COASTER_POS;
    ctx.fillStyle = '#1a1020'; ctx.fillRect(x - 6, y - 1, 13, 3); ctx.fillRect(x - 5, y - 2, 11, 5);
    ctx.fillStyle = '#c9a46a'; ctx.fillRect(x - 5, y - 1, 11, 3); ctx.fillRect(x - 4, y - 2, 9, 1);
    ctx.fillStyle = '#e8cf9a'; ctx.fillRect(x - 3, y - 2, 6, 1);
    ctx.fillStyle = '#8a6a3c'; ctx.fillRect(x - 4, y + 1, 9, 1);
  }

  // カウンターの上の謎の品
  if (anim.item) ctx.drawImage(sprite(ITEMS.find(i => i.id === anim.item).sprite), ITEM_POS.x, ITEM_POS.y);

  // 押せる物のしるし：光の粒がいつもまたたき、物が1つずつ順番にふわっと光る（どれが押せるか分かるように）
  if (document.body.classList.contains('inside') && !seaMode) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const keys = Object.keys(HOT), CYCLE = 1700 * keys.length;
    Object.entries(HOT).forEach(([k, r], i) => {
      const on = hoverHot === k || peekKey === k || focusKey === k;
      // 順番の光：自分の番の1.7秒だけ、山なりに明るくなる
      const ph = ((t % CYCLE) / 1700) - i, pulse = ph >= 0 && ph < 1 ? Math.sin(ph * Math.PI) : 0;
      const a = on ? 0.34 : 0.07 + 0.26 * pulse;
      const cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2, rad = Math.max(r[2] - r[0], r[3] - r[1]) * 0.75;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, `rgba(255,214,150,${a})`); g.addColorStop(0.6, `rgba(255,200,120,${a * 0.45})`); g.addColorStop(1, 'rgba(255,214,150,0)');
      ctx.fillStyle = g; ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      if (focusKey === k && Math.floor(t / 400) % 2 === 0) {
        ctx.strokeStyle = 'rgba(255,214,120,0.9)'; ctx.lineWidth = 1;
        ctx.strokeRect(r[0] + 0.5, r[1] + 0.5, r[2] - r[0] - 1, r[3] - r[1] - 1);
      }
      // 光の粒（十字の星）。物の右上でまたたく。自分の番のときは大きく
      const [sx, sy] = SPARK[k], tw = 0.6 + 0.4 * Math.sin(t / 380 + i * 1.7), al = on ? 1 : Math.min(1, tw + pulse * 0.4);
      const arm = on || pulse > 0.5 ? 4 : 3;
      const h = ctx.createRadialGradient(sx + 0.5, sy + 0.5, 0, sx + 0.5, sy + 0.5, 7);
      h.addColorStop(0, `rgba(255,226,150,${0.45 * al})`); h.addColorStop(1, 'rgba(255,226,150,0)');
      ctx.fillStyle = h; ctx.fillRect(sx - 7, sy - 7, 15, 15);
      ctx.fillStyle = `rgba(255,236,170,${al})`;
      ctx.fillRect(sx, sy - arm, 1, arm * 2 + 1); ctx.fillRect(sx - arm, sy, arm * 2 + 1, 1);
      ctx.fillStyle = `rgba(255,236,170,${al * 0.5})`;
      ctx.fillRect(sx - 1, sy - 1, 1, 1); ctx.fillRect(sx + 1, sy - 1, 1, 1); ctx.fillRect(sx - 1, sy + 1, 1, 1); ctx.fillRect(sx + 1, sy + 1, 1, 1);
      ctx.fillStyle = `rgba(255,255,245,${al})`; ctx.fillRect(sx, sy, 1, 1);
    });
    ctx.restore();
  }

  if (focusKey && document.body.classList.contains('inside')) drawSpotlight(t);

  if (!compact) ctx.drawImage(IM.ov, 0, 0); // 会話の枠（スマホ幅では絵の下にHTMLで出す）
  if (t > anim.nextBlink) { anim.blinkUntil = t + 170; anim.nextBlink = t + 2200 + Math.random() * 3200; }
}
// 案内のスポットライト：店の中を暗くし、案内している物だけ明るく残す。上に、はねる矢印
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
function drawSpotlight(t) {
  const r = HOT[focusKey]; if (!r) return; // 「？」など、絵の外のものを案内しているとき
  const since = Math.min(1, (t - focusFrom) / 350); // 少しずつ暗くなる
  ctx.save();
  ctx.fillStyle = `rgba(8,6,20,${0.62 * since})`;
  ctx.beginPath(); ctx.rect(0, 0, G.GW, G.GH);
  if (r) {
    const cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2, rx = (r[2] - r[0]) / 2 + 6, ry = (r[3] - r[1]) / 2 + 6;
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2, true);
  }
  ctx.fill('evenodd');
  ctx.restore();
  if (!r) return; // 伝言板は下のボタンを示す
  // はねる矢印（ドット）
  const bounce = REDUCE ? 0 : Math.round(Math.abs(Math.sin(t / 260)) * 4);
  // 照らしている物のまわりに、光の輪
  const cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2, pulse = REDUCE ? 0.6 : 0.45 + 0.35 * Math.sin(t / 300);
  ctx.save(); ctx.strokeStyle = `rgba(255,211,94,${pulse})`; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.ellipse(cx, cy, (r[2] - r[0]) / 2 + 6, (r[3] - r[1]) / 2 + 6, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  const S = 2, ax = Math.round(cx), ay = r[1] < 20 ? r[1] + 4 + bounce : Math.max(2, r[1] - 6 - 12 * S / 2 - bounce * S);
  const rows = ['kkkkkkkkk', 'kYYYYYYYk', '.kYYYYYk.', '..kYYYk..', '...kYk...', '....k....'];
  rows.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch === '.') return;
    ctx.fillStyle = ch === 'k' ? '#1a1020' : '#ffd35e';
    ctx.fillRect(ax - 4 * S + i * S, ay + j * S, S, S);
  }));
}
function loop() { try { drawFrame(performance.now()); } finally { requestAnimationFrame(loop); } }
// 文字送りは絵の更新と切り離す（画面が裏に回っても会話が止まらないように）
setInterval(() => typeStep(performance.now()), 50);

// ---- 会話の枠に文字を置く ----
const stage = $('stage'), nameEl = $('name'), msgEl = $('msg'), moreEl = $('more');
let compact = false;
function layout() {
  compact = document.querySelector('main').clientWidth < 600;
  document.body.classList.toggle('compact', compact);
  if (compact) { nameEl.removeAttribute('style'); msgEl.removeAttribute('style'); return; }
  const w = stage.clientWidth, s = w / G.GW, b = G.box, NW = 70;
  Object.assign(nameEl.style, { left: (b[0] + 8) * s + 'px', top: (b[1] - 6) * s + 'px', width: NW * s + 'px', height: 14 * s + 'px', lineHeight: 14 * s + 'px' });
  let nf = Math.max(8, w * 0.03);
  while (nf > 6) { nameEl.style.fontSize = nf + 'px'; if (nameEl.scrollWidth <= nameEl.clientWidth) break; nf -= 0.5; }
  const availH = (b[3] - b[1] - 14) * s, availW = (b[2] - b[0] - 58) * s;
  Object.assign(msgEl.style, { left: (b[0] + 9) * s + 'px', top: (b[1] + 9) * s + 'px', width: availW + 'px', height: availH + 'px' });
  // いちばん長いセリフが2〜3行に収まる文字の大きさにする
  const keep = msgEl.textContent;
  msgEl.textContent = longest;
  let fs = Math.max(9, w * 0.04);
  while (fs > 8) { msgEl.style.fontSize = fs + 'px'; if (msgEl.scrollHeight <= availH + 1) break; fs -= 0.5; }
  msgEl.textContent = keep;
}
let longest = '';

// ---- 会話の進行 ----
let queue = [], cur = null, shown = 0, lastType = 0, onQueueDone = null, waitingTap = false;
function cond(c) {
  if (!c) return true;
  if (c.has && !store.has(c.has)) return false;
  if (c.not && store.has(c.not)) return false;
  if (c.hasAll && !c.hasAll.every(store.has)) return false;
  if (c.notAll && c.notAll.every(store.has)) return false;
  if (c.first !== undefined && (store.state().visits <= 1) !== c.first) return false;
  if (c.full !== undefined && (moon.nameIndex() === 4) !== c.full) return false; // 満月の夜（マスターが表にいる）
  if (c.pool === 'some' && !poolChoices().length) return false;
  if (c.pool === 'empty' && poolChoices().length) return false; // 今夜の品を、もう聞き終わった
  const allHeard = () => (SCRIPT.stories || []).every(s => store.has(s.id));
  if (c.pool === 'none' && (poolChoices().length || !allHeard())) return false;
  if (c.pool === 'later' && (poolChoices().length || allHeard())) return false;
  return true;
}
function say(lines, done) { queue = lines.filter(l => cond(l.if)); onQueueDone = done; nextLine(); }
function nextLine() {
  moreEl.hidden = true; waitingTap = false;
  cur = queue.shift();
  if (!cur) { anim.talking = false; setFocus(null); const d = onQueueDone; onQueueDone = null; d && d(); return; }
  const who = SCRIPT.cast[cur.who] || {};
  // マスターの話（奥から出てくる場面）では、最初のセリフから姿を見せる
  if (cur.who === 'master' && !masterHere && document.body.classList.contains('masterTime')) { masterHere = true; masterVisit = true; }
  nameEl.textContent = cur.who === 'master' && masterHere ? tr(UI.masterSays) : tr(who.name); // 姿が見える夜は「奥の声」ではない
  if (cur.focus) { const order = ['map', 'books', 'player', 'window', 'board'], i = order.indexOf(cur.focus); if (i >= 0) nameEl.textContent += '　' + tr(UI.guideStep).replace('{n}', i + 1).replace('{all}', order.length); }
  msgEl.className = 'msg' + (cur.who === 'narr' ? ' narr' : '');
  cur.full = fill(tr(cur.text)); shown = 0; msgEl.textContent = '';
  setFocus(cur.focus || null);
  anim.talking = cur.who === 'otter'; anim.mTalking = cur.who === 'master' && masterHere;
  layout();
}
function typeStep(t) {
  if (!cur || waitingTap || t - lastType < 55) return;
  lastType = t;
  if (shown < cur.full.length) { shown++; msgEl.textContent = cur.full.slice(0, shown); }
  else finishLine();
}
function finishLine() {
  msgEl.textContent = cur.full; shown = cur.full.length;
  if (anim.talking) anim.smileUntil = performance.now() + 900;
  anim.talking = false; anim.mTalking = false; waitingTap = true;
  // 最後のセリフで選択肢が出る場合は、タップを待たずに出す
  if (!queue.length && pendingChoices) { const d = onQueueDone; onQueueDone = null; d && d(); return; }
  moreEl.hidden = false;
}
function tap() {
  if (!$('door').hidden || !cur) return;
  if (!waitingTap) finishLine();
  else if (queue.length || onQueueDone) nextLine();
}
// 絵の上のどの物を押したか（背景の格子の座標で調べる）。
// スマホでは物が小さいので、少し外れていても、いちばん近い物を押したことにする
function hotAt(e) {
  if (e.target !== cv || !document.body.classList.contains('inside')) return null;
  const r = cv.getBoundingClientRect(), gx = (e.clientX - r.left) / r.width * G.GW, gy = (e.clientY - r.top) / r.height * G.GH;
  const pad = 26 / (r.width / G.GW); // 画面で約26pxぶんの余白
  let best = null, bd = Infinity;
  for (const [k, h] of Object.entries(HOT)) {
    const dx = Math.max(h[0] - gx, 0, gx - h[2]), dy = Math.max(h[1] - gy, 0, gy - h[3]), d = Math.hypot(dx, dy);
    if (d <= pad && d < bd) { best = k; bd = d; }
  }
  return best;
}
stage.addEventListener('click', e => {
  if (seaMode) return leaveSea();
  if (!$('peek').hidden) { closePeek(); return; } // 案内が出ているときは、まず案内を閉じるだけ
  const h = hotAt(e);
  if (h) return openPeek(h);
  tap();
});
cv.addEventListener('mousemove', e => { hoverHot = hotAt(e); cv.style.cursor = hoverHot ? 'pointer' : ''; });
cv.addEventListener('mouseleave', () => { hoverHot = null; });
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && document.activeElement === document.body) { e.preventDefault(); tap(); } });

// ---- 話の棚：来るたびに、まだ聞いていない話から2つがカウンターに並ぶ ----
let tonightPick = null, infoHintPending = false;
function poolChoices() {
  const all = SCRIPT.stories || [];
  if (!tonightPick) {
    const unheard = all.filter(s => !store.has(s.id));
    for (let i = unheard.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [unheard[i], unheard[j]] = [unheard[j], unheard[i]]; }
    tonightPick = unheard.slice(0, 2).map(s => s.id);
  }
  return tonightPick.filter(id => !store.has(id)).map(id => all.find(s => s.id === id)).map(s => ({ text: s.choice, next: s.start }));
}
// コースターが決まった枚数になったら、マスターの話（一度だけ）
function pendingMaster() {
  const n = store.state().items.length;
  return (SCRIPT.master || []).find(m => n >= m.at && !store.seen(m.node));
}

let pendingChoices = false;
async function play(id) {
  // はじめての夜の「？」の案内は、店内の案内の中で「？」を光らせて伝える（下に別のお知らせは出さない）
  if (id === 'hub') { const m = pendingMaster(); if (m) { store.see(m.node); id = m.node; } }
  const node = await responder.node(id, { items: store.state().items });
  document.body.classList.toggle('masterTime', !!node.special);
  if (!node.special && masterVisit) { masterHere = false; masterVisit = false; } // 話が終わったら奥へ戻る
  setChoices([]);
  anim.item = node.show || null;
  const choices = [...(node.pool ? poolChoices() : []), ...(node.choices || [])].filter(c => cond(c.if));
  pendingChoices = !node.give && choices.length > 0;
  say(node.lines || [], () => afterLines(node, choices));
  if (!(node.lines || []).filter(l => cond(l.if)).length) { /* セリフなしの場面 */ }
}
function afterLines(node, choices) {
  // 町のカードなどを開いて、閉じたら続ける
  if (node.card === 'about') return openCard(town.about(), { onBack: () => route(node, choices) });
  if (node.give) return giveItem(node.give, () => {
    pendingChoices = choices.length > 0;
    say(node.after || [], () => route(node, choices));
  });
  route(node, choices);
}
function route(node, choices) {
  pendingChoices = false;
  if (choices.length) return setChoices(choices.map(c => ({ label: tr(c.text), go: () => play(c.next) })));
  if (node.next) return play(node.next);
  if (node.end) {
    cur = null; anim.item = null;
    leaveBar();
  }
}
function setChoices(list) {
  const box = $('choices'); box.innerHTML = '';
  list.forEach(c => {
    const b = document.createElement('button'); b.textContent = c.label;
    if (c.primary) b.className = 'primary';
    b.onclick = e => { e.stopPropagation(); box.innerHTML = ''; c.go(); };
    box.appendChild(b);
  });
}

// ---- 話のあとに、コースターが残る ----
function coasterEl(it, scale) {
  const d = document.createElement('div'); d.className = 'coaster';
  d.appendChild(big(it.sprite, scale)); return d;
}
function giveItem(id, done) {
  const it = ITEMS.find(i => i.id === id);
  anim.item = id;
  moreEl.hidden = true; waitingTap = true;
  setTimeout(() => {
    store.addItem(id); anim.item = null; anim.coaster = id;
    $('giftArt').innerHTML = ''; $('giftArt').appendChild(coasterEl(it, 6));
    $('giftName').textContent = tr(it.name);
    $('giftFront').textContent = tr(it.front);
    $('giftGot').textContent = tr(UI.got).replace('{name}', tr(it.name));
    $('gift').hidden = false; $('giftOk').focus();
    const close = () => { $('gift').hidden = true; };
    $('giftOk').onclick = () => { close(); done(); };
    $('giftBack').onclick = () => { close(); openCard(it, { onBack: done }); };
  }, 700);
}

// ---- 裏面（コースターの裏・地図の場所） ----
let cardBackFn = null;
function srcEl(s) {
  const src = document.createElement('span'); src.className = 'src';
  src.append(tr(UI.source) + (lang === 'en' ? ': ' : '：')); const stl = (lang === 'en' && s.source.title_en) || s.source.title;
  if (s.source.url) { const a = document.createElement('a'); a.href = s.source.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = stl; src.append(a); }
  else src.append(stl);
  return src;
}
function sectionEl(s) {
  const d = document.createElement('div'); d.className = 'sec ' + s.kind;
  const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = tr(UI['kind_' + s.kind]);
  d.append(tag);
  if (s.status === 'pending') { const p = document.createElement('span'); p.className = 'pending'; p.textContent = tr(UI.pending); d.append(p); }
  d.append(document.createElement('br'), document.createTextNode(tr(s.text)));
  if (s.source) d.append(srcEl(s));
  return d;
}
function linkBtn(label, fn) { const b = document.createElement('button'); b.className = 'link'; b.textContent = label; b.onclick = fn; return b; }
function openCard(it, opt = {}) {
  closePanels();
  $('cardArt').innerHTML = ''; $('cardArt').appendChild(coasterEl(it, 3));
  $('cardName').textContent = tr(it.name);
  $('cardFront').textContent = tr(it.front);
  const body = $('cardBody'); body.innerHTML = '';
  town.sortKinds(it.sections).forEach(s => body.append(sectionEl(s)));
  const meta = document.createElement('div'); meta.className = 'meta';
  const pl = it.placeId && town.place(it.placeId);
  if (pl) meta.append(linkBtn(tr(UI.seeOnMap), () => { closePanels(); town.openMap(pl.id); }));
  const tk = it.song && (MUSIC.tracks || []).find(x => x.id === it.song);
  // 曲があるカードにだけ曲の行を出す（曲が増えたら music.json と items.json の song で自動で出る）
  if (it.id !== 'about' && tk) {
    const h = document.createElement('p'); h.className = 'songHead'; h.textContent = tr(UI.listen);
    const box = document.createElement('div'); box.className = 'cardSong'; box.append(h, recRow(tk)); body.append(box); // その場で聴ける（棚の一覧から探さなくていい）
  }
  if (meta.children.length) body.append(meta);
  cardBackFn = opt.onBack || null;
  $('cardBack').textContent = tr(cardBackFn ? UI.close : UI.back);
  $('card').hidden = false;
  $('card').querySelector('.panel').scrollTop = 0; $('cardBack').focus({ preventScroll: true });
}
// 会話の途中で開いたカードは、どの閉じ方でも会話の続きに戻す（外側を押す・地図へ・レコードへでも止まらない）
function closeCard(orElse) { $('card').hidden = true; const f = cardBackFn; cardBackFn = null; if (f) f(); else if (orElse) orElse(); }
$('cardBack').onclick = () => closeCard(openShelf);
function closePanels() { ['shelf', 'records', 'info', 'board'].forEach(id => { $(id).hidden = true; }); closeCard(); }

// ---- 町の本棚（本の山）：場所の一覧と、聞いた話のコースター ----
function openShelf() {
  closePanels();
  const grid = $('shelfGrid'); grid.innerHTML = '';
  const mine = ITEMS.filter(it => store.has(it.id));
  $('shelfMine').hidden = !mine.length;
  mine.forEach(it => {
    const b = document.createElement('button'); b.className = 'slot';
    b.append(coasterEl(it, 3), document.createTextNode(tr(it.name)));
    b.onclick = () => openCard(it);
    grid.appendChild(b);
  });
  town.fillList($('shelfPlaces'));
  const ab = document.createElement('button'); ab.className = 'plItem aboutBtn'; ab.textContent = tr(UI.aboutBtn);
  ab.onclick = () => openCard(town.about());
  $('shelfPlaces').prepend(ab);
  $('shelf').hidden = false; $('shelfClose').focus({ preventScroll: true });
}
$('shelfClose').onclick = () => { $('shelf').hidden = true; };
['shelf', 'card', 'records', 'board'].forEach(id => $(id).addEventListener('click', e => { if (e.target.id === id) { if (id === 'card') closeCard(); else $(id).hidden = true; } }));

// ---- レコード棚 ----
// 曲の1行（ジャケット・曲名・再生／一時停止・停止）。レコード棚とコースターの裏で同じものを使う
function recRow(tk) {
  const li = document.createElement('div'); li.className = 'rec'; li.dataset.id = tk.id;
  const jacket = document.createElement('div'); jacket.className = 'jacket'; jacket.style.background = tk.color || '#3a2e5a';
  if (tk.cover) { const im = document.createElement('img'); im.src = imgSrc(tk.cover); im.alt = ''; jacket.append(im); }
  const txt = document.createElement('div'); txt.className = 'recTxt';
  const h = document.createElement('b'); h.textContent = tr(tk.title);
  const p = document.createElement('p'); p.textContent = tr(tk.note);
  txt.append(h, p);
  if (tk.link) { const a = document.createElement('a'); a.href = tk.link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = tr(UI.listenElsewhere); txt.append(a); }
  // 再生／一時停止（同じボタン）と、停止（最初に戻す）
  const ctl = document.createElement('div'); ctl.className = 'recCtl';
  const b = document.createElement('button'); b.className = 'play';
  b.onclick = () => (song.dataset.id === tk.id && !song.paused ? pauseSong() : playSong(tk));
  const st = document.createElement('button'); st.textContent = '■'; st.className = 'stop'; st.setAttribute('aria-label', tr(UI.recStop)); st.title = tr(UI.recStop);
  st.onclick = () => { stopSong(); b.focus({ preventScroll: true }); };
  ctl.append(b, st);
  li.append(jacket, txt, ctl); updateRec(li);
  return li;
}
function updateRec(li) {
  const loaded = song.dataset.id === li.dataset.id, playing = loaded && !song.paused, paused = loaded && !playing && song.currentTime > 0;
  li.classList.toggle('on', playing); li.classList.toggle('paused', paused);
  const b = li.querySelector('.play'); b.textContent = playing ? '❚❚' : '▶'; b.title = tr(playing ? UI.recPause : UI.recPlay); b.setAttribute('aria-label', b.title);
  li.querySelector('.stop').disabled = !(playing || paused);
}
function openRecords() {
  closePanels();
  const list = $('recList'); list.innerHTML = '';
  const tracks = (MUSIC.tracks || []).filter(t => !t.hidden); // 店のBGM（hidden）は棚に並べない
  tracks.forEach(tk => list.append(recRow(tk)));
  // まだ曲がない棚は「入荷待ち」の空きジャケットを見せる
  for (let i = tracks.length; i < 3; i++) {
    const li = document.createElement('div'); li.className = 'rec empty';
    const jacket = document.createElement('div'); jacket.className = 'jacket';
    const txt = document.createElement('div'); txt.className = 'recTxt'; txt.textContent = tr(UI.recWaiting);
    li.append(jacket, txt); list.append(li);
  }
  $('records').hidden = false; $('recClose').focus({ preventScroll: true });
}
$('recClose').onclick = () => { $('records').hidden = true; };

// ---- 窓：ただ海を見る（文字を消して、画面を押すと戻る） ----
function enterSea() {
  closePanels(); closePeek(); seaMode = true; document.body.classList.add('sea');
  $('seaView').hidden = false; $('seaHint').textContent = tr(UI.seaHint);
  $('seaView').classList.remove('hintGone'); setTimeout(() => $('seaView').classList.add('hintGone'), 3500);
  sea.start($('seaCv'), moon.tonight());
  return;
  closePanels(); seaMode = true; document.body.classList.add('sea');
  toast(tr(UI.seaHint), 2600);
}
function leaveSea() { seaMode = false; document.body.classList.remove('sea'); $('seaView').hidden = true; sea.stop(); }
$('seaView').addEventListener('click', () => leaveSea());
addEventListener('resize', () => { if (seaMode) sea.start($('seaCv'), moon.tonight()); });

// ---- 店の物を押したとき ----
function openPlace(k) {
  if (k === 'map') return town.openMap();
  if (k === 'books') return openShelf();
  if (k === 'player') return openRecords();
  if (k === 'window') return enterSea();
  if (k === 'board') return openBoard();
}

// ---- 伝言板：町の話を集める（載せるのは、いずみPが選んだものだけ） ----
function openBoard(opt = {}) {
  closePanels();
  const box = $('boardNotes'); box.innerHTML = '';
  const notes = BOARD.notes || [];
  // まだ貼ったメモがないあいだは、見本のメモを「見本」のはんこ付きで並べる
  if (!notes.length) {
    (UI.boardSamples || []).forEach((n, i) => {
      const d = document.createElement('div'); d.className = 'note sample c' + (i % 4); d.setAttribute('aria-label', tr(UI.boardStamp));
      const t = document.createElement('p'); t.textContent = tr(n.text);
      const m = document.createElement('span'); m.className = 'noteMeta'; m.textContent = tr(n.meta);
      const st = document.createElement('span'); st.className = 'stamp'; st.textContent = tr(UI.boardStamp); st.setAttribute('aria-hidden', 'true');
      d.append(t); if (n.meta) d.append(m); d.append(st); box.append(d); // 見本の呼び名・日付は、いまは出さない
    });
  }
  const sorted = notes.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')), SHOW = BOARD.show || 6;
  const noteEl = (n, i) => {
    const d = document.createElement('div'); d.className = 'note c' + (i % 4);
    const t = document.createElement('p'); t.textContent = tr(n.text);
    const m = document.createElement('span'); m.className = 'noteMeta'; m.textContent = (n.from ? tr(n.from) + (lang === 'en' ? '  ' : '　') : '') + tr(UI.boardPinned) + colon() + n.date;
    d.append(t, m);
    const pl = n.place && town.place(n.place);
    if (pl) { const m = document.createElement('button'); m.className = 'toMap'; m.textContent = tr(UI.noteMap).replace('{name}', tr(pl.name)); m.onclick = () => { closePanels(); town.openMap(pl.id, { pinOnly: true }); }; d.append(m); }
    return d;
  };
  sorted.slice(0, SHOW).forEach((n, i) => box.append(noteEl(n, i)));
  const older = sorted.slice(SHOW);
  if (older.length) {
    const wrap = document.createElement('div'); wrap.className = 'olderNotes'; wrap.hidden = true;
    older.forEach((n, i) => wrap.append(noteEl(n, i + SHOW)));
    const t = document.createElement('button'); t.className = 'olderToggle'; t.textContent = tr(UI.boardOlder).replace('{n}', older.length);
    t.onclick = () => { wrap.hidden = !wrap.hidden; t.textContent = wrap.hidden ? tr(UI.boardOlder).replace('{n}', older.length) : tr(UI.boardOlderHide); };
    box.append(t, wrap);
  }
  const s = $('boardSendBox'); s.innerHTML = '';
  if (BOARD.post) { buildWriteForm(s, opt); $('board').hidden = false; if (opt.write) setTimeout(() => s.scrollIntoView({ block: 'start' }), 50); else $('boardClose').focus({ preventScroll: true }); return; }
  if (BOARD.form) { const a = document.createElement('a'); a.className = 'btnLink primaryLink'; a.href = BOARD.form; a.target = '_blank'; a.rel = 'noopener'; a.textContent = tr(UI.boardSend); s.append(a); }
  else { const p = document.createElement('p'); p.className = 'sub'; p.textContent = tr(UI.boardSoon); s.append(p); }
  $('board').hidden = false; $('boardClose').focus({ preventScroll: true });
}
$('boardClose').onclick = () => { $('board').hidden = true; };
// 伝言板の中で書いて送る（店の外に出ない）。中身は同じ Google フォームに届き、回答のスプレッドシートにたまる。
// Google からの返事は読めないので、通信そのものが失敗したときだけ「受付（Googleフォーム）」を案内する。
let writeDraft = {};
function buildWriteForm(box, opt) {
  const P = BOARD.post, el = (t, cls, txt) => { const e = document.createElement(t); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  if (opt.place) writeDraft.place = opt.place;
  if (!opt.write && !writeDraft.open) {
    const b = el('button', 'primary writeOpen', tr(UI.boardWrite));
    b.onclick = () => { writeDraft.open = true; buildWriteForm(box, { write: true }); };
    box.replaceChildren(b); return;
  }
  writeDraft.open = true;
  const f = el('form', 'memo'); f.noValidate = true;
  const lab = (txt, ctl) => { const l = el('label', 'fld'); l.append(el('span', 'fl', txt), ctl); return l; };
  const kinds = el('fieldset', 'kinds'); kinds.append(el('legend', 'fl', tr(UI.wKind)));
  P.kinds.forEach(k => { const l = el('label', 'chip'); const r = el('input'); r.type = 'radio'; r.name = 'kind'; r.value = k.v; r.checked = writeDraft.kind === k.v; l.append(r, el('span', null, lang === 'en' ? k.en : k.v)); kinds.append(l); });
  const place = el('input'); place.name = 'place'; place.maxLength = 60; place.value = writeDraft.place || '';
  const text = el('textarea'); text.name = 'text'; text.rows = 4; text.maxLength = 600; text.placeholder = tr(UI.wTextPh); text.value = writeDraft.text || '';
  const rel = el('select'); rel.name = 'relation'; rel.append(new Option(tr(UI.wRelationNone), ''));
  P.relations.forEach(r => rel.append(new Option(lang === 'en' ? r.en : r.v, r.v))); rel.value = writeDraft.relation || '';
  const name = el('input'); name.name = 'name'; name.maxLength = 30; name.value = writeDraft.name || '';
  const ag = el('label', 'agree'); const cb = el('input'); cb.type = 'checkbox'; cb.name = 'agree'; cb.checked = !!writeDraft.agree; ag.append(cb, el('span', null, tr(UI.wAgree)));
  const msg = el('p', 'wMsg'); msg.setAttribute('role', 'status');
  const send = el('button', 'primary', tr(UI.wSend)); send.type = 'submit';
  // 投稿の条件とプライバシーポリシーへの直接のリンク（新しいタブで開く。書きかけは消えない）
  const pol = el('p', 'wNote wPolicy', tr(UI.wPolicy) + ' ');
  const pre = lang === 'en' ? 'en/' : '';
  [['guide/', UI.guideTitle], ['privacy/', UI.privacyTitle]].forEach(([u, t], i) => { const a = el('a', null, tr(t)); a.href = pre + u; a.target = '_blank'; a.rel = 'noopener'; if (i) pol.append(' ・ '); pol.append(a); });
  f.append(kinds, lab(tr(UI.wPlace), place), lab(tr(UI.wText), text), lab(tr(UI.wRelation), rel), lab(tr(UI.wName), name), ag, el('p', 'wNote', tr(UI.wNote)), pol, msg, send);
  // 書きかけは、パネルを閉じても消えないように覚えておく（このページを開いているあいだだけ）
  f.oninput = f.onchange = () => { writeDraft = { open: true, kind: (f.querySelector('input[name=kind]:checked') || {}).value, place: place.value, text: text.value, relation: rel.value, name: name.value, agree: cb.checked }; msg.textContent = ''; };
  f.onsubmit = async e => {
    e.preventDefault();
    const kind = (f.querySelector('input[name=kind]:checked') || {}).value;
    if (!kind || !text.value.trim() || !cb.checked) { msg.textContent = tr(UI.wNeed); return; }
    const body = new URLSearchParams(), E = P.entries;
    body.append(E.kind, kind); body.append(E.text, text.value.trim()); body.append(E.agree, P.agree);
    if (place.value.trim()) body.append(E.place, place.value.trim());
    if (rel.value) body.append(E.relation, rel.value);
    if (name.value.trim()) body.append(E.name, name.value.trim());
    send.disabled = true; send.textContent = tr(UI.wSending);
    try {
      await fetch(P.action, { method: 'POST', mode: 'no-cors', body });
      writeDraft = {};
      const done = el('div', 'memo sent'); done.append(el('p', null, tr(UI.wThanks)));
      const again = el('button', null, tr(UI.wAnother)); again.onclick = () => buildWriteForm(box, { write: true });
      done.append(again); box.replaceChildren(done);
    } catch (err) {
      send.disabled = false; send.textContent = tr(UI.wSend);
      msg.textContent = tr(UI.wFail) + ' ';
      const a = el('a', null, tr(UI.wOpenForm)); a.href = BOARD.form; a.target = '_blank'; a.rel = 'noopener'; msg.append(a);
    }
  };
  box.replaceChildren(f);
  if (opt.write) (opt.place ? text : kinds.querySelector('input')).focus({ preventScroll: true });
}

// 絵の中の物を押したときは、いきなり開かず、まず小さな案内を出す（うっかり押しても戸惑わないように）
function openPeek(k) {
  peekKey = k;
  $('peekIc').className = 'ic ic-' + { map: 'map', books: 'books', player: 'rec', window: 'sea' }[k];
  $('peekTitle').textContent = tr(UI['peek_' + k + '_t']);
  $('peekText').textContent = tr(UI['peek_' + k]);
  $('peekGo').textContent = tr(k === 'window' ? UI.seaGo : UI.open);
  $('peekNo').textContent = tr(UI.close);
  $('peek').hidden = false;
}
function closePeek() { $('peek').hidden = true; peekKey = null; }
$('peekGo').onclick = e => { e.stopPropagation(); const k = peekKey; closePeek(); openPlace(k); };
$('peekNo').onclick = e => { e.stopPropagation(); closePeek(); };
$('guideSkip').onclick = e => { e.stopPropagation(); queue = []; onQueueDone = null; setFocus(null); setChoices([]); play('guide_skip'); };
$('peek').addEventListener('click', e => e.stopPropagation());
document.querySelectorAll('#places button').forEach(b => {
  b.onclick = e => { e.stopPropagation(); openPlace(b.dataset.k); };
  b.onmouseenter = b.onfocus = () => { hoverHot = b.dataset.k; };
  b.onmouseleave = b.onblur = () => { hoverHot = null; };
});

// ---- 音楽（押したときだけ鳴る。今夜の一曲は月の形で選ぶ） ----
function tonightTrack() { const t = MUSIC.tracks || []; return t.find(x => x.theme) || (t.length ? t[moon.nameIndex() % t.length] : null); }
// ♪＝店の音ぜんぶのオン／オフ。BGMを流しているときに曲を選ぶとBGMは休み、曲を止めるとBGMが続きから戻る
let bgmOn = false;
function playBgm() {
  const tk = tonightTrack(); if (!tk) return;
  if (audio.dataset.id !== tk.id) { audio.src = tk.src; audio.dataset.id = tk.id; }
  audio.play().catch(() => {});
}
function playSong(tk) {
  audio.pause();
  if (song.dataset.id !== tk.id) { song.src = tk.src; song.dataset.id = tk.id; }
  song.play().catch(() => {}); showMusic();
}
function pauseSong() { song.pause(); if (bgmOn) playBgm(); showMusic(); }
function stopSong() { song.pause(); try { song.currentTime = 0; } catch (e) { /* 読み込み前 */ } if (bgmOn) playBgm(); showMusic(); }
function showMusic() {
  const on = sounding(); store.set('music', on);
  $('btnMusic').setAttribute('aria-pressed', on);
  $('btnSound').setAttribute('aria-pressed', on); $('soundTxt').textContent = tr(on ? UI.soundOn : UI.soundOff);
  $('musicTxt').textContent = on ? 'ON' : 'OFF';
  document.querySelectorAll('.rec[data-id]').forEach(updateRec);
}
// 画像の場所（スマホ用の1ファイル版では、中に埋め込んだ画像を使う）
function imgSrc(p) { return (typeof __IMG !== 'undefined' && __IMG[p]) || p; }
function setMusic(on) {
  if (on && !tonightTrack()) { toast(tr(UI.musicPending)); on = false; }
  bgmOn = on;
  if (on) { if (song.paused) playBgm(); } else { audio.pause(); song.pause(); }
  showMusic();
}
$('btnMusic').onclick = () => setMusic(!store.state().music);
// 入口：音をオンにして入ってもらう案内（押したときだけ鳴る。自動では鳴らさない）
$('btnSound').onclick = e => { e.stopPropagation(); setMusic(!store.state().music); };

let toastTimer;
function toast(s, ms = 2200) { const el = $('toast'); el.textContent = s; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => el.hidden = true, ms); }

// ---- 言語 ----
function applyLang() {
  document.documentElement.lang = lang;
  $('btnLang').textContent = lang === 'ja' ? 'EN' : 'JA'; $('btnLang').title = lang === 'ja' ? 'English' : '日本語';
  buildNeon();
  for (const k of ['errMsg', 'errSub']) $(k).dataset.t = tr(UI[k]); // 検索エンジンに「見つかりません」のページと思われないよう、文字はCSSで描く
  $('infoTown').textContent = tr(UI.readTown);
  fillConcept();
  for (const k of ['fiction1', 'fiction2', 'skip', 'shelfTitle', 'shelfNote', 'shelfMine', 'recTitle', 'recNote']) $(k === 'skip' ? 'btnSkip' : k).textContent = tr(UI[k]);
  $('infoTitle').textContent = tr(UI.info); $('btnInfo').title = tr(UI.info); $('infoClose').textContent = tr(UI.close);
  applyClosed();
  $('btnEnter').textContent = tr(UI.enter); $('soundHint').textContent = tr(UI.soundHint); $('soundTxt').textContent = tr(store.state().music ? UI.soundOn : UI.soundOff); $('giftOk').textContent = tr(UI.close); $('giftBack').textContent = tr(UI.flip);
  $('recClose').textContent = tr(UI.close);
  $('moreTxt').textContent = tr(UI.tapNext); $('guideSkip').textContent = tr(UI.guideSkip);
  for (const k of ['boardTitle', 'boardLead', 'boardText', 'boardBadge']) $(k).textContent = tr(UI[k]);
  $('boardClose').textContent = tr(UI.close);
  $('giftHow').textContent = tr(UI.giftHow); $('shelfHow').textContent = tr(UI.shelfHow);
  $('btnReset').textContent = tr(UI.reset); $('btnGuide').textContent = tr(UI.guide); $('resetQ').textContent = tr(UI.resetQ);
  $('resetYes').textContent = tr(UI.resetYes); $('resetNo').textContent = tr(UI.resetNo);
  document.querySelectorAll('#places button').forEach(b => { b.querySelector('span').textContent = tr(UI['place_' + b.dataset.k]); });
  town.setLang(lang);
  { // 画面下の案内：英語のときは template#footEn の中身に差し替える（日本語は index.html のまま）
    const f = document.querySelector('.siteFoot'), t = $('footEn');
    if (f && t) { f.dataset.ja ??= f.innerHTML; f.innerHTML = lang === 'en' ? t.innerHTML : f.dataset.ja; }
  }
  $('shelfClose').textContent = tr(UI.close); $('cardBack').textContent = tr(UI.back);
  $('moonLabel').textContent = tr(UI.moonLabel) + (lang === 'en' ? ': ' : '：') + moonName();
  longest = Object.values(SCRIPT.nodes).flatMap(n => [...(n.lines || []), ...(n.after || [])]).map(l => fill(tr(l.text))).reduce((a, b) => (b.length > a.length ? b : a), '');
  layout();
}
$('btnLang').onclick = () => { lang = lang === 'ja' ? 'en' : 'ja'; store.set('lang', lang); applyLang(); drawWall(); };

// ---- 入店 ----
function enter() {
  $('door').hidden = true; document.body.classList.add('inside');
  const first = store.state().visits === 0;
  // マスターがカウンターに立つのは、満月の夜と、はじめての夜（はじめての人は必ず一度会える）
  masterHere = moon.nameIndex() === 4 || first; masterVisit = false;
  store.visit(); anim.coaster = null; leaveSea(); closePeek(); tonightPick = null;
  markInside();
  play(first ? SCRIPT.start.first : SCRIPT.start.return);
  // はじめての夜だけ、「このバーについて」を一度案内する
  if (first) infoHintPending = true;
  if (deepPlace && town.place(deepPlace)) { const id = deepPlace; deepPlace = null; setTimeout(() => town.openMap(id), 400); }
}
// 店を出る：店の中が暗くなって、入口（看板と扉）に戻る。扉を開ければ、また入れる
function leaveBar() {
  closePanels(); closePeek(); if (!song.paused) stopSong();
  try { sessionStorage.removeItem(INSIDE); } catch (e) { /* 保存できない環境 */ }
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dark = document.createElement('div'); dark.className = 'goOut'; document.body.append(dark); // 暗くなる幕（この間は押せない）
  setTimeout(() => {
    const d = $('door');
    entranceTimers.forEach(clearTimeout);
    d.classList.remove('instant', 'opening', 'p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7');
    document.body.classList.remove('inside', 'masterTime', 'fromLight'); nameEl.textContent = ''; msgEl.textContent = ''; moreEl.hidden = true;
    d.classList.add('ret'); applyClosed(); d.hidden = false;
    scrollTo(0, 0); layout(); drawWall(); runEntrance();
    dark.remove();
  }, still ? 0 : 700);
}
// ---- 開店前（2026-12-16 18:00 日本時間まで）：扉のかわりに開店日の札を出す ----
// 12/16 0:00 からは札を「今夜18時」に変える。確認用の裏口：?ura=鍵 で一度開けば、そのブラウザではずっと入れる。開店後はこの仕組みは何もしない
const OPEN_AT = Date.parse('2026-12-16T18:00:00+09:00'), OPEN_DAY = Date.parse('2026-12-16T00:00:00+09:00'), URA = 'lclnb.ura';
let uraNow = false;
{ const q = new URLSearchParams(location.search);
  if (q.get('ura') === 'd9c85da11b') {
    uraNow = true; try { localStorage.setItem(URA, '1'); } catch (e) { /* 保存できない環境 */ }
    q.delete('ura'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
  } }
function isClosed() {
  if (Date.now() >= OPEN_AT || uraNow) return false;
  try { return !localStorage.getItem(URA); } catch (e) { return true; }
}
function applyClosed() {
  const c = isClosed();
  $('door').classList.toggle('closed', c); $('openDay').hidden = !c;
  $('fiction2').textContent = tr(c ? UI.closedFic : UI.fiction2);
  const today = Date.now() >= OPEN_DAY;
  $('openDate').textContent = tr(today ? UI.closedDateToday : UI.closedDate);
  $('openNote').textContent = tr(today ? UI.closedNoteToday : UI.closedNote);
  return c;
}
// 開いたまま0時をむかえたら札が「今夜」に変わり、18時をむかえたら、そのまま扉が出る
setInterval(() => {
  if (!UI || !$('door').classList.contains('closed')) return;
  if (isClosed()) applyClosed(); else { applyClosed(); drawWall(); }
}, 30000);
// 店に入ったことを、このタブの中だけ覚えておく（案内ページへ行って戻ったとき、入口から出直さないため）。
// タブを閉じれば消えるので、次の夜はまた看板から始まる
const INSIDE = 'lclnb.inside';
function markInside() { try { sessionStorage.setItem(INSIDE, JSON.stringify({ m: masterHere ? 1 : 0 })); } catch (e) { /* 保存できない環境 */ } }
function wasInside() { try { return JSON.parse(sessionStorage.getItem(INSIDE) || 'null'); } catch (e) { return null; } }
// 店の中に戻る：看板も「おかえり」もとばして、「ほかに、なにか気になる？」から続ける（来た回数は数えない）
function resumeInside(saved) {
  $('door').hidden = true; document.body.classList.add('inside');
  masterHere = !!saved.m; masterVisit = false; anim.coaster = null; tonightPick = null;
  play('hub');
  if (deepPlace && town.place(deepPlace)) { const id = deepPlace; deepPlace = null; setTimeout(() => town.openMap(id), 400); }
}
// 情報ページの「バーでこの場所の話を聞く」から来たとき（例：?place=shirako_shrine）
let deepPlace = new URLSearchParams(location.search).get('place');
// ネオン看板：店名の文字はピンク、最後の数字は青い枠、下に小さく「NIGHT BAR」。一文字ずつ点く
function buildNeon() {
  const name = tr(UI.barName), sp = name.lastIndexOf(' ');
  const hasNum = sp > 0 && /^[0-9]+$/.test(name.slice(sp + 1));
  $('neon').setAttribute('aria-label', name + ' ' + tr(UI.barSub));
  $('neonA').textContent = hasNum ? name.slice(sp + 1) : '';
  $('neonA').hidden = !hasNum;
  $('neonSub').textContent = tr(UI.barSub);
  const letters = [...(hasNum ? name.slice(0, sp) : name)];
  const cand = letters.map((ch, i) => i).filter(i => letters[i] !== ' ');
  const w = cand[Math.floor(Math.random() * cand.length)];
  $('neonB').innerHTML = '';
  letters.forEach((ch, i) => { const el = document.createElement('i'); el.textContent = ch === ' ' ? ' ' : ch; el.style.setProperty('--d', i); if (i === w) el.className = 'weak'; $('neonB').append(el); });
}
// ---- 入口の演出：404 の画面が乱れて、ネオンが点く。2回目からは短く ----
const PHASES_FIRST = [[0, 'p0'], [1100, 'p1'], [1900, 'p2'], [2700, 'p3'], [3800, 'p4'], [4400, 'p5'], [5400, 'p6'], [6200, 'p7']];
const PHASES_RETURN = [[0, 'ret'], [150, 'p2'], [600, 'p3'], [1500, 'p4'], [1800, 'p5'], [2200, 'p6'], [2600, 'p7']];
let entranceTimers = [];
function runEntrance() {
  const d = $('door'), first = store.state().visits === 0;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return skipEntrance();
  entranceTimers = (first ? PHASES_FIRST : PHASES_RETURN).map(([t, c]) => setTimeout(() => d.classList.add(c), t));
}
function skipEntrance() {
  entranceTimers.forEach(clearTimeout);
  $('door').classList.add('instant', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7');
}
// 入口の壁：看板が点ききった配置を一瞬だけ測って、レンガと照り返しを描く
function measureFinal(fn) {
  const d = $('door'), add = ['instant', 'p2', 'p3', 'p4'].filter(k => !d.classList.contains(k));
  d.classList.add(...add);
  const out = fn();
  d.classList.remove(...add.filter(k => k !== 'instant')); void d.offsetWidth;
  if (add.includes('instant')) d.classList.remove('instant');
  return out;
}
function drawWall() {
  const d = $('door'); if (d.hidden) return;
  const R = d.getBoundingClientRect(); if (!R.width) return;
  const dot = Math.max(3, Math.round(R.width / 200)), cols = Math.ceil(R.width / dot), rows = Math.ceil(R.height / dot);
  const box = el => { const r = el.getBoundingClientRect(); return { x: (r.left - R.left) / dot, y: (r.top - R.top) / dot, w: r.width / dot, h: r.height / dot }; };
  const [nb, num, mo, sub, fic] = measureFinal(() => [box($('neonB')), box($('neonA')), box(d.querySelector('.moonTube')), box($('neonSub')), box(d.querySelector('.fic'))]);
  const k = cols / 125, tube = (b, n, color, power, radius) => Array.from({ length: n }, (_, j) => ({ x: b.x + b.w * (j + 0.5) / n, y: b.y + b.h / 2, color, power, radius: radius * k }));
  const S = makeSurface(cols, rows);
  // 一言と「NIGHT BAR」の後ろだけ、壁を少し沈めて読みやすくする
  for (const [bx, pad, depth] of [[fic, 4, 0.5], [sub, 2, 0.6]]) {
    const cx = bx.x + bx.w / 2, cy = bx.y + bx.h / 2, rx = bx.w * 0.62 + pad, ry = bx.h * 0.9 + pad * 0.75;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const q = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2; if (q >= 1) continue;
      const m = 1 - depth * (1 - q), i = (y * cols + x) * 3; S.rgb[i] *= m; S.rgb[i + 1] *= m; S.rgb[i + 2] *= m;
    }
  }
  for (const cv of ['wallBase', 'wallC', 'wallW']) { $(cv).style.width = cols * dot + 'px'; $(cv).style.height = rows * dot + 'px'; }
  drawBase($('wallBase'), S);
  drawLight($('wallC'), S, tube(num, 2, [47, 216, 255], 0.2, 11));
  drawLight($('wallW'), S, [...tube(nb, 5, [255, 58, 168], 0.13, 11), { x: mo.x + mo.w / 2, y: mo.y + mo.h / 2, color: [255, 207, 58], power: 0.16, radius: 8 * k }, ...tube(sub, 3, [255, 180, 58], 0.05, 6)]);
}
let wallTimer;
addEventListener('resize', () => { clearTimeout(wallTimer); wallTimer = setTimeout(drawWall, 150); });
$('btnSkip').onclick = e => { e.stopPropagation(); skipEntrance(); };
$('btnInfo').onclick = () => { $('btnInfo').classList.remove('hint'); $('info').hidden = false; $('infoClose').focus({ preventScroll: true }); };
$('infoClose').onclick = () => { $('info').hidden = true; $('resetAsk').hidden = true; };
$('btnReset').onclick = () => { $('resetAsk').hidden = false; $('resetYes').scrollIntoView({ block: 'center' }); }; // 「消す」が枠の下に隠れないように
$('btnGuide').onclick = () => { $('info').hidden = true; if (document.body.classList.contains('inside')) { setChoices([]); play('guide'); } };
$('resetNo').onclick = () => { $('resetAsk').hidden = true; };
// 「店の中にいる」印も消す（残すと、入口からではなく店の中から始まり、消えていないように見える）
$('resetYes').onclick = () => { store.clear(); try { sessionStorage.removeItem(INSIDE); } catch (e) { /* 保存できない環境 */ } location.reload(); };
// 扉を開ける：中央に細い光 → 画面いっぱいに広がる → 光が引いて店の中
let opening = false;
$('btnEnter').onclick = e => {
  e.stopPropagation(); if (opening || isClosed()) return; opening = true;
  if (store.state().music) setMusic(true);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  $('door').classList.add('opening');
  setTimeout(() => {
    $('door').classList.remove('opening'); opening = false; enter();
    document.body.classList.add('fromLight'); setTimeout(() => document.body.classList.remove('fromLight'), 1200);
  }, reduce ? 0 : 950);
};

// ---- 起動 ----
async function boot() {
  store.load();
  [UI, SCRIPT, { items: ITEMS }, MUSIC, BOARD] = await Promise.all(['data/ui.json', 'data/night01.json', 'data/items.json', 'data/music.json', 'data/board.json'].map(getJSON));
  responder = new ScriptResponder(SCRIPT);
  lang = store.state().lang || ((navigator.language || 'ja').startsWith('ja') ? 'ja' : 'en');
  await Promise.all(IMG.map(k => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(); i.onerror = rej; i.src = 'img/' + k + '.png'; IM[k] = i; })));
  // 会話の枠の絵にもともと描かれている「▶」は、HTMLの「タップで次へ」と重なるので消しておく（枠の地の色で塗る）
  { const c = document.createElement('canvas'); c.width = IM.ov.width; c.height = IM.ov.height; const x = c.getContext('2d'); x.drawImage(IM.ov, 0, 0);
    const d = x.getImageData(382, 209, 27, 16); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = 22; d.data[i + 1] = 18; d.data[i + 2] = 52; d.data[i + 3] = 215; } x.putImageData(d, 382, 209); IM.ov = c; }
  const tmp = document.createElement('canvas'); tmp.width = G.GW; tmp.height = G.GH;
  const tc = tmp.getContext('2d'); tc.drawImage(IM.bg, 0, 0); bgData = tc.getImageData(0, 0, G.GW, G.GH);
  await town.init({ UI, ITEMS, tr: o => tr(o), openCard: it => openCard(it), toast, tell: BOARD.post ? placeName => openBoard({ write: true, place: placeName || '' }) : null });
  $('infoTown').hidden = !town.hasPages();
  applyLang();
  // 記録を消したあと（来た回数が0）は、「店の中にいる」印が残っていても入口から始める
  const saved = store.state().visits > 0 ? wasInside() : null;
  if (saved && !isClosed()) resumeInside(saved); else { drawWall(); runEntrance(); }
  $('btnMusic').setAttribute('aria-pressed', 'false'); $('musicTxt').textContent = 'OFF';
  store.state().music = false; // 自動では鳴らさない
  $('soundTxt').textContent = tr(UI.soundOff);
  addEventListener('resize', layout);
  if (document.fonts) document.fonts.ready.then(layout);
  requestAnimationFrame(loop);
}
boot().catch(e => { document.body.insertAdjacentHTML('afterbegin', '<p style="color:#f88;padding:12px">読み込みに失敗しました：' + e.message + '</p>'); });
