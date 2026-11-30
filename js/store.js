// 訪問者のブラウザの中だけに保存する（サーバー・ログインなし）。
// 保存するのは：聞いた話（コースター）の番号、来た回数、前回の日付、言語、音楽のオン／オフ、地図の「行ってみたい／行った」。会話の文章は保存しない。
const KEY = 'lclnb.v1';
const blank = () => ({ items: [], visits: 0, last: null, lang: null, music: false, marks: {}, seen: [] });
let mem = blank(); // シークレットモードなどで保存できないときは、その夜だけの棚として動く

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) mem = Object.assign(blank(), JSON.parse(raw));
  } catch (e) { /* 保存できない環境 */ }
  return mem;
}
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* 無視 */ }
}
export const state = () => mem;
export function has(id) { return mem.items.includes(id); }
export function addItem(id) { if (!has(id)) { mem.items.push(id); save(); } }
export function visit() { mem.visits += 1; mem.last = new Date().toISOString().slice(0, 10); save(); }
export function set(k, v) { mem[k] = v; save(); }
export function see(id) { if (!mem.seen) mem.seen = []; if (!mem.seen.includes(id)) { mem.seen.push(id); save(); } }
export const seen = id => (mem.seen || []).includes(id);
// このブラウザの記録を消す（「このバーについて」から）
export function clear() { mem = blank(); try { localStorage.removeItem(KEY); } catch (e) { /* 無視 */ } }
