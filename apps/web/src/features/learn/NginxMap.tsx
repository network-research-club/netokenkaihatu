import type { NginxObservedState } from '@server-assistant/shared';
import './NginxMap.css';
import { ZoomPanView } from './ZoomPanView';

const blue = '#94bfff';
const cyan = '#65e8ff';
const violet = '#c59cff';
const gold = '#ffd070';
const green = '#67f5ba';

// The tree is an example layout, not a listing of the learner's host.
const nodes = [
  ['/', 195, 24, 58, cyan],
  ['etc', 52, 75, 64, blue],
  ['home', 146, 75, 76, cyan],
  ['tmp', 241, 75, 64, cyan],
  ['var', 335, 75, 66, violet],
  ['nginx', 52, 126, 80, blue],
  ['lab', 146, 126, 64, green],
  ['log', 278, 126, 62, violet],
  ['www', 350, 126, 64, violet],
  ['nginx.conf', 54, 177, 100, gold],
  ['index.html', 161, 177, 100, gold],
  ['work', 252, 177, 68, cyan],
  ['html', 350, 177, 66, violet],
  ['index.html', 330, 228, 100, gold],
] as const;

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
export function NginxMap(state: NginxObservedState) {
  return (
    <ZoomPanView label="ファイルマップ。ボタンや2本指で拡大縮小・移動できます" className="nginx-map-frame" gridSize={18}>
      <NginxMapDrawing {...state} />
    </ZoomPanView>
  );
}

/** Only the serving path changes with nginx. Enabling at boot does not start it. */
function NginxMapDrawing({ active, enabled }: NginxObservedState) {
  const status = active === null ? '不明' : active ? '起動中' : '停止中';
  const boot = enabled === null ? '不明' : enabled ? '有効' : '無効';
  return (
    <svg
      className="nginx-map"
      viewBox="0 0 390 252"
      role="img"
      aria-live="polite"
      aria-label={`ファイル構成例。nginx は${status}、自動起動は${boot}。設定は /etc/nginx/nginx.conf、公開先は /var/www/html/index.html。`}
    >
      <g fontSize="12" fontWeight="600">
        <circle cx="18" cy="24" r="4" fill={active ? green : '#91a5be'} />
        <text x="28" y="28" fill={active ? green : '#b3c5dc'}>nginx {status}</text>
        <text x="374" y="28" textAnchor="end" fill={enabled ? green : '#b3c5dc'}>自動起動 {boot}</text>
        {enabled && <rect className="pulse" x="278" y="11" width="104" height="26" rx="10" fill="none" stroke={green} />}
      </g>
      <g fill="none" strokeWidth="1.5" strokeOpacity=".66">
        <path stroke={blue} d="M195 40 Q195 50 185 50 H60 Q52 50 52 58 V161" />
        <path stroke={cyan} d="M195 40 Q195 50 185 50 H154 Q146 50 146 58 V110 M195 40 Q195 50 205 50 H233 Q241 50 241 58 V59" />
        <path stroke={gold} d="M52 142V161 M146 142 Q146 152 154 152 Q161 152 161 161" />
        <path stroke={cyan} d="M146 142 Q146 152 154 152 H244 Q252 152 252 161" />
        <path stroke={violet} d="M335 91 Q335 101 325 101 H286 Q278 101 278 110" />
      </g>
      <path className="route-base" d={webPath} fill="none" stroke={active ? cyan : '#79699d'} strokeWidth="2" />
      {active && <path className="route" d={webPath} fill="none" stroke="#e2ffff" strokeWidth="3" strokeLinecap="round" />}
      {nodes.map(([name, x, y, width, color]) => {
        const live = active && (name === 'html' || (name === 'index.html' && y === 228));
        return (
          <g key={name + y} transform={`translate(${x - width / 2} ${y})`} color={color} className={live ? 'running' : undefined}>
            {live && <rect x="-4" y="-20" width={width + 8} height="40" rx="12" stroke={color} strokeOpacity=".58" fill="none" />}
            <rect y="-16" width={width} height="32" rx="9" fill="#0a192c" stroke={color} strokeOpacity={live ? 1 : 0.58} />
            <rect y="-16" width={width} height="32" rx="9" fill={color} fillOpacity={live ? 0.2 : 0.06} />
            <g transform="translate(8 0)">
              <Icon file={color === gold} root={name === '/'} />
            </g>
            <text x="29" y="4.5" fontSize={color === gold ? 11.5 : 13} fontWeight="bold" fontFamily="ui-monospace,Consolas,monospace" fill={live || color === gold ? color : '#e1efff'}>
              {name}
            </text>
            {name === 'lab' && <circle cx={width - 2} cy="-13" r="5" fill={green} stroke="#163f3c" strokeWidth="2" />}
          </g>
        );
      })}
    </svg>
  );
}
