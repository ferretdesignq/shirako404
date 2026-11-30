// 会話の返事を作る係。12/16版は台本（JSON）だけを読む。
// あとでAIを足すときは、同じ形（node(id, ctx) が { lines, choices, ... } を返す）の係を作って差し替える。
// 台本の場面に "type": "ai" と "fallback": "<場面id>" を書いておけば、AIの係がないときは fallback の場面を出す。
export class ScriptResponder {
  constructor(script) { this.script = script; }
  async node(id, ctx) {
    const n = this.script.nodes[id];
    if (!n) throw new Error('台本に場面がありません: ' + id);
    if (n.type === 'ai') return this.node(n.fallback, ctx);
    return n;
  }
}

// 例（まだ使わない）：AIの係。APIキーを画面に置かないため、中継（例：Cloudflare Workers）を通す前提。
// export class AIResponder extends ScriptResponder {
//   async node(id, ctx) {
//     const n = this.script.nodes[id];
//     if (n?.type !== 'ai') return super.node(id, ctx);
//     try { return await fetch(RELAY_URL, {...}).then(r => r.json()); }
//     catch { return super.node(n.fallback, ctx); }
//   }
// }
