// レッスン詳細だけの案（5つ）を1枚のボードに並べてPNGに書き出す。
// 実行: node docs/design/layout-options/_src/detail.mjs
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ic, play, steps, css, phone, ring } from "./common.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, "..");
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";

const qs = [
  "aptを更新しよう", "nginxをインストールしよう", "バージョンを確認しよう",
  "nginxを起動しよう", "自動起動を設定しよう",
  "index.htmlを作ろう", "公開フォルダに置こう",
  "curlで確認しよう", "ステータスコードを読もう",
  "IPアドレスを調べよう", "スマホで開こう",
];
const DONE = 3; // 問1〜3 完了、問4 が次
const stepOf = (n) => steps.findIndex((s) => n >= s.q[0] && n <= s.q[1]);
const back = (t = "Webサーバー構築") =>
  `<div class="dh"><span>${ic("back", 24)}</span><h2>${t}</h2></div>`;

/* ---------- 1. 1問フォーカス ---------- */
const v1 = `${back()}
<div class="body v1">
  <div class="seg">${qs.map((_, i) => `<i class="${i < DONE ? "f" : i === DONE ? "c" : ""}"></i>`).join("")}</div>
  <div class="sm"><span>3 / 11問</span><span>残り約20分</span></div>
  <div class="lab">次の問題</div>
  <div class="big">
    <div class="no">問4 ・ 約3分</div>
    <h3>nginxを起動しよう</h3>
    <p>インストールしただけでは動いていません。サービスとして起動して、動いているか確かめます。</p>
    <div class="term"><span class="d"></span><span class="d"></span><span class="d"></span>
      <pre><b>$</b> sudo systemctl start nginx<i></i></pre></div>
    <div class="btn">はじめる ${play(16)}</div>
  </div>
  <div class="cur"><small>STEP 2 / 5</small><b>起動して自動起動にする</b></div>
  <div class="all">すべての問を見る <em>11</em> ${ic("right", 18)}</div>
</div>`;

/* ---------- 2. プレイリスト型 ---------- */
const v2 = `${back("")}
<div class="body v2">
  <div class="top"><div class="art">${ic("server", 40, 1.6)}</div>
    <div><h3>Webサーバー構築</h3><p>${ic("flag", 13)} 自作ページをスマホで開く</p><p class="m">11問 ・ 約30分 ・ 3問完了</p></div></div>
  <div class="act"><div class="btn">問4から 続ける ${play(16)}</div></div>
  <div class="pl">${qs.map((t, i) => {
    const n = i + 1, s = stepOf(n), first = steps[s].q[0] === n;
    const cls = n <= DONE ? "dn" : n === DONE + 1 ? "nx" : "";
    return `${first ? `<div class="sh">STEP ${s + 1}　${steps[s].t}</div>` : ""}
      <div class="r ${cls}"><span class="n">${n <= DONE ? ic("check", 14, 3.5) : n}</span><b>${t}</b>${n === DONE + 1 ? `<span class="go">${play(12)}</span>` : `<small>3分</small>`}</div>`;
  }).join("")}</div>
</div>`;

/* ---------- 3. ステップカード横スワイプ ---------- */
const sc = (s, i, cls) => `<div class="sc ${cls}"><div class="h"><span class="k">STEP ${i + 1}</span>${s.s === "done" ? `<span class="ok">${ic("check", 12, 3.5)} 完了</span>` : ""}</div>
  <h3>${s.t}</h3>
  ${qs.slice(s.q[0] - 1, s.q[1]).map((t, j) => {
    const n = s.q[0] + j;
    return `<div class="q ${n <= DONE ? "dn" : n === DONE + 1 ? "nx" : ""}"><span class="d">${n <= DONE ? ic("check", 11, 3.5) : ""}</span>問${n}　${t}</div>`;
  }).join("")}
  ${cls === "on" ? `<div class="btn">問4から はじめる ${play(14)}</div>` : ""}</div>`;
const v3 = `${back()}
<div class="body v3">
  <div class="goal">${ic("flag", 15)} ゴール：自作ページをスマホで開く</div>
  <div class="tabs">${steps.map((s, i) => `<span class="${s.s || ""}">${s.s === "done" ? ic("check", 13, 3.5) : i + 1}</span>`).join("<u></u>")}</div>
  <div class="track">${sc(steps[0], 0, "pv")}${sc(steps[1], 1, "on")}${sc(steps[2], 2, "nxx")}</div>
  <div class="dots">${steps.map((_, i) => `<i class="${i === 1 ? "on" : ""}"></i>`).join("")}</div>
  <div class="cmd"><h4>このレッスンで使うコマンド</h4><div><span>apt</span><span>systemctl</span><span>vim</span><span>curl</span><span>ip a</span></div></div>
</div>`;

/* ---------- 4. ターミナルログ型 ---------- */
const log = [
  ["sudo apt update", 1], ["sudo apt install nginx", 2], ["nginx -v", 3],
];
const v4 = `<div class="body v4">
  <div class="tw"><div class="tb">${ic("back", 20)}<span>Webサーバー構築</span><em>3 / 11</em></div>
    <pre>${log.map(([c, n]) => `<span class="c"><b>$</b> ${c}</span><span class="o">✓ 問${n} クリア</span>`).join("")}<span class="c nx"><b>$</b> <i></i></span><span class="o h"># 次：nginxを起動しよう</span></pre></div>
  <div class="sheet">
    <div class="no">次は 問4 ・ 約3分</div><h3>nginxを起動しよう</h3>
    <div class="btn">はじめる ${play(16)}</div>
    <h4>ステップ</h4>
    <div class="sl">${steps.map((s, i) => `<div class="si ${s.s || ""}"><span>${s.s === "done" ? ic("check", 13, 3.5) : i + 1}</span><b>${s.t}</b><small>${s.q[1] - s.q[0] + 1}問</small></div>`).join("")}</div>
  </div>
</div>`;

/* ---------- 5. タイルグリッド型 ---------- */
const v5 = `${back()}
<div class="body v5">
  <div class="hero"><div class="rg">${ring(3 / 11, 74, 8)}<div><b>3</b><small>/11問</small></div></div>
    <div><div class="gl">${ic("flag", 13)} ゴール</div><h3>自作ページを<br>スマホで開く</h3><p>残り約20分</p></div></div>
  <div class="tabs2"><span class="on">問題</span><span>学ぶこと</span><span>コマンド</span></div>
  <div class="grid">${steps.map((s, i) => `<div class="gr ${s.s || ""}"><div class="lt"><small>STEP ${i + 1}</small><b>${s.t}</b></div><div class="ts">${
    Array.from({ length: s.q[1] - s.q[0] + 1 }, (_, j) => {
      const n = s.q[0] + j;
      return `<span class="${n <= DONE ? "dn" : n === DONE + 1 ? "nx" : ""}">${n <= DONE ? ic("check", 15, 3.5) : n}</span>`;
    }).join("")}</div></div>`).join("")}</div>
  <div class="legend"><span><i class="dn"></i>完了</span><span><i class="nx"></i>次</span><span><i></i>未挑戦</span></div>
</div>`;
const v5cta = `<div class="cta"><div class="btn">問4 nginxを起動しよう ${play(16)}</div></div>`;

/* ---------- CSS ---------- */
const dcss = `
body{width:2260px;height:1130px}
.board{gap:26px;padding:36px 44px;align-items:flex-start}
.col{width:410px}
.cap{font-size:15px;letter-spacing:.06em;color:#0f172a;font-weight:800}
.cap b{color:#1d4ed8;margin-right:6px}
.desc{font-size:13.5px;line-height:1.7;color:#334155;padding:0 6px}
.desc em{font-style:normal;font-weight:700;color:#1d4ed8}
.dh{display:flex;align-items:center;padding:4px 16px 12px;gap:8px;background:#fff;border-bottom:1px solid #e2e8f0}
.dh span{color:#1d4ed8}.dh h2{flex:1;text-align:center;font-size:18px;font-weight:800;margin-right:30px}
.head{display:block;margin-bottom:4px}
.head h1{font-size:30px;font-weight:800}.head p{font-size:13px;letter-spacing:.12em;color:#64748b;margin-top:2px}

/* v1 */
.v1{padding:14px 18px}
.v1 .seg{display:flex;gap:4px}.v1 .seg i{flex:1;height:7px;border-radius:3px;background:#e2e8f0}.v1 .seg i.f{background:#1d4ed8}.v1 .seg i.c{background:#93b4fb}
.v1 .sm{display:flex;justify-content:space-between;font-size:12px;color:#64748b;margin-top:6px}
.v1 .lab{margin:18px 2px 8px;font-size:13px;font-weight:800;color:#64748b;letter-spacing:.1em}
.v1 .big{background:#fff;border:1.5px solid #bcd2fb;border-radius:22px;padding:18px;box-shadow:0 14px 30px -18px rgba(29,78,216,.45)}
.v1 .no{font-size:12.5px;color:#1d4ed8;font-weight:700}.v1 h3{font-size:23px;font-weight:800;margin:4px 0 6px}
.v1 p{font-size:13.5px;line-height:1.7;color:#475569}
.term{background:#0f172a;border-radius:12px;padding:10px 12px 12px;margin:14px 0 16px}
.term .d{display:inline-block;width:8px;height:8px;border-radius:50%;background:#334155;margin-right:5px}
.term pre{font-family:Consolas,monospace;color:#e2e8f0;font-size:13.5px;margin-top:8px}.term b{color:#4ade80}
.term i,.v4 i{display:inline-block;width:8px;height:15px;background:#e2e8f0;vertical-align:-3px;margin-left:3px}
.v1 .cur{margin-top:18px;background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:11px 14px;display:flex;gap:10px;align-items:center}
.v1 .cur small{font-size:11.5px;font-weight:800;color:#1d4ed8}.v1 .cur b{font-size:14.5px}
.v1 .all{margin-top:10px;display:flex;align-items:center;justify-content:center;gap:6px;font-size:14px;font-weight:700;color:#1d4ed8}
.v1 .all em{font-style:normal;font-size:11.5px;background:#dbe7fe;border-radius:999px;padding:0 8px}

/* v2 */
.v2 .top{display:flex;gap:14px;align-items:center;padding:12px 18px 0}
.v2 .art{width:88px;height:88px;border-radius:20px;background:linear-gradient(140deg,#1d4ed8,#60a5fa);color:#fff;display:grid;place-items:center;flex:none}
.v2 h3{font-size:21px;font-weight:800}.v2 .top p{font-size:12.5px;color:#475569;display:flex;gap:4px;align-items:center;margin-top:3px}.v2 .top p.m{color:#94a3b8}
.v2 .act{padding:14px 18px 6px}.v2 .act .btn{height:48px;font-size:17px}
.v2 .pl{padding:0 12px}
.v2 .sh{font-size:11.5px;font-weight:800;color:#64748b;letter-spacing:.06em;padding:12px 8px 4px}
.v2 .r{display:flex;align-items:center;gap:12px;padding:8px 8px;border-radius:12px}
.v2 .r .n{width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:800;color:#94a3b8;background:#f1f5f9;flex:none}
.v2 .r b{flex:1;font-size:14.5px;font-weight:600;color:#334155}.v2 .r small{font-size:11.5px;color:#94a3b8}
.v2 .r.dn .n{background:#04a33a;color:#fff}.v2 .r.dn b{color:#94a3b8}
.v2 .r.nx{background:#dbe7fe}.v2 .r.nx .n{background:#1d4ed8;color:#fff}.v2 .r.nx b{font-weight:800;color:#0f172a}
.v2 .go{width:30px;height:30px;border-radius:50%;background:#04a33a;color:#fff;display:grid;place-items:center}

/* v3 */
.v3 .goal{padding:12px 20px 0;font-size:13.5px;font-weight:700;color:#b45309;display:flex;gap:6px;align-items:center}
.v3 .tabs{display:flex;align-items:center;padding:14px 28px 4px}
.v3 .tabs span{width:30px;height:30px;border-radius:50%;background:#e2e8f0;color:#94a3b8;display:grid;place-items:center;font-weight:800;font-size:13px;flex:none}
.v3 .tabs span.done{background:#04a33a;color:#fff}.v3 .tabs span.now{background:#1d4ed8;color:#fff;box-shadow:0 0 0 5px #dbe7fe}
.v3 .tabs u{flex:1;height:3px;background:#e2e8f0}
.track{display:flex;gap:12px;margin:16px 0 0 -262px}
.sc{flex:none;width:290px;background:#fff;border:1px solid #e2e8f0;border-radius:22px;padding:16px}
.sc.on{border:2px solid #1d4ed8;box-shadow:0 16px 30px -18px rgba(29,78,216,.5)}
.sc.pv,.sc.nxx{opacity:.55;transform:scale(.94)}
.sc .h{display:flex;justify-content:space-between;align-items:center}
.sc .k{font-size:12px;font-weight:800;color:#1d4ed8;letter-spacing:.08em}.sc .ok{font-size:11.5px;font-weight:700;color:#04a33a;display:flex;gap:3px;align-items:center}
.sc h3{font-size:20px;font-weight:800;margin:4px 0 12px;line-height:1.35}
.sc .q{display:flex;align-items:center;gap:10px;font-size:14px;padding:10px 0;border-top:1px dashed #e2e8f0;color:#475569}
.sc .q .d{width:20px;height:20px;border-radius:50%;border:2px solid #cbd5e1;display:grid;place-items:center;color:#fff;flex:none}
.sc .q.dn .d{background:#04a33a;border-color:#04a33a}.sc .q.dn{color:#94a3b8}
.sc .q.nx{font-weight:800;color:#0f172a}.sc .q.nx .d{border-color:#1d4ed8;background:#dbe7fe}
.sc .btn{margin-top:14px;height:48px;font-size:16px}
.v3 .dots{display:flex;gap:6px;justify-content:center;margin:14px 0}.v3 .dots i{width:7px;height:7px;border-radius:9px;background:#cbd5e1}.v3 .dots i.on{width:20px;background:#1d4ed8}
.cmd{padding:0 20px}.cmd h4{font-size:12.5px;color:#64748b;margin-bottom:8px}
.cmd div{display:flex;gap:6px;flex-wrap:wrap}.cmd span{font-family:Consolas,monospace;font-size:12.5px;background:#e8edf4;color:#334155;padding:4px 9px;border-radius:7px}

/* v4 */
.v4{display:flex;flex-direction:column;margin-top:-40px}
.tw{background:#0b1220;color:#e2e8f0;padding:52px 18px 22px}
.tw .tb{display:flex;align-items:center;gap:10px;color:#93c5fd;font-weight:700;font-size:16px}
.tw .tb span{color:#fff;flex:1}.tw .tb em{font-style:normal;font-family:Consolas,monospace;font-size:13px;color:#4ade80;background:rgba(74,222,128,.12);padding:2px 8px;border-radius:6px}
.tw pre{font-family:Consolas,monospace;font-size:13.5px;line-height:1.55;margin-top:14px;display:flex;flex-direction:column}
.tw .c b{color:#4ade80}.tw .o{color:#64748b;font-size:12.5px;margin-bottom:6px}.tw .o.h{color:#93c5fd}
.sheet{flex:1;background:#f7f9fc;border-radius:24px 24px 0 0;margin-top:-14px;padding:20px 18px}
.sheet .no{font-size:12.5px;font-weight:700;color:#1d4ed8}.sheet h3{font-size:22px;font-weight:800;margin:2px 0 14px}
.sheet .btn{height:50px}
.sheet h4{font-size:12.5px;color:#64748b;margin:20px 2px 8px;letter-spacing:.1em}
.sl{background:#fff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden}
.si{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid #eef2f7}.si:last-child{border:none}
.si span{width:24px;height:24px;border-radius:7px;background:#f1f5f9;color:#94a3b8;display:grid;place-items:center;font-size:12px;font-weight:800;flex:none}
.si b{flex:1;font-size:14px;font-weight:600;color:#475569}.si small{font-size:11.5px;color:#94a3b8}
.si.done span{background:#04a33a;color:#fff}.si.done b{color:#94a3b8}
.si.now{background:#f5f8ff}.si.now span{background:#1d4ed8;color:#fff}.si.now b{color:#0f172a;font-weight:800}

/* v5 */
.v5 .hero{display:flex;gap:16px;align-items:center;padding:16px 20px;background:#fff;border-bottom:1px solid #e2e8f0}
.v5 .rg{width:74px;height:74px;position:relative;display:grid;place-items:center;text-align:center;line-height:1;flex:none}
.v5 .rg b{font-size:22px;font-weight:800}.v5 .rg small{display:block;font-size:10.5px;color:#64748b;margin-top:2px}
.v5 .gl{font-size:11.5px;font-weight:700;color:#b45309;display:flex;gap:4px;align-items:center}
.v5 h3{font-size:19px;font-weight:800;line-height:1.35;margin:2px 0}.v5 .hero p{font-size:12px;color:#64748b}
.tabs2{display:flex;gap:20px;padding:0 20px;border-bottom:1px solid #e2e8f0;background:#fff}
.tabs2 span{font-size:14px;font-weight:700;color:#94a3b8;padding:10px 0}.tabs2 span.on{color:#1d4ed8;border-bottom:3px solid #1d4ed8}
.grid{padding:12px 16px 0;display:flex;flex-direction:column;gap:8px}
.gr{display:flex;align-items:center;gap:10px;background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:10px 12px}
.gr .lt{flex:1;min-width:0}.gr small{font-size:10.5px;font-weight:800;color:#94a3b8;letter-spacing:.08em}.gr b{display:block;font-size:13.5px;font-weight:700;color:#334155}
.gr.now{border:1.5px solid #1d4ed8}.gr.now small{color:#1d4ed8}
.ts{display:flex;gap:5px}
.ts span{width:34px;height:34px;border-radius:9px;background:#f1f5f9;color:#94a3b8;display:grid;place-items:center;font-size:13px;font-weight:800}
.ts span.dn{background:#04a33a;color:#fff}.ts span.nx{background:#1d4ed8;color:#fff;box-shadow:0 0 0 3px #dbe7fe}
.legend{display:flex;gap:14px;justify-content:center;margin-top:12px;font-size:11.5px;color:#64748b}
.legend i{display:inline-block;width:10px;height:10px;border-radius:3px;background:#e2e8f0;margin-right:4px;vertical-align:-1px}.legend i.dn{background:#04a33a}.legend i.nx{background:#1d4ed8}
.cta{position:absolute;left:0;right:0;bottom:76px;background:linear-gradient(transparent,#f7f9fc 30%);padding:24px 16px 12px}
.screen:has(.v4) .status{color:#fff;position:relative;z-index:2}.screen:has(.v4) .status i{border-color:#fff}.screen:has(.v4) .status i:after{background:#fff}
`;

const opts = [
  ["D1", "1問フォーカス", v1, "", "開いたら<em>次の1問だけ</em>を大きく表示。ターミナルの予告で何をするかが分かる。全体の問一覧は別画面に逃がす。"],
  ["D2", "プレイリスト型", v2, "", "11問を<em>曲リストのように</em>フラットに並べ、ステップは小見出し。一覧案Cの常駐バーと相性が良い。"],
  ["D3", "ステップカード", v3, "", "ステップを<em>横スワイプのカード</em>にし、中に問を並べる。一覧案Dのカルーセルと見た目がそろう。"],
  ["D4", "ターミナルログ型", v4, "", "上半分は<em>これまで打ったコマンドの履歴</em>。進捗がそのまま操作ログとして見え、下のシートで次へ進む。"],
  ["D5", "タイルグリッド型", v5, v5cta, "ステップを行、問を<em>マス目</em>にして11問を一望。タブで「学ぶこと」「コマンド」に切り替え。"],
];

const html = `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><style>${css}${dcss}</style></head><body>
<div class="board" style="flex-direction:column;gap:18px">
  <div class="head"><h1>レッスン詳細　レイアウト案</h1><p>SERVER ASSISTANT ・ LESSON DETAIL DRAFT ・ 2026-12-14</p></div>
  <div style="display:flex;gap:26px">
  ${opts.map(([k, t, inner, extra, d]) => `<div class="col"><div class="cap"><b>${k}</b>${t}</div>${phone(inner, extra)}<p class="desc">${d}</p></div>`).join("")}
  </div>
</div></body></html>`;

const htmlPath = join(here, "detail-options.html");
writeFileSync(htmlPath, html);
const png = join(outDir, "detail-options.png");
execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1.5",
  "--window-size=2260,1130", `--screenshot=${png}`, pathToFileURL(htmlPath).href], { stdio: "ignore" });
console.log("wrote", png);
