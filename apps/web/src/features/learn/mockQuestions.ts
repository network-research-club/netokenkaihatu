// 模擬演習（ログインせずに開く練習）の「Webサーバー構築」の問。Ubuntu 24.04 の実際の動きを正とする。
// 実機演習（ログイン時）は questions.ts の問を使う。

import { initialShell, replay, type ShellState } from './mockShell';
import type { QuestionDef, Token, TokenKind } from './questions';

const token = (label: string, kind: TokenKind): Token => ({ label, kind });
const sudo = token('sudo', 'base');
const systemctl = token('systemctl', 'command');
const nginx = token('nginx', 'target');
const apache2 = token('apache2', 'target');
const now = token('--now', 'option');

interface MockQuestion {
  title: string;
  mission: string;
  hint: string;
  initialTokens: Token[];
  palette: Token[];
  isSolved: (state: ShellState) => boolean;
  /** 次の問の始まりの状態を作るときに使う、正解のコマンド */
  solution: string[];
}

const PAGE = '<h1>Hello from my server!</h1>';

const webServer: MockQuestion[] = [
  {
    title: 'aptを更新しよう',
    mission: 'ソフトを入れる前に、Ubuntu が知っているパッケージの一覧を最新にしよう。',
    hint: 'パッケージを管理するのは apt です。一覧の更新は update。システムを変える操作なので sudo が要ります。',
    initialTokens: [sudo],
    palette: [token('apt', 'command'), token('update', 'action'), token('upgrade', 'action'), token('install', 'action')],
    isSolved: (state) => state.seen.includes('apt-update'),
    solution: ['sudo apt update'],
  },
  {
    title: 'nginxをインストールしよう',
    mission: 'Webサーバーのソフト nginx をインストールしよう。途中の「続けますか？」には、自動で「はい」と答えるようにしよう。',
    hint: 'apt install に、入れたいパッケージの名前を続けます。-y を付けると確認に「はい」と答えます。',
    initialTokens: [sudo],
    palette: [token('apt', 'command'), token('install', 'action'), token('update', 'action'), nginx, apache2, token('-y', 'option')],
    isSolved: (state) => state.nginxInstalled,
    solution: ['sudo apt install -y nginx'],
  },
  {
    title: 'nginxの状態を見よう',
    mission: 'Ubuntu では、nginx はインストールした時点で動き出し、自動起動にもなっています。本当にそうなっているか、状態を表示して確かめよう。',
    hint: 'systemctl status でサービスの状態が見られます。Active が「今動いているか」、Loaded の行の enabled が「自動起動か」です。見るだけなので sudo は要りません。',
    initialTokens: [systemctl],
    palette: [token('status', 'action'), token('start', 'action'), nginx, apache2],
    isSolved: (state) => state.seen.includes('status'),
    solution: ['systemctl status nginx'],
  },
  {
    title: '練習のために止めよう',
    mission: '起動の練習をするために、nginx を止めて、自動起動も切っておこう。1回のコマンドで両方やってみよう。',
    hint: '自動起動を切るのは disable です。--now を付けると、今動いているものも一緒に止めます。',
    initialTokens: [sudo, systemctl],
    palette: [token('stop', 'action'), token('disable', 'action'), token('enable', 'action'), token('start', 'action'), now, nginx],
    isSolved: (state) => state.nginxInstalled && !state.active && !state.enabled,
    solution: ['sudo systemctl disable --now nginx'],
  },
  {
    title: '起動して自動起動にしよう',
    mission: 'nginx を起動して、サーバーを再起動しても自動で立ち上がるようにしよう。',
    hint: '起動は start、自動起動は enable です。enable に --now を付けると、両方を一度に行えます。',
    initialTokens: [sudo, systemctl],
    palette: [token('start', 'action'), token('enable', 'action'), token('stop', 'action'), token('restart', 'action'), now, nginx, apache2],
    isSolved: (state) => state.active && state.enabled,
    solution: ['sudo systemctl enable --now nginx'],
  },
  {
    title: '動作と自動起動を確かめよう',
    mission: '「今動いているか」と「次の起動でも立ち上がるか」を、別々のコマンドで1つずつ確かめよう。',
    hint: '今動いているかは is-active、自動起動かは is-enabled で分かります。両方を実行しましょう。',
    initialTokens: [systemctl],
    palette: [token('is-active', 'action'), token('is-enabled', 'action'), token('status', 'action'), nginx],
    isSolved: (state) => state.seen.includes('is-active') && state.seen.includes('is-enabled'),
    solution: ['systemctl is-active nginx', 'systemctl is-enabled nginx'],
  },
  {
    title: '自作のページを置こう',
    mission: 'nginx の公開フォルダ /var/www/html に、自分のページ index.html を作ろう。',
    hint: 'echo で文字を出し、| で sudo tee に渡すと、管理者の権限でファイルに書けます。「>」で書こうとすると、権限が足りずに失敗します。',
    initialTokens: [token('echo', 'command')],
    palette: [token(`'${PAGE}'`, 'target'), token('|', 'option'), sudo, token('tee', 'command'), token('>', 'option'), token('/var/www/html/index.html', 'target')],
    isSolved: (state) => Boolean(state.files['/var/www/html/index.html']?.trim()),
    solution: [`echo '${PAGE}' | sudo tee /var/www/html/index.html`],
  },
  {
    title: 'curlで確認しよう',
    mission: 'サーバーの中から自分のサーバーにアクセスして、作ったページが返ってくるか確かめよう。',
    hint: 'curl に、自分自身を指す localhost を渡します。',
    initialTokens: [token('curl', 'command')],
    palette: [token('localhost', 'target'), token('-I', 'option'), token('example.com', 'target')],
    isSolved: (state) => state.seen.includes('curl'),
    solution: ['curl localhost'],
  },
  {
    title: 'ステータスコードを読もう',
    mission: 'ページの中身ではなく、返事の見出し（ヘッダー）だけを表示して、「200 OK」が返っているか確かめよう。',
    hint: 'curl に -I を付けると、ヘッダーだけが表示されます。',
    initialTokens: [token('curl', 'command')],
    palette: [token('-I', 'option'), token('localhost', 'target'), token('-s', 'option')],
    isSolved: (state) => state.seen.includes('curl-head'),
    solution: ['curl -I localhost'],
  },
  {
    title: 'IPアドレスを調べよう',
    mission: 'スマホからこのサーバーを開くために、サーバーの IP アドレスを調べよう。',
    hint: 'hostname -I で、IP アドレスだけを表示できます（ip a でも調べられますが、表示が多めです）。',
    initialTokens: [],
    palette: [token('hostname', 'command'), token('-I', 'option'), token('ip', 'command'), token('a', 'action')],
    isSolved: (state) => state.seen.includes('address'),
    solution: ['hostname -I'],
  },
  {
    title: 'スマホで開こう',
    mission: 'スマホのブラウザで http://192.168.56.10/ を開くと、自分のページが表示されます。模擬演習では、ボタンで完了にします。',
    hint: 'スマホとサーバーが同じネットワークにいる必要があります。',
    initialTokens: [],
    palette: [],
    isSolved: () => false,
    solution: [],
  },
];

/** 問 number（1から）を始めるときの状態。前の問までの正解を実行し終えたところから始める */
function stateBefore(number: number): ShellState {
  return number <= 1 ? initialShell : replay(webServer.slice(0, number - 1).flatMap((question) => question.solution));
}

export function getMockQuestion(lessonId: string, number: number): QuestionDef | undefined {
  const question = lessonId === 'web-server' ? webServer[number - 1] : undefined;
  if (!question) return undefined;
  const initial = stateBefore(number);
  return {
    title: question.title,
    mission: question.mission,
    hint: question.hint,
    initialTokens: question.initialTokens,
    palette: question.palette,
    initialLog: number > 1 ? [{ text: `（問${number - 1}までの操作は済んでいます。help で使えるコマンドの一覧）`, tone: 'muted' }] : [{ text: '（help で使えるコマンドの一覧）', tone: 'muted' }],
    initialState: { active: initial.active, enabled: initial.enabled, checkedEnabled: false },
    isSolved: () => false,
    shell: { initial, isSolved: question.isSolved },
  };
}
