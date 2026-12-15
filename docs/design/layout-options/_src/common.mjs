// 案ボード共通：アイコン・データ・CSS・スマホ枠
export const P = {
  server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
  user: '<circle cx="10" cy="8" r="4"/><path d="M3 21c0-4 3.5-6 7-6s7 2 7 6"/><path d="M16 6l2 2 4-4"/>',
  key: '<circle cx="8" cy="16" r="4"/><path d="M11 13l9-9M17 7l2.5 2.5"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7"/>',
  box: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  folder: '<path d="M3 6h6l2 2h10v11H3z"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9l3 3-3 3M13 15h4"/>',
  book: '<path d="M3 5h6a3 3 0 013 3v12a2 2 0 00-2-2H3z"/><path d="M21 5h-6a3 3 0 00-3 3v12a2 2 0 012-2h7z"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  chev: '<path d="M6 9l6 6 6-6"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  fire: '<path d="M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-9z"/>',
};
export const ic = (n, s = 22, w = 2) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${P[n]}</svg>`;
export const play = (s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z"/></svg>`;

/* ---------- data ---------- */
export const steps = [
  { t: "nginxをインストール", q: [1, 3], s: "done" },
  { t: "起動して自動起動にする", q: [4, 5], s: "now" },
  { t: "自作の index.html を置く", q: [6, 7] },
  { t: "サーバー内で開いて確認", q: [8, 9] },
  { t: "スマホのブラウザで開く", q: [10, 11] },
];
export const soon = [
  ["user", "ユーザーと権限"], ["key", "SSHで接続する"], ["shield", "ファイアウォール"],
  ["doc", "ログを読む"], ["box", "パッケージ管理"], ["folder", "ファイル操作"],
];

/* ---------- shared CSS ---------- */
export const css = `
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:"Noto Sans JP","Yu Gothic UI",sans-serif;background:#e9eef5;color:#0f172a;width:1440px;height:1080px;overflow:hidden;
  background-image:radial-gradient(#cfd8e3 1px,transparent 1px);background-size:24px 24px}
.board{display:flex;gap:28px;padding:40px 48px;height:100%}
.col{display:flex;flex-direction:column;gap:14px}
.cap{font-size:13px;letter-spacing:.18em;color:#475569;font-weight:600}
.cap b{color:#1d4ed8}
.phone{width:390px;height:844px;border-radius:52px;background:#0f172a;padding:10px;box-shadow:0 30px 60px -20px rgba(15,23,42,.35)}
.screen{width:100%;height:100%;border-radius:42px;overflow:hidden;background:#f7f9fc;display:flex;flex-direction:column;position:relative}
.status{height:40px;display:flex;justify-content:space-between;align-items:center;padding:6px 30px 0;font-size:14px;font-weight:600;flex:none}
.status i{display:inline-block;width:24px;height:11px;border:1.5px solid #0f172a;border-radius:3px;position:relative}
.status i:after{content:"";position:absolute;inset:1.5px;right:5px;background:#0f172a;border-radius:1px}
.body{flex:1;overflow:hidden;position:relative}
.nav{height:76px;flex:none;border-top:1px solid #e2e8f0;background:#fff;display:flex;justify-content:space-around;align-items:center;padding-bottom:8px}
.nav span{width:72px;height:46px;border-radius:14px;display:grid;place-items:center;color:#64748b}
.nav span.on{background:#dbe7fe;color:#1d4ed8}
.arrow{align-self:center;display:flex;flex-direction:column;align-items:center;gap:6px;color:#1d4ed8;font-size:12px;letter-spacing:.2em;font-weight:700;margin-top:40px}
.arrow svg{width:56px}
.notes{flex:1;padding:6px 4px 0 8px;display:flex;flex-direction:column;gap:18px}
.notes .kick{font-size:13px;letter-spacing:.2em;color:#1d4ed8;font-weight:700}
.notes h1{font-size:34px;line-height:1.25;font-weight:800}
.notes p.lead{font-size:15px;line-height:1.8;color:#334155}
.notes h3{font-size:12px;letter-spacing:.2em;color:#64748b;font-weight:700;margin-bottom:8px}
.notes ul{list-style:none;display:flex;flex-direction:column;gap:9px}
.notes li{font-size:14.5px;line-height:1.6;padding-left:18px;position:relative;color:#1e293b}
.notes li:before{content:"";position:absolute;left:0;top:8px;width:8px;height:8px;border-radius:2px;background:var(--dot,#1d4ed8)}
.notes .pro li{--dot:#04a33a}.notes .con li{--dot:#e11d48}
.notes .foot{margin-top:auto;font-size:12px;letter-spacing:.18em;color:#94a3b8}
.btn{background:#04a33a;color:#fff;border-radius:14px;height:52px;display:flex;align-items:center;justify-content:center;gap:10px;font-size:18px;font-weight:700;box-shadow:0 4px 0 #037a2c}
.bar{height:8px;border-radius:8px;background:#e2e8f0;overflow:hidden}.bar>i{display:block;height:100%;background:#1d4ed8;border-radius:8px}
.pill{font-size:11.5px;font-weight:700;padding:3px 9px;border-radius:999px;background:#e2e8f0;color:#475569;white-space:nowrap}
`;

export const nav = (on = 1) =>
  `<div class="nav">${["book", "list", "person"].map((n, i) => `<span class="${i === on ? "on" : ""}">${ic(n, 26)}</span>`).join("")}</div>`;
export const phone = (inner, extra = "") =>
  `<div class="phone"><div class="screen"><div class="status"><span>9:41</span><i></i></div>${inner}${extra}${nav()}</div></div>`;
export const arrowSvg = `<svg viewBox="0 0 56 14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M2 7h50M45 2l6 5-6 5"/></svg>`;

export const ring = (pct, size, stroke, col = "#1d4ed8", bg = "#e2e8f0") => {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return `<svg width="${size}" height="${size}" style="position:absolute;inset:0;transform:rotate(-90deg)"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${bg}" stroke-width="${stroke}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${col}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c * pct} ${c}"/></svg>`;
};
