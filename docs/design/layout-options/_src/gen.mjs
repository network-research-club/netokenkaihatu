// レイアウト案（A/B/C）のHTMLを生成し、Chrome headless でPNGに書き出す。
// 実行: node docs/design/layout-options/_src/gen.mjs
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, "..");
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";

/* ---------- icons ---------- */
import { ic, play, steps, soon, css, nav, phone, arrowSvg, ring } from "./common.mjs";


const page = (o) => `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><style>${css}${o.css}</style></head><body>
<div class="board">
  <div class="col"><div class="cap">① <b>LESSONS</b> / レッスン一覧</div>${phone(o.list, o.listExtra)}</div>
  <div class="arrow">${arrowSvg}TAP</div>
  <div class="col"><div class="cap">② <b>LESSON</b> / レッスン詳細</div>${phone(o.detail, o.detailExtra)}</div>
  <div class="notes">
    <div class="kick">${o.kick}</div>
    <h1>${o.title}</h1>
    <p class="lead">${o.lead}</p>
    <div><h3>POINTS</h3><ul>${o.points.map((x) => `<li>${x}</li>`).join("")}</ul></div>
    <div class="pro"><h3>GOOD</h3><ul>${o.good.map((x) => `<li>${x}</li>`).join("")}</ul></div>
    <div class="con"><h3>CONCERN</h3><ul>${o.con.map((x) => `<li>${x}</li>`).join("")}</ul></div>
    <div class="foot">SERVER ASSISTANT · LAYOUT DRAFT · 2026-12-14</div>
  </div>
</div></body></html>`;

/* =========================================================
   案A：続きからヒーロー + ステップ内に問を展開
   ========================================================= */
const A = page({
  kick: "OPTION A / CONTINUE-FIRST",
  title: "案A<br>「続きから」を主役に",
  lead: "今の画面構成を保ったまま、一覧の最上部を「続きから」カードに。詳細ではステップの中に問を並べ、次にやる1問がひと目で分かるようにする。",
  points: [
    "一覧：挑戦中を大きなヒーローカードにし、ボタンも一覧に置く",
    "完了済みは1行に畳み、未挑戦は2列グリッドで控えめに",
    "詳細：進捗を11マスのセグメントで表示（1マス＝1問）",
    "現在のステップだけ展開し、中の問を一覧表示",
  ],
  good: ["今の実装から差分が小さい", "一覧から詳細を経由せず再開できる"],
  con: ["レッスンが増えると「挑戦中」が複数になり、ヒーローの扱いが要検討"],
  css: `
  .hd{padding:8px 22px 14px;display:flex;justify-content:space-between;align-items:flex-end}
  .hd small{font-size:12px;color:#64748b;letter-spacing:.06em}.hd h2{font-size:24px;font-weight:800}
  .streak{display:flex;align-items:center;gap:4px;color:#ea580c;font-weight:700;font-size:14px;background:#ffedd5;padding:5px 10px;border-radius:999px}
  .hero{margin:0 18px;border-radius:22px;background:linear-gradient(140deg,#1d4ed8,#3b82f6);color:#fff;padding:18px 18px 18px;position:relative;overflow:hidden}
  .hero:after{content:"";position:absolute;right:-40px;top:-40px;width:160px;height:160px;border-radius:50%;background:rgba(255,255,255,.09)}
  .hero .tag{font-size:12px;font-weight:700;letter-spacing:.12em;opacity:.85}
  .hero h3{font-size:22px;font-weight:800;margin:6px 0 2px}
  .hero .nx{font-size:14px;opacity:.92}
  .hero .ico{position:absolute;right:18px;top:18px;width:52px;height:52px;border-radius:14px;background:rgba(255,255,255,.18);display:grid;place-items:center}
  .hero .meta{display:flex;justify-content:space-between;font-size:13px;margin:14px 0 6px;opacity:.95}
  .hero .bar{background:rgba(255,255,255,.25)}.hero .bar>i{background:#fff}
  .hero .btn{margin-top:16px;height:48px;font-size:17px}
  .sec{margin:22px 22px 10px;display:flex;align-items:center;gap:8px;font-size:15px;font-weight:700;color:#334155}
  .sec em{font-style:normal;font-size:12px;color:#1d4ed8;background:#dbe7fe;border-radius:999px;padding:1px 9px}
  .sec:after{content:"";flex:1;height:1px;background:#e2e8f0}
  .fin{margin:0 18px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:12px 14px;display:flex;align-items:center;gap:12px}
  .fin .ck{width:34px;height:34px;border-radius:50%;background:#04a33a;color:#fff;display:grid;place-items:center}
  .fin b{font-size:15px}.fin small{display:block;font-size:12px;color:#64748b}
  .grid{margin:0 18px;display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .g{background:#f1f5f9;border:1.5px dashed #cbd5e1;border-radius:16px;padding:14px;height:96px;display:flex;flex-direction:column;justify-content:space-between;color:#94a3b8}
  .g b{font-size:14.5px;color:#64748b}.g .r{display:flex;justify-content:space-between;align-items:flex-start}
  /* detail */
  .dh{display:flex;align-items:center;padding:4px 16px 12px;gap:8px;border-bottom:1px solid #e2e8f0;background:#fff}
  .dh span{color:#1d4ed8}.dh h2{flex:1;text-align:center;font-size:18px;font-weight:800;margin-right:30px}
  .top{background:#fff;padding:16px 20px 18px;border-bottom:1px solid #e2e8f0}
  .goal{display:flex;gap:10px;align-items:center;font-size:14.5px;font-weight:700}
  .goal span{width:30px;height:30px;border-radius:9px;background:#fef3c7;color:#b45309;display:grid;place-items:center}
  .seg{display:flex;gap:4px;margin:14px 0 6px}.seg i{flex:1;height:9px;border-radius:3px;background:#e2e8f0}.seg i.f{background:#1d4ed8}.seg i.c{background:#93b4fb}
  .sm{display:flex;justify-content:space-between;font-size:12.5px;color:#64748b}
  .tl{padding:16px 20px 0 20px;position:relative}
  .tl:before{content:"";position:absolute;left:37px;top:30px;bottom:0;width:2px;background:#e2e8f0}
  .st{display:flex;gap:14px;align-items:flex-start;margin-bottom:16px;position:relative}
  .st .n{width:36px;height:36px;border-radius:50%;border:2.5px solid #cbd5e1;background:#fff;display:grid;place-items:center;font-weight:700;color:#94a3b8;flex:none;font-size:15px}
  .st.done .n{background:#04a33a;border-color:#04a33a;color:#fff}
  .st.now .n{border-color:#1d4ed8;background:#dbe7fe;color:#1d4ed8}
  .st .t{padding-top:6px;flex:1}.st .t b{font-size:15.5px;font-weight:600;color:#64748b}.st.done .t b,.st.now .t b{color:#0f172a}.st.now .t b{font-weight:800}
  .st .t small{font-size:12px;color:#94a3b8;margin-left:6px}
  .box{margin-top:10px;background:#fff;border:1.5px solid #bcd2fb;border-radius:16px;padding:6px 12px 12px}
  .q{display:flex;align-items:center;gap:10px;padding:9px 2px;font-size:14px;border-bottom:1px dashed #e2e8f0;color:#334155}
  .q i{font-style:normal;font-size:11.5px;font-weight:700;color:#1d4ed8;background:#dbe7fe;border-radius:6px;padding:2px 6px}
  .q.cur{font-weight:700;color:#0f172a}.q.lk{color:#94a3b8}.q.lk i{background:#f1f5f9;color:#94a3b8}
  .box .btn{margin-top:12px;height:48px;font-size:17px}
  `,
  list: `<div class="body">
    <div class="hd"><div><small>server assistant</small><h2>レッスン</h2></div><div class="streak">${ic("fire", 16)} 3日</div></div>
    <div class="hero"><div class="tag">続きから</div><div class="ico">${ic("server", 28)}</div>
      <h3>Webサーバー構築</h3><div class="nx">次は 問4　nginxを起動しよう</div>
      <div class="meta"><span>3 / 11問</span><span>残り約20分</span></div><div class="bar"><i style="width:27%"></i></div>
      <div class="btn">続きから ${play(16)}</div></div>
    <div class="sec">完了</div>
    <div class="fin"><div class="ck">${ic("check", 18, 3)}</div><div><b>チュートリアル</b><small>ターミナルの基本 ・ 5問</small></div></div>
    <div class="sec">これから <em>${soon.length}</em></div>
    <div class="grid">${soon.map(([i, t]) => `<div class="g"><div class="r">${ic(i, 26, 1.6)}<span class="pill">準備中</span></div><b>${t}</b></div>`).join("")}</div>
  </div>`,
  detail: `<div class="dh"><span>${ic("back", 24)}</span><h2>Webサーバー構築</h2></div>
  <div class="body">
    <div class="top"><div class="goal"><span>${ic("flag", 17)}</span>ゴール：自作ページをスマホで開く</div>
      <div class="seg">${Array.from({ length: 11 }, (_, i) => `<i class="${i < 3 ? "f" : i === 3 ? "c" : ""}"></i>`).join("")}</div>
      <div class="sm"><span>3 / 11問 完了</span><span>残り約20分</span></div></div>
    <div class="tl">${steps.map((s, i) => `<div class="st ${s.s || ""}"><div class="n">${s.s === "done" ? ic("check", 18, 3) : i + 1}</div><div class="t"><b>${s.t}</b><small>問${s.q[0]}–${s.q[1]}</small>
      ${s.s === "now" ? `<div class="box"><div class="q cur"><i>問4</i>nginxを起動しよう<span style="margin-left:auto;color:#1d4ed8">${play(12)}</span></div><div class="q lk"><i>問5</i>自動起動を設定しよう</div><div class="btn">はじめる ${play(16)}</div></div>` : ""}
      </div></div>`).join("")}</div>
  </div>`,
});

/* =========================================================
   案B：ロードマップ（すごろく）型
   ========================================================= */
const xs = [195, 110, 195, 280, 195, 110, 195];
const mapNodes = [
  { i: "terminal", t: "チュートリアル", s: "done", y: 70 },
  { i: "server", t: "Webサーバー構築", s: "now", y: 210 },
  { i: "user", t: "ユーザーと権限", y: 370 },
  { i: "key", t: "SSHで接続する", y: 485 },
  { i: "shield", t: "ファイアウォール", y: 600 },
  { i: "doc", t: "ログを読む", y: 715 },
];
const pathD = (pts) => pts.map((p, i) => (i ? `S${(pts[i - 1][0] + p[0]) / 2 + (p[0] - pts[i - 1][0]) * 0.5},${p[1] - 40} ${p[0]},${p[1]}` : `M${p[0]},${p[1]}`)).join(" ");
const B = page({
  kick: "OPTION B / ROADMAP",
  title: "案B<br>ロードマップ型",
  lead: "レッスンもステップも「道」に並べ、どこまで進んだか・次はどこかを位置で見せる。ゲーム的な前進感を重視した案。",
  points: [
    "一覧：全レッスンを1本のジグザグの道で配置（章などの区切りはなし）",
    "挑戦中のノードは進捗リング＋「続きから」吹き出し",
    "詳細：5ステップを大きなノードで表示し、次の1問を吹き出しで案内",
    "上部に進捗リングとゴールをまとめたコンパクトなヘッダー",
  ],
  good: ["進んでいる感覚が強く、続ける動機になる", "順番がある教材（基礎→応用）と相性が良い"],
  con: ["縦に長くなり、一覧性は下がる", "「どこからでも始められる」方針とは見え方がぶつかる"],
  css: `
  .hd{padding:6px 22px 12px;text-align:center}.hd small{font-size:12px;color:#64748b}.hd h2{font-size:22px;font-weight:800}
  .chap{margin:0 18px;display:flex;align-items:center;gap:10px;background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:10px 14px}
  .chap .c{font-size:11px;font-weight:800;letter-spacing:.14em;color:#1d4ed8}.chap b{font-size:15px}
  .chap .pg{margin-left:auto;font-size:12.5px;color:#64748b}
  .map{position:relative;height:760px}
  .map svg.road{position:absolute;inset:0}
  .nd{position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:6px;width:150px}
  .nd .o{width:64px;height:64px;border-radius:50%;display:grid;place-items:center;background:#f1f5f9;color:#94a3b8;border:2px dashed #cbd5e1;position:relative}
  .nd b{background:#f7f9fc;padding:1px 6px;border-radius:6px;font-size:13px;font-weight:700;color:#94a3b8;text-align:center}
  .nd.done .o{background:#04a33a;color:#fff;border:none;box-shadow:0 5px 0 #037a2c}.nd.done b{color:#0f172a}
  .nd.now .o{width:86px;height:86px;background:#fff;border:none;color:#1d4ed8}
  .nd.now .o .in{width:66px;height:66px;border-radius:50%;background:#1d4ed8;color:#fff;display:grid;place-items:center;box-shadow:0 5px 0 #1e3a8a}
  .nd.now b{color:#0f172a;font-size:14px}
  .bub{position:absolute;background:#0f172a;color:#fff;font-size:13px;font-weight:700;padding:8px 12px;border-radius:12px;white-space:nowrap;display:flex;gap:8px;align-items:center}
  .bub:after{content:"";position:absolute;left:-6px;top:50%;margin-top:-6px;border:6px solid transparent;border-right-color:#0f172a;border-left:0}
  .bub small{font-weight:400;opacity:.75}
  .soon{position:absolute;right:-6px;top:-4px;font-size:10px}
  /* detail */
  .dh{display:flex;align-items:center;gap:14px;padding:4px 18px 16px;background:#fff;border-bottom:1px solid #e2e8f0}
  .dh .bk{color:#1d4ed8}
  .rg{width:58px;height:58px;position:relative;display:grid;place-items:center;font-weight:800;font-size:14px;flex:none}
  .rg small{font-size:10px;color:#64748b;font-weight:600}
  .dh h2{font-size:18px;font-weight:800}.dh p{font-size:12.5px;color:#64748b;margin-top:2px;display:flex;gap:5px;align-items:center}
  .road2{position:relative;height:620px}
  .sn{position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:6px;width:190px;text-align:center}
  .sn .o{width:68px;height:68px;border-radius:50%;display:grid;place-items:center;font-size:22px;font-weight:800;background:#e2e8f0;color:#94a3b8;box-shadow:0 5px 0 #cbd5e1}
  .sn b{background:#f7f9fc;padding:1px 6px;border-radius:6px;font-size:13px;color:#64748b;font-weight:600;line-height:1.35}
  .sn.done .o{background:#04a33a;color:#fff;box-shadow:0 5px 0 #037a2c}.sn.done b{color:#0f172a}
  .sn.now .o{background:#1d4ed8;color:#fff;box-shadow:0 5px 0 #1e3a8a,0 0 0 8px #dbe7fe;width:78px;height:78px}.sn.now b{color:#0f172a;font-weight:800;max-width:130px}
  .sn.goal .o{background:#fef3c7;color:#b45309;box-shadow:0 5px 0 #fcd34d}
  .card{position:absolute;left:168px;top:120px;width:194px;background:#fff;border:1.5px solid #bcd2fb;border-radius:16px;padding:12px;box-shadow:0 10px 24px -12px rgba(29,78,216,.35)}
  .card:before{content:"";position:absolute;left:-9px;top:34px;width:16px;height:16px;background:#fff;border-left:1.5px solid #bcd2fb;border-bottom:1.5px solid #bcd2fb;transform:rotate(45deg)}
  .card small{font-size:11.5px;color:#1d4ed8;font-weight:700}.card div.t{font-size:15px;font-weight:800;margin:2px 0 10px}
  .card .btn{height:44px;font-size:16px}
  `,
  list: `<div class="body">
    <div class="hd"><small>server assistant</small><h2>レッスン</h2></div>
    <div class="map">
      <svg class="road" width="370" height="760"><path d="${pathD(mapNodes.map((n, i) => [xs[i], n.y]))}" fill="none" stroke="#cbd5e1" stroke-width="5" stroke-dasharray="2 11" stroke-linecap="round"/>
        <path d="${pathD(mapNodes.slice(0, 2).map((n, i) => [xs[i], n.y]))}" fill="none" stroke="#04a33a" stroke-width="5" stroke-linecap="round"/></svg>
      ${mapNodes.map((n, i) => `<div class="nd ${n.s || ""}" style="left:${xs[i]}px;top:${n.y}px">
        <div class="o">${n.s === "now" ? ring(3 / 11, 86, 7) + `<div class="in">${ic(n.i, 30)}</div>` : n.s === "done" ? ic("check", 30, 3) : ic(n.i, 26, 1.7)}</div><b>${n.t}</b></div>`).join("")}
      <div class="bub" style="left:${xs[1] + 54}px;top:${mapNodes[1].y - 22}px">続きから ${play(11)} <small>3/11</small></div>    </div>
  </div>`,
  detail: `<div class="dh"><span class="bk">${ic("back", 24)}</span>
    <div class="rg">${ring(3 / 11, 58, 6)}<div style="text-align:center;line-height:1">3<small>/11</small></div></div>
    <div><h2>Webサーバー構築</h2><p>${ic("flag", 13)} ゴール：自作ページをスマホで開く</p></div></div>
  <div class="body"><div class="road2">
    ${(() => {
      const pos = [[90, 70], [90, 195], [210, 320], [110, 430], [230, 540]];
      const road = `<svg width="370" height="620" style="position:absolute;inset:0"><path d="${pathD(pos)}" fill="none" stroke="#cbd5e1" stroke-width="5" stroke-dasharray="2 11" stroke-linecap="round"/><path d="${pathD(pos.slice(0, 2))}" fill="none" stroke="#04a33a" stroke-width="5" stroke-linecap="round"/></svg>`;
      return road + steps.map((s, i) => `<div class="sn ${s.s || ""} ${i === 4 ? "goal" : ""}" style="left:${pos[i][0]}px;top:${pos[i][1]}px"><div class="o">${s.s === "done" ? ic("check", 30, 3) : i === 4 ? ic("phone", 28) : i + 1}</div><b>${s.t}</b></div>`).join("");
    })()}
    <div class="card"><small>次は 問4 ・ 約3分</small><div class="t">nginxを起動しよう</div><div class="btn">はじめる ${play(14)}</div></div>
  </div></div>`,
});

/* =========================================================
   案C：リスト＋常駐「続きから」バー / 詳細はアコーディオン
   ========================================================= */
export const optC = {
  kick: "OPTION C / COMPACT LIST",
  title: "案C<br>リスト＋常駐バー",
  lead: "一覧は情報量の多い1列リストにし、どの画面でも下部に「続きから」バーを常駐。詳細はステップをアコーディオンで開閉し、ボタンは画面下に固定する。",
  points: [
    "一覧：フィルタ（すべて / 挑戦中 / 完了）＋1行1レッスンのリスト",
    "各行に問数・所要時間・進捗リングをまとめて表示",
    "ナビの上に「続きから」ミニバーを常駐（音楽アプリ的）",
    "詳細：ヘッダーに要点を集約、ステップはアコーディオン、CTAは下部固定",
  ],
  good: ["レッスン数が増えても破綻しにくい", "スクロール位置に関係なく再開ボタンに届く"],
  con: ["見た目の楽しさは控えめ", "常駐バーの分、表示領域が少し減る"],
  css: `
  .hd{padding:6px 20px 10px}.hd small{font-size:12px;color:#64748b}.hd h2{font-size:26px;font-weight:800}
  .hd .r{display:flex;justify-content:space-between;align-items:center}
  .hd .sr{width:40px;height:40px;border-radius:12px;background:#fff;border:1px solid #e2e8f0;display:grid;place-items:center;color:#475569}
  .tabs{margin:4px 20px 12px;background:#e8edf4;border-radius:12px;padding:4px;display:flex}
  .tabs span{flex:1;text-align:center;font-size:13.5px;font-weight:700;color:#64748b;padding:7px 0;border-radius:9px}
  .tabs span.on{background:#fff;color:#0f172a;box-shadow:0 1px 3px rgba(15,23,42,.12)}
  .rows{margin:0 16px;background:#fff;border:1px solid #e2e8f0;border-radius:18px;overflow:hidden}
  .row{display:flex;align-items:center;gap:12px;padding:12px 14px;border-bottom:1px solid #eef2f7}
  .row:last-child{border-bottom:none}
  .row .ic{width:46px;height:46px;border-radius:13px;display:grid;place-items:center;background:#f1f5f9;color:#94a3b8;flex:none}
  .row .tx{flex:1}.row b{font-size:15px;display:block}.row small{font-size:12px;color:#64748b}
  .row.dim b{color:#64748b}
  .row.now{background:#f5f8ff}.row.now .ic{background:#1d4ed8;color:#fff}
  .row.dn .ic{background:#dcfce7;color:#04a33a}
  .rg{width:40px;height:40px;position:relative;display:grid;place-items:center;font-size:11px;font-weight:800;color:#1d4ed8;flex:none}
  .lbl{margin:16px 22px 8px;font-size:12px;letter-spacing:.14em;font-weight:700;color:#64748b}
  .mini{position:absolute;left:12px;right:12px;bottom:86px;background:#0f172a;color:#fff;border-radius:16px;padding:10px 10px 10px 12px;display:flex;align-items:center;gap:12px;box-shadow:0 12px 24px -10px rgba(15,23,42,.5)}
  .mini .ic{width:40px;height:40px;border-radius:11px;background:#1d4ed8;display:grid;place-items:center}
  .mini b{font-size:14px;display:block}.mini small{font-size:12px;opacity:.7}
  .mini .go{margin-left:auto;width:44px;height:44px;border-radius:50%;background:#04a33a;display:grid;place-items:center}
  .mini .pb{position:absolute;left:14px;right:14px;bottom:4px;height:3px;border-radius:3px;background:rgba(255,255,255,.18)}.mini .pb i{display:block;width:27%;height:100%;background:#60a5fa;border-radius:3px}
  /* detail */
  .screen:has(.dtop) .status{color:#fff;position:relative;z-index:2}.screen:has(.dtop) .status i{border-color:#fff}.screen:has(.dtop) .status i:after{background:#fff}
  .dtop{background:#1d4ed8;color:#fff;padding:2px 20px 18px;margin-top:-40px;padding-top:44px}
  .dtop .bk{display:flex;align-items:center;gap:6px;font-size:14px;opacity:.9;margin-bottom:12px}
  .dtop h2{font-size:24px;font-weight:800}
  .dtop .gl{font-size:13.5px;opacity:.9;margin-top:4px;display:flex;align-items:center;gap:6px}
  .stats{display:flex;gap:8px;margin-top:14px}
  .stats div{flex:1;background:rgba(255,255,255,.14);border-radius:12px;padding:8px 10px}
  .stats b{font-size:17px;display:block}.stats small{font-size:11px;opacity:.8}
  .acc{padding:14px 16px 0;display:flex;flex-direction:column;gap:8px}
  .a{background:#fff;border:1px solid #e2e8f0;border-radius:14px}
  .a .h{display:flex;align-items:center;gap:12px;padding:11px 12px}
  .a .n{width:28px;height:28px;border-radius:8px;background:#f1f5f9;color:#64748b;display:grid;place-items:center;font-weight:800;font-size:13px;flex:none}
  .a .h b{flex:1;font-size:14.5px;font-weight:600}.a .h small{font-size:12px;color:#94a3b8}
  .a .h .cv{color:#94a3b8}
  .a.done .n{background:#04a33a;color:#fff}.a.done .h b{color:#64748b}
  .a.now{border:1.5px solid #1d4ed8}.a.now .n{background:#1d4ed8;color:#fff}.a.now .h b{font-weight:800}
  .a .qs{border-top:1px solid #eef2f7;padding:4px 12px 8px 52px}
  .a .q{display:flex;align-items:center;gap:8px;font-size:13.5px;padding:7px 0;color:#334155}
  .a .q .d{width:16px;height:16px;border-radius:50%;border:2px solid #cbd5e1;flex:none}
  .a .q.cur{font-weight:700;color:#0f172a}.a .q.cur .d{border-color:#1d4ed8;background:#dbe7fe}
  .a .q span{margin-left:auto;font-size:11.5px;color:#94a3b8;font-weight:400}
  .cta{position:absolute;left:0;right:0;bottom:76px;background:linear-gradient(transparent,#f7f9fc 30%);padding:26px 16px 12px}
  `,
  list: `<div class="body">
    <div class="hd"><small>server assistant</small><div class="r"><h2>レッスン</h2><span class="sr">${ic("search", 20)}</span></div></div>
    <div class="tabs"><span class="on">すべて</span><span>挑戦中</span><span>完了</span></div>
    <div class="rows">
      <div class="row now"><div class="ic">${ic("server", 24)}</div><div class="tx"><b>Webサーバー構築</b><small>11問 ・ 約30分 ・ 挑戦中</small></div><div class="rg">${ring(3 / 11, 40, 4.5)}3/11</div></div>
      <div class="row dn"><div class="ic">${ic("terminal", 24)}</div><div class="tx"><b>チュートリアル</b><small>5問 ・ 約15分</small></div><div style="color:#04a33a">${ic("check", 24, 3)}</div></div>
    </div>
    <div class="lbl">準備中</div>
    <div class="rows">${soon.slice(0, 4).map(([i, t]) => `<div class="row dim"><div class="ic">${ic(i, 22, 1.7)}</div><div class="tx"><b>${t}</b><small>近日公開</small></div><span class="pill">準備中</span></div>`).join("")}</div>
  </div>`,
  listExtra: `<div class="mini"><div class="ic">${ic("server", 20)}</div><div><b>Webサーバー構築</b><small>問4　nginxを起動しよう</small></div><div class="go">${play(16)}</div><div class="pb"><i></i></div></div>`,
  detail: `<div class="body" style="overflow:visible">
    <div class="dtop"><div class="bk">${ic("back", 18)} レッスン</div><h2>Webサーバー構築</h2>
      <div class="gl">${ic("flag", 14)} ゴール：自作ページをスマホで開く</div>
      <div class="stats"><div><b>3/11</b><small>問 完了</small></div><div><b>約20分</b><small>残り時間</small></div><div><b>2/5</b><small>ステップ</small></div></div></div>
    <div class="acc">${steps.map((s, i) => `<div class="a ${s.s || ""}"><div class="h"><div class="n">${s.s === "done" ? ic("check", 15, 3) : i + 1}</div><b>${s.t}</b><small>${s.q[1] - s.q[0] + 1}問</small><span class="cv">${ic(s.s === "now" ? "chev" : "right", 18)}</span></div>
      ${s.s === "now" ? `<div class="qs"><div class="q cur"><i class="d"></i>問4 nginxを起動しよう<span>約3分</span></div><div class="q"><i class="d"></i>問5 自動起動を設定しよう<span>約3分</span></div></div>` : ""}</div>`).join("")}</div>
  </div>`,
  detailExtra: `<div class="cta"><div class="btn">問4から はじめる ${play(16)}</div></div>`,
};
const C = page(optC);

/* =========================================================
   案D：カルーセル＋アイコン棚 / 詳細は横ステッパー＋問カード
   ========================================================= */
const D = page({
  kick: "OPTION D / CAROUSEL",
  title: "案D<br>カルーセル＋アイコン棚",
  lead: "一覧の上半分は横スワイプの大きなカード、下半分はアプリアイコン風の棚。詳細はステップを横のステッパーにまとめ、今のステップの問をカードで縦に並べる。",
  points: [
    "一覧：挑戦中・おすすめを横スワイプの大カードで表示（次のカードが少し覗く）",
    "全レッスンは4列のアイコン棚。完了はチェック、準備中は薄く",
    "詳細：上部に5つの点の横ステッパー、選んだステップの問だけを表示",
    "問カードに「使うコマンド」をチップで添える",
  ],
  good: ["一覧がスクロールなしで全体を見渡せる", "詳細が今のステップに集中できる"],
  con: ["カルーセルの2枚目以降は見られにくい", "ステップ全体の流れは詳細で一度に見えない"],
  css: `
  .hd{padding:6px 22px 12px}.hd small{font-size:12px;color:#64748b}.hd h2{font-size:26px;font-weight:800}
  .car{display:flex;gap:12px;padding:0 0 0 20px;overflow:hidden}
  .cc{flex:none;width:300px;border-radius:22px;background:#fff;border:1px solid #e2e8f0;overflow:hidden;box-shadow:0 10px 24px -16px rgba(15,23,42,.35)}
  .cc .art{height:110px;background:linear-gradient(140deg,#1d4ed8,#60a5fa);color:#fff;display:flex;align-items:flex-end;justify-content:space-between;padding:14px 16px}
  .cc .art .tg{font-size:12px;font-weight:700;background:rgba(255,255,255,.2);padding:3px 10px;border-radius:999px;align-self:flex-start}
  .cc.alt .art{background:linear-gradient(140deg,#94a3b8,#cbd5e1)}
  .cc .in{padding:14px 16px 16px}.cc h3{font-size:19px;font-weight:800}.cc p{font-size:13px;color:#64748b;margin:2px 0 10px}
  .cc .m{display:flex;justify-content:space-between;font-size:12.5px;color:#475569;margin-bottom:6px}
  .cc .btn{margin-top:14px;height:46px;font-size:16px}
  .dots{display:flex;gap:6px;justify-content:center;margin:12px 0 4px}.dots i{width:7px;height:7px;border-radius:9px;background:#cbd5e1}.dots i.on{width:20px;background:#1d4ed8}
  .lbl{margin:14px 22px 12px;font-size:14px;font-weight:800;color:#334155}
  .shelf{display:grid;grid-template-columns:repeat(4,1fr);gap:16px 6px;padding:0 14px}
  .ap{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center}
  .ap .o{width:62px;height:62px;border-radius:18px;background:#f1f5f9;color:#94a3b8;display:grid;place-items:center;position:relative;border:1.5px dashed #cbd5e1}
  .ap b{font-size:11.5px;font-weight:600;color:#94a3b8;line-height:1.3}
  .ap.now .o{background:#1d4ed8;color:#fff;border:none}.ap.dn .o{background:#dcfce7;color:#04a33a;border:none}
  .ap.now b,.ap.dn b{color:#0f172a}
  .ap .bd{position:absolute;right:-5px;top:-5px;width:22px;height:22px;border-radius:50%;background:#04a33a;color:#fff;display:grid;place-items:center;border:2px solid #f7f9fc}
  .ap .pr{position:absolute;left:8px;right:8px;bottom:7px;height:4px;border-radius:4px;background:rgba(255,255,255,.3)}.ap .pr i{display:block;width:27%;height:100%;background:#fff;border-radius:4px}
  /* detail */
  .dh{display:flex;align-items:center;padding:4px 16px 12px;gap:8px;background:#fff}
  .dh span{color:#1d4ed8}.dh h2{flex:1;text-align:center;font-size:18px;font-weight:800;margin-right:30px}
  .stp{background:#fff;padding:6px 26px 18px;border-bottom:1px solid #e2e8f0}
  .stp .ln{display:flex;align-items:center}
  .stp .ln i{width:30px;height:30px;border-radius:50%;background:#e2e8f0;color:#94a3b8;display:grid;place-items:center;font-style:normal;font-weight:800;font-size:13px;flex:none}
  .stp .ln i.d{background:#04a33a;color:#fff}.stp .ln i.c{background:#1d4ed8;color:#fff;box-shadow:0 0 0 5px #dbe7fe}
  .stp .ln u{flex:1;height:3px;background:#e2e8f0}.stp .ln u.d{background:#04a33a}
  .stp .cur{margin-top:16px;font-size:12px;font-weight:700;color:#1d4ed8;letter-spacing:.08em}.stp h3{font-size:19px;font-weight:800;margin-top:2px}
  .qc{margin:14px 16px 0;background:#fff;border:1.5px solid #bcd2fb;border-radius:18px;padding:14px 16px 16px}
  .qc .no{font-size:12px;font-weight:700;color:#1d4ed8}.qc h4{font-size:18px;font-weight:800;margin:2px 0 8px}
  .qc p{font-size:13px;color:#475569;line-height:1.6}
  .chips{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0 14px}.chips span{font-family:Consolas,monospace;font-size:12.5px;background:#0f172a;color:#e2e8f0;padding:4px 9px;border-radius:7px}
  .qc .btn{height:48px;font-size:17px}
  .qc.off{border:1px solid #e2e8f0;padding:12px 16px;display:flex;align-items:center;gap:10px}
  .qc.off .no{color:#94a3b8}.qc.off b{font-size:15px;color:#64748b;flex:1}
  .gl{margin:14px 16px 0;border-radius:16px;background:#fef9e7;border:1px solid #fde68a;padding:12px 14px;display:flex;gap:12px;align-items:center}
  .gl span{width:38px;height:38px;border-radius:11px;background:#fde68a;color:#b45309;display:grid;place-items:center}
  .gl small{font-size:11.5px;color:#b45309;font-weight:700;display:block}.gl b{font-size:14.5px}
  `,
  list: `<div class="body">
    <div class="hd"><small>server assistant</small><h2>レッスン</h2></div>
    <div class="car">
      <div class="cc"><div class="art"><span class="tg">挑戦中</span>${ic("server", 44, 1.6)}</div><div class="in"><h3>Webサーバー構築</h3><p>nginxで自作ページを公開する</p>
        <div class="m"><span>3 / 11問</span><span>残り約20分</span></div><div class="bar"><i style="width:27%"></i></div><div class="btn">続きから ${play(14)}</div></div></div>
      <div class="cc alt"><div class="art"><span class="tg">準備中</span>${ic("key", 44, 1.6)}</div><div class="in"><h3>SSHで接続する</h3><p>手元のPCからサーバーに入る</p></div></div>
    </div>
    <div class="dots"><i class="on"></i><i></i><i></i></div>
    <div class="lbl">すべてのレッスン</div>
    <div class="shelf">
      <div class="ap dn"><div class="o">${ic("terminal", 28)}<span class="bd">${ic("check", 12, 3.5)}</span></div><b>チュートリアル</b></div>
      <div class="ap now"><div class="o">${ic("server", 28)}<span class="pr"><i></i></span></div><b>Webサーバー構築</b></div>
      ${soon.map(([i, t]) => `<div class="ap"><div class="o">${ic(i, 26, 1.7)}</div><b>${t}</b></div>`).join("")}
    </div>
  </div>`,
  detail: `<div class="dh"><span>${ic("back", 24)}</span><h2>Webサーバー構築</h2></div>
  <div class="body">
    <div class="stp"><div class="ln"><i class="d">${ic("check", 14, 3.5)}</i><u class="d"></u><i class="c">2</i><u></u><i>3</i><u></u><i>4</i><u></u><i>5</i></div>
      <div class="cur">STEP 2 / 5 ・ 問4–5</div><h3>起動して自動起動にする</h3></div>
    <div class="qc"><div class="no">問4 ・ 約3分</div><h4>nginxを起動しよう</h4><p>インストールしただけでは動いていません。サービスとして起動し、状態を確認します。</p>
      <div class="chips"><span>systemctl start</span><span>systemctl status</span></div><div class="btn">はじめる ${play(16)}</div></div>
    <div class="qc off"><span class="no">問5</span><b>自動起動を設定しよう</b>${ic("lock", 18)}</div>
    <div class="gl"><span>${ic("flag", 20)}</span><div><small>このレッスンのゴール</small><b>自作ページをスマホで開く</b></div></div>
  </div>`,
});

/* =========================================================
   案E：ゴール起点（できること）× チェックリスト
   ========================================================= */
const goals = [
  ["user", "ユーザーと権限", "人ごとに触れる範囲を分ける"],
  ["key", "SSHで接続する", "手元のPCからサーバーに入る"],
  ["shield", "ファイアウォール", "いらない通信を止める"],
  ["doc", "ログを読む", "エラーの原因を自分で探す"],
];
const E = page({
  kick: "OPTION E / GOAL-FIRST",
  title: "案E<br>「できること」起点",
  lead: "レッスン名ではなく「終わったら何ができるか」を見出しにする。詳細はゴールを大きく掲げ、ステップはやることリストとしてチェックしていく。",
  points: [
    "一覧：カードの見出しはゴール文、レッスン名は小さなタグに",
    "1列の大きめカードで、各レッスンの成果がイメージしやすい",
    "詳細：上部にゴールと完成イメージ、下にチェックリスト形式のステップ",
    "最後に「身につくコマンド」をまとめて表示",
  ],
  good: ["初心者でも何のために学ぶかが分かる", "達成感がチェックで直感的に伝わる"],
  con: ["ゴール文をレッスンごとに考える手間が増える", "1列なので一覧はやや縦に長い"],
  css: `
  .hd{padding:6px 22px 14px}.hd small{font-size:12px;color:#64748b}.hd h2{font-size:24px;font-weight:800;line-height:1.35}
  .gc{margin:0 16px 10px;background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:14px 16px;display:flex;gap:14px;align-items:center}
  .gc .ic{width:48px;height:48px;border-radius:14px;background:#f1f5f9;color:#94a3b8;display:grid;place-items:center;flex:none}
  .gc .tx{flex:1;min-width:0}.gc .tg{font-size:11.5px;font-weight:700;color:#64748b}
  .gc b{display:block;font-size:16.5px;font-weight:800;line-height:1.4;margin:1px 0}
  .gc.now{border:2px solid #1d4ed8;padding:16px;flex-wrap:wrap}.gc.now .ic{background:#1d4ed8;color:#fff}.gc.now .tg{color:#1d4ed8}
  .gc.now .bar{width:100%;margin-top:2px}.gc.now .ft{width:100%;display:flex;justify-content:space-between;align-items:center;font-size:12.5px;color:#475569}
  .gc.now .go{background:#04a33a;color:#fff;border-radius:999px;padding:7px 14px;font-weight:700;font-size:13.5px;display:flex;gap:6px;align-items:center;box-shadow:0 3px 0 #037a2c}
  .gc.dn .ic{background:#dcfce7;color:#04a33a}.gc.dn b{color:#334155}
  .gc.dim{background:#f8fafc;border-style:dashed}.gc.dim b{color:#64748b}
  /* detail */
  .dtop{padding:4px 20px 18px;background:#fff;border-bottom:1px solid #e2e8f0}
  .dtop .bk{display:flex;align-items:center;gap:6px;color:#1d4ed8;font-size:14px;font-weight:600}
  .gbox{margin-top:12px;display:flex;gap:14px;align-items:center}
  .mock{width:74px;height:120px;border-radius:14px;border:3px solid #0f172a;background:#fff;padding:8px 6px;flex:none;display:flex;flex-direction:column;gap:5px}
  .mock i{display:block;height:6px;border-radius:3px;background:#cbd5e1}.mock i.h{height:22px;background:linear-gradient(140deg,#1d4ed8,#60a5fa)}
  .gbox small{font-size:12px;font-weight:700;color:#b45309;background:#fef3c7;padding:2px 9px;border-radius:999px}
  .gbox h2{font-size:21px;font-weight:800;line-height:1.35;margin:6px 0 4px}.gbox p{font-size:12.5px;color:#64748b}
  .dtop .bar{margin-top:14px}.pm{display:flex;justify-content:space-between;font-size:12px;color:#64748b;margin-top:5px}
  .ck{padding:12px 16px 0}.ck h3{font-size:13px;letter-spacing:.12em;color:#64748b;margin:0 4px 8px}
  .ci{display:flex;align-items:center;gap:12px;background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:12px 14px;margin-bottom:8px}
  .ci .bx{width:24px;height:24px;border-radius:7px;border:2px solid #cbd5e1;flex:none;display:grid;place-items:center;color:#fff}
  .ci b{flex:1;font-size:14.5px;font-weight:600;color:#475569}.ci small{font-size:12px;color:#94a3b8}
  .ci.done .bx{background:#04a33a;border-color:#04a33a}.ci.done b{color:#94a3b8;text-decoration:line-through}
  .ci.now{border:2px solid #1d4ed8;background:#f5f8ff}.ci.now .bx{border-color:#1d4ed8}.ci.now b{color:#0f172a;font-weight:800}
  .ci .go{background:#04a33a;color:#fff;border-radius:999px;padding:6px 12px;font-weight:700;font-size:13px;display:flex;gap:5px;align-items:center;box-shadow:0 3px 0 #037a2c;white-space:nowrap}
  .cmd{margin:6px 4px 0}.cmd h3{font-size:13px;letter-spacing:.12em;color:#64748b;margin-bottom:8px}
  .cmd div{display:flex;flex-wrap:wrap;gap:6px}.cmd span{font-family:Consolas,monospace;font-size:12.5px;background:#e8edf4;color:#334155;padding:4px 9px;border-radius:7px}
  `,
  list: `<div class="body">
    <div class="hd"><small>server assistant</small><h2>なにができるように<br>なりたい？</h2></div>
    <div class="gc now"><div class="ic">${ic("server", 26)}</div><div class="tx"><span class="tg">Webサーバー構築 ・ 挑戦中</span><b>自作ページをスマホで開く</b></div>
      <div class="bar"><i style="width:27%"></i></div><div class="ft"><span>3 / 11問 ・ 残り約20分</span><span class="go">続きから ${play(11)}</span></div></div>
    <div class="gc dn"><div class="ic">${ic("check", 24, 3)}</div><div class="tx"><span class="tg">チュートリアル ・ 完了</span><b>ターミナルで操作できる</b></div></div>
    ${goals.map(([i, t, g]) => `<div class="gc dim"><div class="ic">${ic(i, 24, 1.7)}</div><div class="tx"><span class="tg">${t}</span><b>${g}</b></div><span class="pill">準備中</span></div>`).join("")}
  </div>`,
  detail: `<div class="body">
    <div class="dtop"><div class="bk">${ic("back", 18)} レッスン</div>
      <div class="gbox"><div class="mock"><i class="h"></i><i></i><i style="width:70%"></i><i></i><i style="width:50%"></i></div>
        <div><small>ゴール</small><h2>自作ページを<br>スマホで開く</h2><p>Webサーバー構築 ・ 11問 ・ 約30分</p></div></div>
      <div class="bar"><i style="width:27%"></i></div><div class="pm"><span>3 / 11問</span><span>残り約20分</span></div></div>
    <div class="ck"><h3>やること</h3>
      ${steps.map((s) => `<div class="ci ${s.s || ""}"><span class="bx">${s.s === "done" ? ic("check", 14, 3.5) : ""}</span><b>${s.t}</b>${s.s === "now" ? `<span class="go">問4から ${play(10)}</span>` : `<small>${s.q[1] - s.q[0] + 1}問</small>`}</div>`).join("")}
      <div class="cmd"><h3>身につくコマンド</h3><div><span>apt install</span><span>systemctl</span><span>vim</span><span>curl</span><span>ip a</span></div></div>
    </div>
  </div>`,
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) for (const [name, html] of [["A-continue-hero", A], ["B-roadmap", B], ["C-compact-list", C], ["D-carousel", D], ["E-goal-first", E]]) {
  const htmlPath = join(here, `${name}.html`);
  writeFileSync(htmlPath, html);
  const png = join(outDir, `layout-${name}.png`);
  execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2",
    "--window-size=1440,1080", `--screenshot=${png}`, pathToFileURL(htmlPath).href], { stdio: "ignore" });
  console.log("wrote", png);
}
