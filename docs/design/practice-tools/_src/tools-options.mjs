// 演習画面のツール欄（ブラウザ・状態）の作り方を2案、状態ごとに並べて比較する。
// 実行: node docs/design/practice-tools/_src/tools-options.mjs
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";

const svg = (d, size = 22, sw = 1.8) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const icon = {
  right: svg('<path d="M9 5l7 7-7 7"/>', 22, 2.25),
  left: svg('<path d="M15 5l-7 7 7 7"/>', 22, 2.25),
  menu: svg('<path d="M4 6h16M4 12h16M4 18h16"/>', 22, 2),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>'),
  pulse: svg('<path d="M3 12h4l3-7 4 14 3-7h4"/>'),
  reload: svg('<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>', 16, 2),
};

const mission = `
  <div class="pad">
    <div class="card"><b class="lbl">ミッション</b><p>nginxを起動して、サーバーを再起動しても自動で立ち上がるようにしよう。</p></div>
    <p class="state"><i></i>いまの状態：nginx は停止中</p>
    <span class="hint">ヒントを見る</span>
  </div>`;
const browser = `
  <div class="browser">
    <div class="url"><span>http://localhost/</span><em>${icon.reload}</em></div>
    <div class="page"><b>このサイトにアクセスできません</b><small>Webサーバーが動いていないようです。</small></div>
  </div>`;
const empty = `<div class="empty">ツールを選んでください</div>`;

/** rail: null = アイコン列なし / 'none' | 'browser' = 選んでいるタブ */
function phone({ open, rail, body, tap }) {
  const railHtml =
    rail === null
      ? ""
      : `<nav class="rail">
          <span class="ti ${rail === "browser" ? "on" : ""} ${tap === "browser" ? "tap" : ""}">${icon.globe}</span>
          <span class="ti">${icon.pulse}</span>
        </nav>`;
  return `<div class="phone">
    <header>
      <span class="hb ${tap === "chev" ? "tap" : ""}">${open ? icon.left : icon.right}</span>
      <div class="tt"><small>Webサーバー構築・4 / 11</small><b>問4　nginxを起動しよう</b></div>
      <span class="hb">${icon.menu}</span>
    </header>
    <div class="top">${railHtml}<div class="main">${body}</div></div>
    <div class="term">
      <p><g>user@server:~$</g> systemctl is-active nginx</p>
      <p class="mu">inactive</p>
      <p><g>user@server:~$</g></p>
    </div>
    <div class="slot">$ <span class="tk">sudo</span><span class="tk">systemctl</span><span class="dash"></span></div>
    <div class="btns"><span>キーボード</span><span>消す</span><span class="run">実行 ▶</span></div>
  </div>`;
}

const rows = [
  {
    id: "A",
    name: "アイコン列を常に横に出す",
    rec: true,
    desc: "アイコン列はミッションの左に出したまま。＜で隠し、＞で出す。タブを選ぶとその道具、選択を外すとミッションに戻る。",
    cells: [
      ["開いている・選択なし（最初）", "ミッションの横にアイコン列", phone({ open: true, rail: "none", body: mission, tap: "browser" })],
      ["開いている・ブラウザを選択", "もう一度押すと選択が外れてミッションへ", phone({ open: true, rail: "browser", body: browser, tap: "browser" })],
      ["閉じている", "＞で開くと、アイコン列が戻る", phone({ open: false, rail: null, body: mission, tap: "chev" })],
    ],
  },
  {
    id: "B",
    name: "今の切り替え方式のまま",
    rec: false,
    desc: "＞でミッション欄がツール欄に切り替わる。最初から開いた状態。選択を外すとツール欄の中は空になる。",
    cells: [
      ["開いている・選択なし（最初）", "ミッションは見えない", phone({ open: true, rail: "none", body: empty, tap: "browser" })],
      ["開いている・ブラウザを選択", "もう一度押すと選択が外れて空に", phone({ open: true, rail: "browser", body: browser, tap: "browser" })],
      ["閉じている", "ミッションが見える。＞でツール欄へ", phone({ open: false, rail: null, body: mission, tap: "chev" })],
    ],
  },
];

const html = `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:"Noto Sans JP",sans-serif;background:#e9eef5;width:1500px;color:#0f172a;
  background-image:radial-gradient(#cfd8e3 1px,transparent 1px);background-size:24px 24px;padding:40px 48px}
h1{font-size:30px;font-weight:800}.sub{font-size:13px;letter-spacing:.12em;color:#64748b;margin:4px 0 26px}
.row{background:#fff;border:1px solid #e2e8f0;border-radius:22px;padding:24px 28px;margin-bottom:24px;display:grid;grid-template-columns:270px 1fr;gap:24px}
.row h2{font-size:22px;font-weight:800}.row h2 b{display:inline-grid;place-items:center;width:34px;height:34px;border-radius:10px;background:#1d4ed8;color:#fff;margin-right:10px;font-size:18px}
.rec{display:inline-block;margin-top:10px;font-size:12px;font-weight:800;color:#15803d;background:#dcfce7;border-radius:999px;padding:3px 10px}
.row .d{font-size:14px;line-height:1.75;color:#475569;margin-top:12px}
.cells{display:flex;gap:26px}
.cell{display:flex;flex-direction:column;align-items:center;gap:8px}
.cell h3{font-size:14px;font-weight:800}.cell .n{font-size:12px;color:#64748b;margin-top:-4px}
.phone{width:300px;height:560px;border-radius:30px;border:8px solid #0f172a;background:#0f172a;overflow:hidden;display:flex;flex-direction:column}
header{display:grid;grid-template-columns:40px 1fr 40px;align-items:center;background:#fff;border-bottom:1px solid #e2e8f0;padding:10px 6px 8px}
.hb{display:grid;place-items:center;width:36px;height:36px;border-radius:10px;color:#0f172a;position:relative}
.tt{text-align:center}.tt small{display:block;font-size:9.5px;color:#64748b}.tt b{font-size:13px}
.top{height:220px;display:flex;background:#f8fafc;flex-shrink:0}
.rail{width:50px;flex-shrink:0;background:#f1f5f9;border-right:1px solid #e2e8f0;display:flex;flex-direction:column;align-items:center;gap:6px;padding-top:10px}
.ti{display:grid;place-items:center;width:38px;height:38px;border-radius:11px;color:#64748b;position:relative}
.ti.on{background:#dbeafe;color:#1d4ed8}
.tap::after{content:"";position:absolute;inset:-5px;border-radius:14px;border:2px dashed #f59e0b}
.main{flex:1;min-width:0;overflow:hidden}
.pad{padding:12px;display:flex;flex-direction:column;gap:9px}
.card{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:11px}
.lbl{font-size:10.5px;color:#1d4ed8}.card p{font-size:12px;line-height:1.75;margin-top:4px}
.state{font-size:11px;color:#475569;display:flex;align-items:center;gap:6px}.state i{width:8px;height:8px;border-radius:50%;background:#94a3b8}
.hint{align-self:flex-start;font-size:11px;border:1px solid #cbd5e1;background:#fff;border-radius:10px;padding:5px 11px}
.browser{background:#fff;height:100%;display:flex;flex-direction:column}
.url{display:flex;gap:6px;padding:7px;border-bottom:1px solid #e2e8f0}.url span{flex:1;background:#f1f5f9;border-radius:8px;padding:6px 8px;font:10.5px ui-monospace,monospace}
.url em{display:grid;place-items:center;width:28px;border:1px solid #cbd5e1;border-radius:8px}
.page{flex:1;display:grid;place-content:center;text-align:center;gap:4px;padding:10px}.page b{font-size:12.5px}.page small{font-size:10px;color:#64748b}
.empty{height:100%;display:grid;place-items:center;font-size:12px;color:#94a3b8;background:#fff}
.term{flex:1;padding:10px 14px;font:11.5px/1.9 ui-monospace,monospace;color:#e2e8f0}.term g{color:#4ade80}.mu{color:#94a3b8}
.slot{display:flex;gap:6px;align-items:center;background:#111b33;border-top:1px solid #1e293b;padding:9px 12px;font:12px ui-monospace,monospace;color:#94a3b8}
.tk{background:#1d4ed8;color:#fff;border-radius:6px;padding:4px 8px}.dash{width:38px;height:24px;border:1px dashed #475569;border-radius:6px}
.btns{display:flex;gap:6px;padding:10px 12px 14px}.btns span{flex:1;text-align:center;border:1px solid #334155;border-radius:10px;padding:8px 0;font-size:11px;color:#e2e8f0}
.btns .run{background:#16a34a;border-color:#16a34a;font-weight:700}
.common{background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:16px 22px;font-size:14px;line-height:1.9;color:#334155}
.common b{color:#0f172a}.legend{display:inline-block;width:18px;height:12px;border:2px dashed #f59e0b;border-radius:4px;vertical-align:-1px;margin-right:4px}
</style></head><body>
<h1>演習画面のツール欄　2案</h1>
<p class="sub">TOOLS RAIL OPTIONS ／ ＞＜ の開閉と、タブの選択解除</p>
${rows
  .map(
    (r) => `<section class="row">
  <div><h2><b>${r.id}</b>${r.name}</h2>${r.rec ? '<span class="rec">おすすめ</span>' : ""}<p class="d">${r.desc}</p></div>
  <div class="cells">${r.cells
    .map(([t, n, p]) => `<div class="cell"><h3>${t}</h3><p class="n">${n}</p>${p}</div>`)
    .join("")}</div>
</section>`,
  )
  .join("")}
<div class="common"><b>両案で共通：</b>＜ / ＞ の開閉は保存し、次の問や再読み込みのあとも前の状態のまま。選んでいるタブは保存せず、問を開くたびに「選択なし」から始まる。選んでいるタブをもう一度押すと選択が外れる。
<br><span class="legend"></span>は次に押す場所</div>
</body></html>`;

const htmlPath = join(here, "tools-options.html");
writeFileSync(htmlPath, html);
const out = join(here, "..", "tools-options.png");
execFileSync(CHROME, [
  "--headless=new",
  "--disable-gpu",
  "--hide-scrollbars",
  "--force-device-scale-factor=1",
  `--screenshot=${out}`,
  "--window-size=1500,1620",
  pathToFileURL(htmlPath).href,
]);
console.log(out);
