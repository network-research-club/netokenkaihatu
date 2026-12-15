// 画面遷移図：一覧（案C）→ 詳細（D4＋▶）→ 演習画面 → 詳細（1問クリア後）
// 実行: node docs/design/layout-options/_src/flow.mjs
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ic, play, css, phone } from "./common.mjs";
import { optC } from "./gen.mjs";
import { detail, scss } from "./selected.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const W = 2040, H = 1300;

const tag = (t, style = "") => `<span class="tag" style="${style}">${t}</span>`;

/* ① 一覧：行（A）と常駐バーの▶（B）を強調 */
const list = optC.list.replace('<div class="row now">', `<div class="row now hl">${tag("A", "right:64px;top:8px")}`);
const listExtra = optC.listExtra
  .replace('<div class="mini">', '<div class="mini">')
  .replace('<div class="go">', `<div class="go hl" style="position:relative">${tag("B", "right:-12px;top:-14px")}`);

/* ② 詳細：大きな▶（C）を強調 */
const det = detail(1, 3).replace('<div class="fab ', `<div class="fab hl ${""}`).replace(
  '<h4>ステップ</h4>', `${tag("C", "right:12px;top:10px")}<h4>ステップ</h4>`);

/* ③ 演習画面（下部ナビなし） */
const ex = `<div class="phone"><div class="screen"><div class="status"><span>9:41</span><i></i></div>
<div class="ex">
  <div class="exh"><span>${ic("back", 22)}</span><div><small>Webサーバー構築 ・ 4 / 11</small><h2>問4　nginxを起動しよう</h2></div><span>${ic("list", 22)}</span></div>
  <div class="exb">
    <div class="ms"><small>ミッション</small><p>nginxを起動して、Webサーバーとして動いている状態にしよう。</p></div>
    <div class="stt"><i></i>いまの状態：nginx は停止中</div>
    <div class="hint">ヒントを見る</div>
  </div>
  <div class="term2">
    <pre><b>user@server:~$</b> nginx -v
nginx version: nginx/1.24.0
<b>user@server:~$</b> systemctl is-active nginx
inactive
<b>user@server:~$</b> <u></u></pre>
    <div class="tk"><span class="d">$</span><span class="t g">sudo</span><span class="t b">systemctl</span><span class="t e"></span><span class="t e"></span></div>
    <div class="chips2"><span class="c1">start</span><span class="c1">enable</span><span class="c1">stop</span><span class="c1">restart</span><span class="c2">nginx</span><span class="c2">apache2</span><span class="c3">--now</span></div>
    <div class="acts"><span>${ic("terminal", 16)} キーボード</span><span>消す</span><span class="run">実行 ${play(13)}</span></div>
  </div>
</div></div></div>`;

/* ④ 詳細：問4クリア後 */
const after = detail(1, 4);

const fcss = `
body{width:${W}px;height:${H}px;padding:40px 48px}
.board{display:block;padding:0;height:auto}
.ttl .kick{font-size:13px;letter-spacing:.2em;color:#1d4ed8;font-weight:700}
.ttl h1{font-size:34px;font-weight:800;margin-top:6px}
.ttl p{font-size:14px;color:#475569;margin-top:4px}
.flow{display:flex;align-items:flex-start;margin-top:26px;position:relative}
.flow .col{width:390px;flex:none}
.cap{font-size:14px}
.ar{width:124px;flex:none;align-self:center;display:flex;flex-direction:column;align-items:center;gap:6px;color:#1d4ed8;text-align:center;margin-top:-40px}
.ar b{font-size:13px;font-weight:800;line-height:1.45}
.ar small{font-size:11.5px;color:#64748b;font-weight:600}
.ar svg{width:96px}
.tag{position:absolute;width:24px;height:24px;border-radius:50%;background:#1d4ed8;color:#fff;font-size:12.5px;font-weight:800;display:grid;place-items:center;z-index:6;box-shadow:0 0 0 3px #fff}
.ar .tg{width:22px;height:22px;border-radius:50%;background:#1d4ed8;color:#fff;font-size:12px;font-weight:800;display:inline-grid;place-items:center;margin-right:4px}
.hl{outline:2.5px dashed #1d4ed8;outline-offset:4px}
.row.now{position:relative}.row.hl{outline-offset:-5px;border-radius:14px}
.xs{position:relative}
.short{position:absolute;left:0;top:100%;width:100%;height:80px}
.short .lb{position:absolute;left:50%;top:44px;transform:translateX(-50%);background:#e9eef5;padding:0 12px;font-size:13.5px;font-weight:800;color:#1d4ed8;white-space:nowrap}
.foot2{display:grid;grid-template-columns:repeat(4,1fr);gap:28px;margin-top:100px;border-top:1px solid #cbd5e1;padding-top:18px}
.foot2 h3{font-size:14.5px;color:#1d4ed8;font-weight:800;margin-bottom:6px}
.foot2 p{font-size:13px;line-height:1.75;color:#334155}

/* 演習画面 */
.ex{flex:1;display:flex;flex-direction:column;background:#f7f9fc;overflow:hidden}
.exh{display:flex;align-items:center;gap:10px;padding:2px 16px 12px;background:#fff;border-bottom:1px solid #e2e8f0}
.exh>span{color:#475569}.exh div{flex:1;text-align:center}.exh small{font-size:11.5px;color:#64748b}.exh h2{font-size:17px;font-weight:800}
.exb{padding:14px 16px 12px}
.ms{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:12px 14px}
.ms small{font-size:12px;font-weight:800;color:#1d4ed8}.ms p{font-size:14px;line-height:1.65;margin-top:4px}
.stt{display:flex;align-items:center;gap:6px;font-size:13px;color:#475569;margin:10px 2px}.stt i{width:9px;height:9px;border-radius:50%;background:#475569}
.hint{display:inline-block;font-size:13px;border:1px solid #cbd5e1;background:#fff;border-radius:10px;padding:6px 12px}
.term2{flex:1;background:#0b1220;display:flex;flex-direction:column;padding:14px 14px 16px}
.term2 pre{font-family:Consolas,monospace;font-size:12.5px;line-height:1.75;color:#cbd5e1;flex:1}
.term2 pre b{color:#4ade80;font-weight:400}
.term2 u{display:inline-block;width:8px;height:15px;background:#e2e8f0;vertical-align:-3px}
.tk{display:flex;gap:6px;align-items:center;background:#111a2e;border-radius:10px;padding:8px 10px;margin-bottom:10px}
.tk .d{color:#64748b;font-family:Consolas,monospace}
.tk .t{font-family:Consolas,monospace;font-size:13px;padding:4px 9px;border-radius:7px;color:#fff;min-width:44px;height:28px}
.tk .g{background:#475569}.tk .b{background:#1d4ed8}.tk .e{border:1.5px dashed #475569}
.chips2{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}
.chips2 span{font-family:Consolas,monospace;font-size:13px;color:#fff;padding:4px 10px;border-radius:7px}
.chips2 .c1{background:#0f766e}.chips2 .c2{background:#c2410c}.chips2 .c3{background:#6d28d9}
.acts{display:flex;gap:8px}
.acts span{flex:1;height:44px;border:1px solid #334155;border-radius:12px;color:#e2e8f0;display:flex;align-items:center;justify-content:center;gap:6px;font-size:13.5px;font-weight:700}
.acts .run{flex:1.4;background:#04a33a;border-color:#04a33a;color:#fff}
`;

const arrow = `<svg viewBox="0 0 96 14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M2 7h88M83 2l6 5-6 5"/></svg>`;
const arr = (lbl, sub = "") => `<div class="ar"><b>${lbl}</b>${arrow}${sub ? `<small>${sub}</small>` : ""}</div>`;
const col = (cap, p) => `<div class="col"><div class="cap">${cap}</div>${p}</div>`;

// 近道（B）：①の中心 → ③の中心
const c1 = 195, c3 = 390 + 124 + 390 + 124 + 195;
const shortSvg = `<div class="short"><svg width="${c3 + 20}" height="80" fill="none" stroke="#1d4ed8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="7 7">
  <path d="M${c1} 6 V54 H${c3} V12"/><path d="M${c3 - 6} 18 L${c3} 10 L${c3 + 6} 18" stroke-dasharray="none"/></svg>
  <span class="lb" style="left:${(c1 + c3) / 2}px"><span class="tg" style="display:inline-grid;width:22px;height:22px;border-radius:50%;background:#1d4ed8;color:#fff;font-size:12px;place-items:center;margin-right:6px">B</span>常駐バーの▶ ＝ 詳細を飛ばして、次の問をすぐ開始</span></div>`;

const html = `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><style>${css}${optC.css}${scss}${fcss}</style></head><body>
<div class="ttl"><div class="kick">SCREEN FLOW / DRAFT V5</div><h1>レッスン一覧 → レッスン詳細 → 演習画面</h1>
  <p>一覧は案C、詳細はターミナルログ＋▶。▶は押している間、地が暗い緑・三角がライムに光る。</p></div>
<div class="flow">
  ${col("① <b>LESSONS</b> / レッスン一覧", phone(list, listExtra))}
  ${arr('<span class="tg">A</span>行をタップ')}
  ${col("② <b>LESSON</b> / レッスン詳細", phone(det))}
  ${arr('<span class="tg">C</span>▶を押す', "問4が始まる")}
  ${col("③ <b>EXERCISE</b> / 演習画面", ex)}
  ${arr("正解して<br>詳細へ戻る", "履歴に1行増える")}
  ${col("④ <b>LESSON</b> / 詳細（問4クリア後）", phone(after))}
  ${shortSvg}
</div>
<div class="foot2">
  <div><h3>① レッスン一覧</h3><p>行をタップ（A）で詳細へ。下の常駐バーの▶（B）は詳細を飛ばして、次の問（問4）の演習画面を直接開く。</p></div>
  <div><h3>② レッスン詳細</h3><p>上はクリアした問のコマンド履歴。大きな▶（C）で次の問を開始。行の小さな▶からは、その問を直接始められる。</p></div>
  <div><h3>③ 演習画面</h3><p>前回の案（v4）を引き継ぐ。下部ナビは出さない。左上の ← で詳細に戻る（途中で抜けても進捗は問単位で保存）。</p></div>
  <div><h3>④ 詳細（クリア後）</h3><p>今クリアした問のコマンドがライムで強調されて履歴に追加される。▶と「次は」は問5に進む。</p></div>
</div>
</body></html>`;

const htmlPath = join(here, "flow.html");
writeFileSync(htmlPath, html);
const png = join(here, "..", "screen-flow-v5.png");
execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1.4",
  `--window-size=${W},${H}`, `--screenshot=${png}`, pathToFileURL(htmlPath).href], { stdio: "ignore" });
console.log("wrote", png);
