// 画面モック用の仮データ。レッスン名・問題数・進捗はすべて配置確認用の仮のもの。

export type LessonIconName = 'server' | 'user' | 'key' | 'shield' | 'file' | 'package' | 'folder' | 'activity';
export type LessonTheme = 'blue' | 'green' | 'amber' | 'rose' | 'violet' | 'slate';

export interface Milestone {
  title: string;
  /** この到達点に含まれる問の数 */
  questionCount: number;
}

export interface LessonMock {
  id: string;
  title: string;
  goal: string;
  icon: LessonIconName;
  theme: LessonTheme;
  minutes: number;
  recommended: boolean;
  /** 準備中のレッスン。一覧には出すが、押しても開かない */
  comingSoon?: boolean;
  /** 解き終えた問の数（0 = 未挑戦、全問 = 完了） */
  solvedCount: number;
  milestones: Milestone[];
  /** 問1から順の問。詳細画面の問リストと、クリアした問のコマンド履歴に使う。足りない分は「問N」と表示する */
  questions: QuestionInfo[];
}

export interface QuestionInfo {
  title: string;
  /** 詳細画面の履歴に出す、その問の代表コマンド（1問1行） */
  command: string;
}

/** 実機演習（ログイン時）の「Webサーバー構築」の構成。実機側（判定・ワーカー・DB）はこの11問で作られている */
export const liveWebServerOutline: Pick<LessonMock, 'milestones' | 'questions'> = {
  milestones: [
    { title: 'nginxをインストール', questionCount: 3 },
    { title: '起動して自動起動にする', questionCount: 2 },
    { title: '自作の index.html を置く', questionCount: 2 },
    { title: 'サーバー内で開いて確認', questionCount: 2 },
    { title: 'スマホのブラウザで開く', questionCount: 2 },
  ],
  questions: [
    { title: 'aptを更新しよう', command: 'sudo apt update' },
    { title: 'nginxをインストールしよう', command: 'sudo apt install -y nginx' },
    { title: 'バージョンを確認しよう', command: 'nginx -v' },
    { title: 'nginxを起動しよう', command: 'sudo systemctl enable --now nginx' },
    { title: '自動起動を確かめよう', command: 'systemctl is-enabled nginx' },
    { title: 'index.htmlを作ろう', command: 'nano index.html' },
    { title: '公開フォルダに置こう', command: 'sudo cp index.html /var/www/html/' },
    { title: 'curlで確認しよう', command: 'curl localhost' },
    { title: 'ステータスコードを読もう', command: 'curl -I localhost' },
    { title: 'IPアドレスを調べよう', command: 'ip a' },
    { title: 'スマホで開こう', command: '# http://<IPアドレス>/ をスマホで開く' },
  ],
};

export const lessons: LessonMock[] = [
  {
    id: 'web-server',
    title: 'Webサーバー構築',
    goal: '自作ページをスマホで開く',
    icon: 'server',
    theme: 'blue',
    minutes: 30,
    recommended: true,
    solvedCount: 0,
    // 模擬演習の構成（Ubuntu の実際の動きを正とした修正版）。実機演習は下の liveWebServerOutline を使う
    milestones: [
      { title: 'インストールして状態を見る', questionCount: 3 },
      { title: '止める・起動する・確かめる', questionCount: 3 },
      { title: '自作のページを置く', questionCount: 1 },
      { title: 'サーバー内で開いて確認', questionCount: 2 },
      { title: 'スマホのブラウザで開く', questionCount: 2 },
    ],
    questions: [
      { title: 'aptを更新しよう', command: 'sudo apt update' },
      { title: 'nginxをインストールしよう', command: 'sudo apt install -y nginx' },
      { title: 'nginxの状態を見よう', command: 'systemctl status nginx' },
      { title: '練習のために止めよう', command: 'sudo systemctl disable --now nginx' },
      { title: '起動して自動起動にしよう', command: 'sudo systemctl enable --now nginx' },
      { title: '動作と自動起動を確かめよう', command: 'systemctl is-active nginx / is-enabled nginx' },
      { title: '自作のページを置こう', command: "echo '<h1>…</h1>' | sudo tee /var/www/html/index.html" },
      { title: 'curlで確認しよう', command: 'curl localhost' },
      { title: 'ステータスコードを読もう', command: 'curl -I localhost' },
      { title: 'IPアドレスを調べよう', command: 'hostname -I' },
      { title: 'スマホで開こう', command: '# http://<IPアドレス>/ をスマホで開く' },
    ],
  },
  {
    id: 'users',
    title: 'ユーザーと権限',
    goal: '作業用ユーザーで安全に操作する',
    icon: 'user',
    theme: 'green',
    minutes: 20,
    recommended: false,
    comingSoon: true,
    solvedCount: 0,
    milestones: [
      { title: 'ユーザーを作る', questionCount: 3 },
      { title: 'sudo を使えるようにする', questionCount: 3 },
      { title: 'ファイルの権限を変える', questionCount: 2 },
    ],
    questions: [{ title: 'ユーザーを追加しよう', command: '' }],
  },
  {
    id: 'ssh',
    title: 'SSHで接続する',
    goal: '鍵を使ってサーバーへログインする',
    icon: 'key',
    theme: 'amber',
    minutes: 15,
    recommended: false,
    comingSoon: true,
    solvedCount: 0,
    milestones: [
      { title: '鍵を作る', questionCount: 2 },
      { title: '公開鍵を登録する', questionCount: 2 },
      { title: '鍵でログインする', questionCount: 2 },
    ],
    questions: [{ title: '鍵ペアを作ろう', command: '' }],
  },
  {
    id: 'firewall',
    title: 'ファイアウォール',
    goal: '必要なポートだけを開ける',
    icon: 'shield',
    theme: 'rose',
    minutes: 20,
    recommended: false,
    comingSoon: true,
    solvedCount: 0,
    milestones: [
      { title: 'ufw を有効にする', questionCount: 3 },
      { title: 'ポートを開ける', questionCount: 2 },
      { title: '外から確認する', questionCount: 2 },
    ],
    questions: [{ title: 'ufw の状態を見よう', command: '' }],
  },
  {
    id: 'logs',
    title: 'ログを読む',
    goal: 'エラーの原因をログから探す',
    icon: 'file',
    theme: 'violet',
    minutes: 15,
    recommended: false,
    comingSoon: true,
    solvedCount: 0,
    milestones: [
      { title: 'ログの場所を知る', questionCount: 2 },
      { title: '新しいログを追いかける', questionCount: 2 },
      { title: 'エラーを探す', questionCount: 1 },
    ],
    questions: [{ title: 'ログを表示しよう', command: '' }],
  },
  {
    id: 'packages',
    title: 'パッケージ管理',
    goal: 'aptでソフトを入れ替える',
    icon: 'package',
    theme: 'slate',
    minutes: 15,
    recommended: false,
    comingSoon: true,
    solvedCount: 0,
    milestones: [
      { title: '一覧を更新する', questionCount: 2 },
      { title: 'インストールと削除', questionCount: 3 },
    ],
    questions: [],
  },
  {
    id: 'files',
    title: 'ファイル操作',
    goal: 'ディレクトリを自由に移動する',
    icon: 'folder',
    theme: 'slate',
    minutes: 15,
    recommended: false,
    comingSoon: true,
    solvedCount: 0,
    milestones: [
      { title: '場所を確かめる', questionCount: 3 },
      { title: '作る・消す', questionCount: 3 },
    ],
    questions: [],
  },
  {
    id: 'processes',
    title: 'プロセスを見る',
    goal: '動いているプログラムを確かめる',
    icon: 'activity',
    theme: 'slate',
    minutes: 10,
    recommended: false,
    comingSoon: true,
    solvedCount: 0,
    milestones: [
      { title: '一覧を見る', questionCount: 2 },
      { title: '止める', questionCount: 2 },
    ],
    questions: [],
  },
];

export function totalQuestions(lesson: LessonMock): number {
  return lesson.milestones.reduce((sum, milestone) => sum + milestone.questionCount, 0);
}

/** 問の番号（1始まり）からタイトルを返す */
export function questionTitle(lesson: LessonMock, number: number): string {
  return lesson.questions[number - 1]?.title ?? `問${number}`;
}

export type LessonSection = 'in_progress' | 'recommended' | 'not_started' | 'completed';

/** 進み具合を優先して振り分ける。「おすすめ」には未挑戦のおすすめだけを出す。準備中は「未挑戦」に入れる。 */
export function sectionOf(lesson: LessonMock): LessonSection {
  if (lesson.comingSoon) return 'not_started';
  const total = totalQuestions(lesson);
  if (lesson.solvedCount >= total) return 'completed';
  if (lesson.solvedCount > 0) return 'in_progress';
  return lesson.recommended ? 'recommended' : 'not_started';
}
