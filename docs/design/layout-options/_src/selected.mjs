// 確定方向：一覧＝案C、詳細＝D4（ターミナルログ）＋D2の丸い再生ボタンで開始。
// 実行: node docs/design/layout-options/_src/selected.mjs
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ic, play, steps, css, phone } from "./common.mjs";
import { optC } from "./gen.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, "..");
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";

export const qs = [
  "aptを更新しよう", "nginxをインストールしよう", "バージョンを確認しよう",
  "nginxを起動しよう", "自動起動を設定しよう",
  "index.htmlを作ろう", "公開フォルダに置こう",
  "curlで確認しよう", "ステータスコードを読もう",
  "IPアドレスを調べよう", "スマホで開こう",
];
// 問ごとに履歴へ出すコマンド（1問1行）
export const cmds = [
  "sudo apt update", "sudo apt install nginx", "nginx -v",
  "sudo systemctl start nginx", "sudo systemctl enable nginx",
  "vim index.html", "sudo cp index.html /var/www/html/",
  "curl localhost", "curl -I localhost", "ip a", "",
];
let DONE = 3;

const qRow = (n) => {
  const cls = n <= DONE ? "dn" : n === DONE + 1 ? "nx" : "";
  return `<div class="xq ${cls}"><span class="n">${n <= DONE ? ic("check", 12, 3.5) : n}</span><b>${qs[n - 1]}</b>
    ${n <= DONE ? `<small>復習</small>` : `<span class="pb">${play(n === DONE + 1 ? 12 : 11)}</span>`}</div>`;
};

export const detail = (open, done = 3, pressed = false) => { DONE = done; const nx = done + 1; return `<div class="body xd">
  <div class="tw">
    <div class="tb">${ic("back", 20)}<span>Webサーバー構築</span><em>${done} / 11</em></div>
    <div class="gl">${ic("flag", 13)} ゴール：自作ページをスマホで開く</div>
    <pre>${cmds.slice(0, done).map((c, i) => `<span class="c ${i === done - 1 && done > 3 ? "new" : ""}"><b>$</b> ${c}<i>問${i + 1} ✓</i></span>`).join("")}<span class="c"><b>$</b> <u></u></span><span class="h"># 次：${qs[nx - 1]}</span></pre>
  </div>
  <div class="xs">
    <div class="nxt"><div><small>次は 問${nx} ・ 約3分</small><h3>${qs[nx - 1]}</h3></div><div class="fab ${pressed ? "pressed" : ""}">${play(26)}</div></div>
    <h4>ステップ</h4>
    <div class="sl">${steps.map((s, i) => {
      const isOpen = i === open;
      const cls = s.s === "done" ? "done" : s.s === "now" ? "now" : "";
      const cnt = s.s === "done" ? `<small class="ok">${ic("check", 11, 3.5)} 完了</small>` : `<small>${s.q[1] - s.q[0] + 1}問</small>`;
      return `<div class="si ${cls} ${isOpen ? "open" : ""}"><div class="h"><span class="k">${s.s === "done" ? ic("check", 13, 3.5) : i + 1}</span><b>${s.t}</b>${cnt}<span class="cv">${ic(isOpen ? "chev" : "right", 16)}</span></div>
        ${isOpen ? `<div class="qs">${Array.from({ length: s.q[1] - s.q[0] + 1 }, (_, j) => qRow(s.q[0] + j)).join("")}</div>` : ""}</div>`;
    }).join("")}</div>
  </div>
</div>`; };

export const scss = `
body{width:1900px;height:1200px}
.xd{display:flex;flex-direction:column;margin-top:-40px;overflow:hidden}
.screen:has(.xd) .status{color:#fff;position:relative;z-index:2}.screen:has(.xd) .status i{border-color:#fff}.screen:has(.xd) .status i:after{background:#fff}
.tw{background:#0b1220;color:#e2e8f0;padding:50px 18px 36px}
.tw .tb{display:flex;align-items:center;gap:10px;color:#93c5fd;font-weight:700;font-size:16px}
.tw .tb span{color:#fff;flex:1}.tw .tb em{font-style:normal;font-family:Consolas,monospace;font-size:13px;color:#4ade80;background:rgba(74,222,128,.12);padding:2px 8px;border-radius:6px}
.tw .gl{font-size:12.5px;color:#fbbf24;display:flex;gap:5px;align-items:center;margin:6px 0 0 30px}
.tw pre{font-family:Consolas,monospace;font-size:13.5px;line-height:1.9;margin-top:12px;display:flex;flex-direction:column}
.tw .c{display:flex}.tw .c b{color:#4ade80;margin-right:8px}.tw .c i{font-style:normal;margin-left:auto;color:#475569;font-size:12px}
.tw u{display:inline-block;width:8px;height:16px;background:#e2e8f0;vertical-align:-3px}
.tw .h{color:#93c5fd;font-size:12.5px}
.tw .c.new{background:rgba(190,242,100,.12);margin:0 -8px;padding:0 8px;border-radius:6px}.tw .c.new i{color:#bef264}
.xs{flex:1;background:#f7f9fc;border-radius:24px 24px 0 0;margin-top:-22px;padding:20px 16px 18px 18px;position:relative}
.fab{width:60px;height:60px;border-radius:50%;background:#04a33a;color:#fff;display:grid;place-items:center;flex:none;
  box-shadow:inset 0 2px 0 rgba(255,255,255,.25),0 6px 0 #037a2c,0 10px 16px -6px rgba(4,120,44,.5);padding-left:4px;margin-bottom:6px}
.fab.pressed{background:#037a2c;transform:translateY(5px);box-shadow:0 0 0 6px rgba(190,242,100,.35),0 1px 0 #037a2c}
/* 押している間：地は暗い緑、三角はライム、縁もライムに光る */
.pressed svg{color:#bef264}
.press{display:grid;grid-template-columns:120px 1fr 24px 1fr;align-items:center;row-gap:12px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:14px 20px;margin-bottom:10px}
.press .hd{font-size:11.5px;font-weight:700;color:#94a3b8;letter-spacing:.08em}
.press .nm{font-size:13px;font-weight:700;color:#334155}
.press .cell{display:flex;align-items:center;justify-content:center;min-height:44px}
.press .arr{font-size:18px;color:#94a3b8;text-align:center}
.press .dk{background:#0f172a;border-radius:12px;padding:6px 14px}
.mgo{width:44px;height:44px;border-radius:50%;background:#04a33a;color:#fff;display:grid;place-items:center;padding-left:3px}
.mgo.pressed{background:#037a2c;transform:scale(.94);box-shadow:0 0 0 1.5px #bef264,0 0 8px 1px rgba(190,242,100,.4)}
.rgo{width:30px;height:30px;border-radius:50%;background:#04a33a;color:#fff;display:grid;place-items:center;padding-left:2px}
.rgo.pressed{background:#037a2c;transform:scale(.92);box-shadow:0 0 0 1px #bef264,0 0 6px 1px rgba(190,242,100,.45)}
.ogo{width:30px;height:30px;border-radius:50%;border:1.5px solid #bbf7d0;color:#04a33a;display:grid;place-items:center;padding-left:2px;background:#fff}
.ogo.pressed{background:#037a2c;border-color:#bef264;border-width:1px;transform:scale(.92);box-shadow:0 0 6px 1px rgba(190,242,100,.45)}
.nxt{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:4px 2px 4px 4px}.nxt small{font-size:12.5px;font-weight:700;color:#1d4ed8}.nxt h3{font-size:22px;font-weight:800;margin-top:2px}
.xs h4{font-size:12.5px;color:#64748b;margin:18px 4px 8px;letter-spacing:.1em}
.sl{background:#fff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden}
.si{border-bottom:1px solid #eef2f7}.si:last-child{border:none}
.si .h{display:flex;align-items:center;gap:10px;padding:11px 14px}
.si .k{width:26px;height:26px;border-radius:8px;background:#f1f5f9;color:#94a3b8;display:grid;place-items:center;font-size:12.5px;font-weight:800;flex:none}
.si b{flex:1;font-size:14.5px;font-weight:600;color:#475569}.si small{font-size:11.5px;color:#94a3b8}
.si small.ok{color:#04a33a;font-weight:700;display:flex;gap:3px;align-items:center}
.si .cv{color:#cbd5e1}
.si.done .k{background:#04a33a;color:#fff}.si.done b{color:#94a3b8}
.si.now .k{background:#1d4ed8;color:#fff}.si.now b{color:#0f172a;font-weight:800}
.si.open{background:#fbfcff}.si.open .cv{color:#1d4ed8}
.qs{padding:0 10px 8px 22px}
.xq{display:flex;align-items:center;gap:10px;padding:8px 8px;border-radius:12px;border-left:2px solid #e2e8f0;border-radius:0 12px 12px 0}
.xq .n{width:22px;height:22px;border-radius:50%;background:#f1f5f9;color:#94a3b8;display:grid;place-items:center;font-size:11px;font-weight:800;flex:none}
.xq b{flex:1;font-size:13.5px;font-weight:600;color:#334155}
.xq .pb{width:30px;height:30px;border-radius:50%;border:1.5px solid #bbf7d0;color:#04a33a;display:grid;place-items:center;padding-left:2px}
.xq.dn .n{background:#04a33a;color:#fff}.xq.dn b{color:#94a3b8}.xq small{font-size:11.5px;color:#94a3b8}
.xq.nx{background:#dbe7fe;border-left-color:#1d4ed8}.xq.nx .n{background:#1d4ed8;color:#fff}.xq.nx b{font-weight:800;color:#0f172a}
.xq.nx .pb{background:#04a33a;border-color:#04a33a;color:#fff}
.tapnote{position:absolute;font-size:11.5px;font-weight:700;color:#fff;background:#e11d48;border-radius:999px;padding:3px 9px;white-space:nowrap;z-index:5}
`;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
const cols = [
  ["①", "LESSONS", "一覧（案C）", phone(`${optC.list}`, optC.listExtra)],
  ["②", "LESSON", "詳細・開いた直後", phone(detail(1))],
  ["③", "LESSON", "詳細・先のステップを開いた", phone(detail(2))],
];

const html = `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><style>${css}${optC.css}${scss}</style></head><body>
<div class="board">
  ${cols.map(([n, k, t, p]) => `<div class="col"><div class="cap">${n} <b>${k}</b> / ${t}</div>${p}</div>`).join("")}
  <div class="notes">
    <div class="kick">SELECTED / C × D4 + ▶</div>
    <h1>一覧はリスト＋常駐バー<br>詳細はターミナルログ<br>＋再生ボタン</h1>
    <p class="lead">詳細は上半分に「これまで打ったコマンド」を流し、その下のシートにステップを並べる。開始は横長ボタンではなく、次の問の横に置いた丸い再生ボタン1つ。</p>
    <div><h3>DETAIL</h3><ul>
      <li>上部：クリアした問のコマンド履歴。最後にカーソルと「# 次：〜」</li>
      <li>「次は 問4」の右の丸い▶で、次の問をすぐ開始</li>
      <li>ステップは折りたたみ。今のステップだけ最初から開いている</li>
      <li>問の行にも小さな▶。先のステップを開けば、好きな問から始められる</li>
      <li>完了した問は「復習」として開ける</li>
    </ul></div>
    <div><h3>PRESS</h3>
      <div class="press">
        <span class="hd">ボタン</span><span class="hd" style="text-align:center">通常</span><span></span><span class="hd" style="text-align:center">押している間</span>
        <span class="nm">詳細の大きな▶</span><div class="cell"><div class="fab">${play(26)}</div></div><span class="arr">→</span><div class="cell"><div class="fab pressed">${play(26)}</div></div>
        <span class="nm">常駐バーの▶</span><div class="cell"><div class="dk"><div class="mgo">${play(16)}</div></div></div><span class="arr">→</span><div class="cell"><div class="dk"><div class="mgo pressed">${play(16)}</div></div></div>
        <span class="nm">行の▶（次の問）</span><div class="cell"><div class="rgo">${play(12)}</div></div><span class="arr">→</span><div class="cell"><div class="rgo pressed">${play(12)}</div></div>
        <span class="nm">行の▶（その他）</span><div class="cell"><div class="ogo">${play(11)}</div></div><span class="arr">→</span><div class="cell"><div class="ogo pressed">${play(11)}</div></div>
      </div>
      <ul><li>すべての▶：押している間、地が暗い緑（#037A2C）、三角がライム（#BEF264）になる</li><li>大きな▶は周りがライムにぼんやり光り、5px沈む</li><li>小さな▶はライムの縁が付いて光り、少し縮む（白地の▶も同じ見た目に）</li></ul></div>
    <div><h3>LIST</h3><ul>
      <li>案Cのまま。常駐バーの▶と詳細の▶は、同じ「次の問を開始」</li>
    </ul></div>
    <div class="con"><h3>OPEN</h3><ul>
      <li>履歴に出すコマンドを問ごとに1行用意する必要がある</li>
      <li>ステップ全部が完了したときの▶の扱い（もう一度／次のレッスンへ）</li>
    </ul></div>
    <div class="foot">SERVER ASSISTANT · SELECTED LAYOUT · 2026-12-15</div>
  </div>
</div></body></html>`;

const htmlPath = join(here, "selected.html");
writeFileSync(htmlPath, html);
const png = join(outDir, "selected-C-x-D4D2.png");
execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1.5",
  "--window-size=1900,1200", `--screenshot=${png}`, pathToFileURL(htmlPath).href], { stdio: "ignore" });
console.log("wrote", png);

}
