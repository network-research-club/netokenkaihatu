import type { NginxObservedState, PracticeFileState } from '@server-assistant/shared';
import './NginxMap.css';
import { ZoomPanView } from './ZoomPanView';

const blue = '#94bfff';
const cyan = '#65e8ff';
const violet = '#c59cff';
const gold = '#ffd070';
const green = '#67f5ba';

const nodes = [
  ['/', 195, 24, 58, cyan],
  ['etc', 52, 75, 64, blue],
  ['home', 146, 75, 76, cyan],
  ['var', 335, 75, 66, violet],
  ['nginx', 52, 126, 80, blue, undefined, 'nginxConfig'],
  ['sa-worker', 146, 126, 94, green],
  ['log', 278, 126, 62, violet],
  ['www', 350, 126, 64, violet, undefined, 'publishedPage'],
  ['nginx.conf', 54, 177, 100, gold, 'nginxConfig'],
  ['下書き', 161, 177, 100, gold, 'draftPage'],
  ['html', 350, 177, 66, violet, undefined, 'publishedPage'],
  ['index.html', 330, 228, 100, gold, 'publishedPage'],
] as const;

const filePaths = {
  nginxConfig: '/etc/nginx/nginx.conf',
  draftPage: '/home/sa-worker/.server-assistant-index.html',
  publishedPage: '/var/www/html/index.html',
};

function fileLabel(file: keyof PracticeFileState, present: boolean | null | undefined) {
  if (present == null) return '未確認';
  if (file === 'draftPage') return present ? '保存済み' : '未保存';
  if (file === 'publishedPage') return present ? '公開済み' : '未公開';
  return present ? 'あり' : 'なし';
}

type MapProps = NginxObservedState & { live: boolean; files: PracticeFileState | undefined };

const webPath = 'M195 40 V43 Q195 50 203 50 H327 Q335 50 335 58 V91 Q335 101 343 101 Q350 101 350 110 V193 Q350 202 340 202 H338 Q330 202 330 212';

function Icon({ file, root }: { file: boolean; root: boolean }) {
  return (
    <g stroke="currentColor" fill="none" strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round">
      {root ? (
        <path d="M0 -7H16V-1H0Z M0 1H16V7H0Z M12 -4h1 M12 4h1" />
      ) : file ? (
        <path d="M2 -7h7l4 4V7H2Z M9 -7v4h4 M5 0h5 M5 3h3" />
      ) : (
        <path d="M0 -6h6l2 2h8V6H0Z M0 -1h16" />
      )}
    </g>
  );
}

/** 拡大縮小・移動できるファイルマップ */
export function NginxMap(state: MapProps) {
  return (
    <ZoomPanView label="ファイルマップ。ボタンや2本指で拡大縮小・移動できます" className="nginx-map-frame" gridSize={18}>
      <NginxMapDrawing {...state} />
    </ZoomPanView>
  );
}

function NginxMapDrawing({ active, enabled, live, files }: MapProps) {
  const visibleFiles = {
    nginxConfig: !live || files?.nginxConfig === true,
    draftPage: !live || files?.draftPage === true,
    publishedPage: !live || files?.publishedPage === true,
  };
  const showNginxStatus = visibleFiles.nginxConfig || active === true || enabled === true;
  const status = active === null ? '不明' : active ? '起動中' : '停止中';
  const boot = enabled === null ? '不明' : enabled ? '有効' : '無効';
  const serving = active === true && visibleFiles.publishedPage;
  const nginxSummary = showNginxStatus ? ` nginx は${status}、自動起動は${boot}。` : '';
  const fileSummary = live
    ? ` 設定ファイル ${fileLabel('nginxConfig', files?.nginxConfig)}、下書き ${fileLabel('draftPage', files?.draftPage)}、公開ページ ${fileLabel('publishedPage', files?.publishedPage)}。`
    : '';
  return (
    <svg
      className="nginx-map"
      viewBox="0 0 390 252"
      role="img"
      aria-live="polite"
      aria-label={`演習のファイルマップ。${nginxSummary}${fileSummary}`}
    >
      {showNginxStatus && <g fontSize="12" fontWeight="600">
        <circle cx="18" cy="24" r="4" fill={active ? green : '#91a5be'} />
        <text x="28" y="28" fill={active ? green : '#b3c5dc'}>nginx {status}</text>
        <text x="374" y="28" textAnchor="end" fill={enabled ? green : '#b3c5dc'}>自動起動 {boot}</text>
        {enabled && <rect className="pulse" x="278" y="11" width="104" height="26" rx="10" fill="none" stroke={green} />}
      </g>}
      <g fill="none" strokeWidth="1.5" strokeOpacity=".66">
        <path stroke={blue} d="M195 40 Q195 50 185 50 H60 Q52 50 52 58 V59" />
        <path stroke={cyan} d="M195 40 Q195 50 185 50 H154 Q146 50 146 58 V110" />
        <path stroke={violet} d="M195 40 V43 Q195 50 203 50 H327 Q335 50 335 58 V59" />
        <path stroke={violet} d="M335 91 Q335 101 325 101 H286 Q278 101 278 110" />
        {visibleFiles.nginxConfig && <>
          <path stroke={blue} d="M52 91V110" />
          <path stroke={gold} d="M52 142V161" />
        </>}
        {visibleFiles.draftPage && <path stroke={gold} d="M146 142 Q146 152 154 152 Q161 152 161 161" />}
      </g>
      {visibleFiles.publishedPage && <path className="route-base" d={webPath} fill="none" stroke={serving ? cyan : '#79699d'} strokeWidth="2" />}
      {serving && <path className="route" d={webPath} fill="none" stroke="#e2ffff" strokeWidth="3" strokeLinecap="round" />}
      {nodes.map(([name, x, y, width, color, file, branch]) => {
        const required = branch ?? file;
        if (required && !visibleFiles[required]) return null;
        const label = live && file ? fileLabel(file, true) : '';
        const highlighted = serving && (name === 'html' || file === 'publishedPage');
        return (
          <g key={name + y} transform={`translate(${x - width / 2} ${y})`} color={color} className={highlighted ? 'running' : undefined}>
            {file && <title>{filePaths[file]}</title>}
            {highlighted && <rect x="-4" y="-20" width={width + 8} height="40" rx="12" stroke={color} strokeOpacity=".58" fill="none" />}
            <rect y="-16" width={width} height="32" rx="9" fill="#0a192c" stroke={color} strokeOpacity={highlighted ? 1 : 0.58} />
            <rect y="-16" width={width} height="32" rx="9" fill={color} fillOpacity={highlighted ? 0.2 : 0.06} />
            <g transform="translate(8 0)">
              <Icon file={color === gold} root={name === '/'} />
            </g>
            <text x="29" y={label ? -2 : 4.5} fontSize={color === gold ? 11.5 : 13} fontWeight="bold" fontFamily="ui-monospace,Consolas,monospace" fill={highlighted || color === gold ? color : '#e1efff'}>
              {name}
            </text>
            {label && <text x="29" y="10" fontSize="10" fill={green}>{label}</text>}
          </g>
        );
      })}
    </svg>
  );
}
