// ▶を押している間の配色候補を並べて比較する。
// 実行: node docs/design/layout-options/_src/press-options.mjs
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { play } from "./common.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";

// [記号, 名前, 説明, 押下時の地, 押下時の三角, 押下時の枠, 追加の影]
const opts = [
  ["P1", "深緑（今）", "地はそのまま、三角だけ深緑。落ち着いているが沈んで見える", "#03912f", "#14532d", "", ""],
  ["P2", "深緑＋明るい地", "地を明るい緑にして深緑の三角を見せる。「光った」感じ", "#4ade80", "#14532d", "", ""],
  ["P3", "白抜き反転", "地が白、三角が緑に反転。一番はっきり押したと分かる", "#ffffff", "#04a33a", "#04a33a", ""],
  ["P4", "ライムに光る", "地を暗くし、三角を明るいライムに。ゲームのボタンらしい", "#037a2c", "#bef264", "", "0 0 0 6px rgba(190,242,100,.35)"],
  ["P5", "淡いミント", "三角を淡いミントに。白から少しだけ変わる控えめな変化", "#03912f", "#bbf7d0", "", ""],
  ["P6", "青（アクセント色）", "三角をアプリの青に、地を淡い青に。緑の「開始」と区別がつく", "#dbe7fe", "#1d4ed8", "#1d4ed8", ""],
];

const big = (bg, tri, bd, glow, pressed) => `<div class="b ${pressed ? "p" : ""}" style="${pressed ? `background:${bg};color:${tri};${bd ? `border:3px solid ${bd};` : ""}${glow ? `box-shadow:${glow},0 1px 0 #037a2c;` : ""}` : ""}">${play(30)}</div>`;
const small = (bg, tri, bd, pressed) => `<div class="s ${pressed ? "p" : ""}" style="${pressed ? `background:${bg};color:${tri};${bd ? `border:2px solid ${bd};` : ""}` : ""}">${play(13)}</div>`;

const html = `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:"Noto Sans JP",sans-serif;background:#e9eef5;width:1500px;height:690px;color:#0f172a;
  background-image:radial-gradient(#cfd8e3 1px,transparent 1px);background-size:24px 24px;padding:40px 48px}
h1{font-size:30px;font-weight:800}.sub{font-size:13px;letter-spacing:.12em;color:#64748b;margin:4px 0 26px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}
.card{background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:20px 22px}
.card h2{font-size:18px;font-weight:800}.card h2 b{color:#1d4ed8;margin-right:8px}
.card p{font-size:13px;color:#475569;line-height:1.6;margin:4px 0 16px;min-height:42px}
.row{display:flex;align-items:center;justify-content:space-around;background:#f7f9fc;border-radius:14px;padding:16px 8px 10px}
.st{display:flex;flex-direction:column;align-items:center;gap:8px}
.st small{font-size:11.5px;color:#64748b;font-weight:700}
.pair{display:flex;align-items:center;gap:14px}
.arr{color:#94a3b8;font-size:18px}
.b{width:64px;height:64px;border-radius:50%;background:#04a33a;color:#fff;display:grid;place-items:center;padding-left:4px;
  box-shadow:inset 0 2px 0 rgba(255,255,255,.25),0 6px 0 #037a2c;margin-bottom:6px}
.b.p{transform:translateY(5px);box-shadow:inset 0 2px 4px rgba(0,0,0,.15),0 1px 0 #037a2c}
.s{width:32px;height:32px;border-radius:50%;background:#04a33a;color:#fff;display:grid;place-items:center;padding-left:2px}
.s.p{transform:scale(.92)}
.rec{display:inline-block;font-size:11px;font-weight:800;color:#fff;background:#04a33a;border-radius:999px;padding:2px 8px;margin-left:8px;vertical-align:3px}
</style></head><body>
<h1>▶を押している間の配色　候補</h1><div class="sub">SERVER ASSISTANT · PRESS COLOR OPTIONS · 2026-12-15</div>
<div class="grid">${opts.map(([k, n, d, bg, tri, bd, glow]) => `<div class="card"><h2><b>${k}</b>${n}${k === "P3" ? '<span class="rec">おすすめ</span>' : ""}</h2><p>${d}</p>
  <div class="row">
    <div class="st"><div class="pair">${big("", "", "", "", false)}<span class="arr">→</span>${big(bg, tri, bd, glow, true)}</div><small>大きな▶</small></div>
    <div class="st"><div class="pair">${small("", "", "", false)}<span class="arr">→</span>${small(bg, tri, bd, true)}</div><small>行の▶</small></div>
  </div></div>`).join("")}</div>
</body></html>`;

const htmlPath = join(here, "press-options.html");
writeFileSync(htmlPath, html);
const png = join(here, "..", "press-options.png");
execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1.5",
  "--window-size=1500,690", `--screenshot=${png}`, pathToFileURL(htmlPath).href], { stdio: "ignore" });
console.log("wrote", png);
