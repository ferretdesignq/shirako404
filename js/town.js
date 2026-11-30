// 白子町の地図（店の額から開く）と、町の本棚の「場所の一覧」。
// 絵（img/map.png）と場所のデータ（data/places.json）は分けてある。場所は緯度・経度で持ち、
// data/mapgeo.json の範囲で絵の上の位置に直す。場所を足すときは places.json に1件足すだけ。
import * as store from './store.js';

const $ = id => document.getElementById(id);
const getJSON = p => fetch(p).then(r => { if (!r.ok) throw new Error(p); return r.json(); });
let UI, ITEMS, tr, openCard, toast, tell, lang = 'ja';
let PAGES = { places: [], stories: [] };
let PLACES = [], META = {}, GEO = null, mapImg = null, zoom = 0, opened = false;
const NEW_DAYS = 30;

export async function init(o) {
  ({ UI, ITEMS, tr, openCard, toast, tell } = o);
  const [p, g] = await Promise.all([getJSON('data/places.json'), getJSON('data/mapgeo.json')]);
  PLACES = p.places; META = p; GEO = g;
  PAGES = await getJSON('data/site_pages.json').catch(() => PAGES); // 情報ページ（tools/build_site.js が作る）
  $('mapClose').onclick = closeMap;
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('map').hidden) closeMap(); });
  $('mapView').addEventListener('click', e => { if (e.target.closest('.pin')) return; $('mapSheet').hidden = true; markPins(); });
}
export function setLang(l) {
  lang = l;
  $('mapTitle').textContent = tr(UI.mapTitle); $('mapClose').textContent = tr(UI.close);
  $('mapAttr').textContent = !GEO ? '' : lang === 'en' ? GEO.attribution.replace(/^地図の元データ\s*/, 'Map data ') : GEO.attribution;
}
export const place = id => PLACES.find(p => p.id === id);
export const about = () => META.about;
export const hasPages = () => PAGES.places.length > 0;

// 緯度・経度 → 地図の絵の上の位置（ドット）
function toPx(p) {
  const b = GEO.bbox; // [西, 南, 東, 北]
  const x = (p.lon - b[0]) / (b[2] - b[0]) * GEO.w;
  const y = (b[3] - p.lat) / (b[3] - b[1]) * GEO.h;
  return { x, y };
}
const isNew = p => p.added && (!META.launch || p.added > META.launch) && (Date.now() - new Date(p.added).getTime()) / 864e5 < NEW_DAYS;

// ---- 地図を開く ----
function fitZoom() {
  // 画面いっぱいに地図が広がる、いちばん小さい整数倍（ドットがにじまないように）
  const v = $('mapView'), z = Math.max(2, Math.ceil(v.clientWidth / GEO.w), Math.ceil(v.clientHeight / GEO.h));
  return Math.min(z, 6);
}
function setZoom(z) {
  zoom = z;
  const cv = $('mapCv');
  cv.style.width = GEO.w * z + 'px'; cv.style.height = GEO.h * z + 'px';
  $('mapInner').style.width = GEO.w * z + 'px'; $('mapInner').style.height = GEO.h * z + 'px';
  placePins();
}
async function ensureImage() {
  if (mapImg) return;
  mapImg = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = 'img/map.png'; });
  const cv = $('mapCv'); cv.width = GEO.w; cv.height = GEO.h;
  const x = cv.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(mapImg, 0, 0);
}
export async function openMap(focusId, opt = {}) {
  $('map').hidden = false; document.body.classList.add('mapOpen');
  await ensureImage();
  if (!opened) { setZoom(fitZoom()); opened = true; toast(tr(UI.mapHint), 3000); }
  else placePins();
  const v = $('mapView'), f = focusId && place(focusId);
  if (f && opt.pinOnly) {
    $('mapSheet').hidden = true; markPins(f.id);
    const { x, y } = toPx(f); v.scrollTo({ left: x * zoom - v.clientWidth / 2, top: y * zoom - v.clientHeight / 2, behavior: 'auto' });
  } else if (f) showPlace(f);
  else {
    $('mapSheet').hidden = true;
    v.scrollLeft = GEO.focus[0] * zoom - v.clientWidth / 2; v.scrollTop = GEO.focus[1] * zoom - v.clientHeight / 2;
  }
  $('mapClose').focus({ preventScroll: true });
}
function closeMap() { $('map').hidden = true; document.body.classList.remove('mapOpen'); }

// ---- 印 ----
function placePins() {
  const box = $('mapPins'); box.innerHTML = '';
  // 範囲で示す場所（宿が点在する温泉など）：うすい楕円と、真ん中に名前
  const mPerPx = (GEO.bbox[2] - GEO.bbox[0]) * Math.cos((GEO.bbox[1] + GEO.bbox[3]) / 2 * Math.PI / 180) * 111320 / GEO.w;
  PLACES.filter(p => p.zone && p.zone.show).forEach(p => {
    const { x, y } = toPx(p), z = document.createElement('div');
    z.className = 'zone t-' + (p.icon || 'dot');
    Object.assign(z.style, { left: x * zoom + 'px', top: y * zoom + 'px', width: 2 * p.zone.rx / mPerPx * zoom + 'px', height: 2 * p.zone.ry / mPerPx * zoom + 'px', transform: `translate(-50%,-50%) rotate(${p.zone.rot || 0}deg)` });
    z.dataset.id = p.id;
    z.onclick = e => { e.stopPropagation(); showPlace(p); };
    box.append(z);
  });
  PLACES.forEach(p => {
    const { x, y } = toPx(p), b = document.createElement('button');
    b.className = 'pin t-' + (p.icon || 'dot') + (isNew(p) ? ' new' : '') + (p.zone ? ' zoneLabel' : '');
    b.style.left = x * zoom + 'px'; b.style.top = y * zoom + 'px';
    b.dataset.id = p.id;
    b.setAttribute('aria-label', tr(p.name));
    const lab = document.createElement('span'); lab.textContent = tr(p.name); b.append(lab);
    b.onclick = e => { e.stopPropagation(); showPlace(p); };
    box.append(b);
  });
  markPins();
}
function markPins(cur) {
  const marks = store.state().marks || {};
  document.querySelectorAll('#mapPins .zone').forEach(z => z.classList.toggle('cur', z.dataset.id === cur));
  document.querySelectorAll('#mapPins .pin').forEach(b => {
    b.classList.toggle('cur', b.dataset.id === cur);
    b.classList.toggle('want', marks[b.dataset.id] === 'want');
    b.classList.toggle('been', marks[b.dataset.id] === 'been');
  });
}

// ---- 場所の中身（地図の下に出す） ----
// 並び順：史実 → 伝承 → 伝言板より → 作品 → このバーの創作（創作の注意書きは最後）
const ORDER = { fact: 0, legend: 1, voice: 2, lcl: 3, creation: 9 };
export const sortKinds = list => list.slice().sort((a, b) => (ORDER[a.kind] ?? 5) - (ORDER[b.kind] ?? 5));
function entryEl(s) {
  const d = document.createElement('div'); d.className = 'sec ' + s.kind;
  const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = tr(UI['kind_' + s.kind]);
  d.append(tag);
  if (s.status === 'pending') { const p = document.createElement('span'); p.className = 'pending'; p.textContent = tr(UI.pending); d.append(p); }
  d.append(document.createElement('br'), document.createTextNode(tr(s.text)));
  if (s.source) {
    const src = document.createElement('span'); src.className = 'src'; src.append(tr(UI.source) + (lang === 'en' ? ': ' : '：')); const stl = (lang === 'en' && s.source.title_en) || s.source.title;
    if (s.source.url) { const a = document.createElement('a'); a.href = s.source.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = stl; src.append(a); }
    else src.append(stl);
    d.append(src);
  }
  return d;
}
const ext = (label, url) => { const a = document.createElement('a'); a.className = 'btnLink'; a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = label; return a; };
function showPlace(p) {
  const s = $('sheetIn'); s.innerHTML = '';
  const h = document.createElement('h3'); h.textContent = tr(p.name);
  if (isNew(p)) { const n = document.createElement('em'); n.className = 'newTag'; n.textContent = tr(UI.isNew); h.append(n); }
  const area = document.createElement('p'); area.className = 'area'; area.textContent = tr(p.area);
  s.append(h, area);
  if (p.master) { const m = document.createElement('p'); m.className = 'masterSays'; m.textContent = tr(UI.masterSays) + '「' + tr(p.master) + '」'; s.append(m); }
  sortKinds(p.entries || []).forEach(e => s.append(entryEl(e)));
  // 自分だけの印（このブラウザの中だけ）
  const marks = store.state().marks || {}, row = document.createElement('div'); row.className = 'markRow';
  [['want', '行ってみたい', 'Want to go'], ['been', '行った', 'Been there']].forEach(([k, ja, en]) => {
    const b = document.createElement('button'); b.textContent = (marks[p.id] === k ? '★ ' : '☆ ') + (lang === 'en' ? en : ja);
    b.setAttribute('aria-pressed', marks[p.id] === k);
    b.onclick = () => { const m = Object.assign({}, store.state().marks); m[p.id] = m[p.id] === k ? undefined : k; store.set('marks', m); showPlace(p); };
    row.append(b);
  });
  s.append(row);
  const links = document.createElement('div'); links.className = 'links';
  if (!p.zone) links.append(ext(tr(UI.mapOpenApp), `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`));
  if (p.official) links.append(ext(tr(UI.mapOfficial), p.official));
  if (PAGES.places.includes(p.id)) { const a = document.createElement('a'); a.className = 'btnLink'; a.href = 'town/places/' + p.id + '/'; a.textContent = tr(UI.placePage); links.append(a); }
  const it = p.coaster && ITEMS.find(i => i.id === p.coaster);
  if (it && store.has(it.id)) { const b = document.createElement('button'); b.className = 'btnLink'; b.textContent = tr(it.name); b.onclick = () => { closeMap(); openCard(it); }; links.append(b); }
  // 「教える」：店の伝言板の入力欄を、この場所の名前を入れた状態で開く（入力欄がなければ外のフォーム）
  if (tell) { const b = document.createElement('button'); b.className = 'btnLink'; b.textContent = tr(UI.tell); b.onclick = () => { closeMap(); tell(tr(p.name)); }; links.append(b); }
  else if (META.form) links.append(ext(tr(UI.tell), META.form + (META.formPlaceField ? `&${META.formPlaceField}=${encodeURIComponent(tr(p.name))}` : '')));
  s.append(links);
  if (META.form || tell) { const n = document.createElement('p'); n.className = 'sub'; n.textContent = tr(UI.tellNote); s.append(n); }
  $('mapSheet').hidden = false; $('mapSheet').scrollTop = 0;
  markPins(p.id);
  // スマホでは下に中身が出るので、印が上のほうに見えるように地図をずらす
  const v = $('mapView'), { x, y } = toPx(p), narrow = innerWidth < 760;
  v.scrollTo({ left: x * zoom - v.clientWidth * (narrow ? 0.5 : 0.35), top: y * zoom - v.clientHeight * (narrow ? 0.22 : 0.5), behavior: opened ? 'smooth' : 'auto' });
}

// ---- 町の本棚の「場所の一覧」 ----
export function fillList(el) {
  el.innerHTML = '';
  const h = document.createElement('h3'); h.textContent = tr(UI.placesTitle); el.append(h);
  const groups = {};
  PLACES.forEach(p => { const g = tr(p.tag); (groups[g] = groups[g] || []).push(p); });
  Object.entries(groups).forEach(([g, list]) => {
    const sec = document.createElement('div'); sec.className = 'plGroup';
    const t = document.createElement('p'); t.className = 'plTag'; t.textContent = g; sec.append(t);
    list.forEach(p => {
      const b = document.createElement('button'); b.className = 'plItem';
      b.textContent = tr(p.name) + (isNew(p) ? '  ・' + tr(UI.isNew) : '');
      b.onclick = () => { document.getElementById('shelf').hidden = true; openMap(p.id); };
      sec.append(b);
    });
    el.append(sec);
  });
  if (tell) { const b = document.createElement('button'); b.className = 'btnLink tellAllBtn'; b.textContent = tr(UI.tellAll); b.onclick = () => { document.getElementById('shelf').hidden = true; tell(''); }; el.append(b); }
  else if (META.form) el.append(ext(tr(UI.tellAll), META.form));
}
