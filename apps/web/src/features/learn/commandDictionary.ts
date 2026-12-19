// コマンド辞書の中身。レッスン（模擬演習・実機演習）と、ログイン画面の演出で使うコマンドを載せる。

export type DictionaryCategory = 'basic' | 'file' | 'package' | 'service' | 'network' | 'account' | 'symbol';

export const dictionaryCategories: { id: DictionaryCategory; label: string }[] = [
  { id: 'basic', label: '基本' },
  { id: 'file', label: 'ファイル' },
  { id: 'package', label: 'パッケージ' },
  { id: 'service', label: 'サービス' },
  { id: 'network', label: 'ネットワーク' },
  { id: 'account', label: 'ログイン・ユーザー' },
  { id: 'symbol', label: '記号・キー' },
];

export interface DictionaryExample {
  command: string;
  meaning: string;
}

export interface DictionaryEntry {
  /** 見出し。コマンド名や記号 */
  name: string;
  /** 読み方・正式名など */
  reading?: string;
  category: DictionaryCategory;
  summary: string;
  examples: DictionaryExample[];
  /** 間違えやすいところ・補足 */
  note?: string;
  /** どこで使うか */
  usedIn: string[];
}

const WEB = 'Webサーバー構築';

export const dictionary: DictionaryEntry[] = [
  // ---- 基本 ----
  {
    name: 'sudo',
    reading: 'スードゥ（superuser do）',
    category: 'basic',
    summary: '続けて書いたコマンドを、管理者（root）の権限で実行する。',
    examples: [
      { command: 'sudo apt update', meaning: '管理者として apt update を実行する' },
      { command: 'sudo systemctl start nginx', meaning: '管理者として nginx を起動する' },
    ],
    note: 'ソフトを入れる・サービスを操作する・/var や /etc に書き込む、といったシステムを変える操作で必要。状態を見るだけなら要らない。',
    usedIn: [`${WEB} 問1・2・4・5・7`],
  },
  {
    name: 'help',
    category: 'basic',
    summary: 'シェルの組み込みコマンドの説明を表示する。練習画面では、使えるコマンドの一覧を出す。',
    examples: [{ command: 'help', meaning: '練習画面で使えるコマンドの一覧' }],
    usedIn: ['模擬演習の練習画面'],
  },
  {
    name: 'clear',
    category: 'basic',
    summary: 'ターミナルの表示を消して、画面をきれいにする。',
    examples: [{ command: 'clear', meaning: 'これまでの表示を消す' }],
    note: '消えるのは表示だけで、ファイルやサービスの状態は変わらない。',
    usedIn: ['模擬演習の練習画面', 'ログイン画面の切り替え'],
  },
  {
    name: 'whoami',
    reading: 'フーアムアイ（who am I）',
    category: 'basic',
    summary: '今ログインしているユーザーの名前を表示する。',
    examples: [
      { command: 'whoami', meaning: '自分のユーザー名（例：learner）' },
      { command: 'sudo whoami', meaning: 'sudo を付けると root になる' },
    ],
    usedIn: ['模擬演習の練習画面'],
  },
  {
    name: 'date',
    category: 'basic',
    summary: '今の日付と時刻を表示する。',
    examples: [{ command: 'date', meaning: 'サーバーの現在時刻' }],
    usedIn: ['模擬演習の練習画面'],
  },

  // ---- ファイル ----
  {
    name: 'pwd',
    reading: 'print working directory',
    category: 'file',
    summary: '今いるフォルダ（ディレクトリ）の場所を表示する。',
    examples: [{ command: 'pwd', meaning: '例：/home/learner' }],
    usedIn: ['模擬演習の練習画面'],
  },
  {
    name: 'ls',
    reading: 'list',
    category: 'file',
    summary: 'フォルダの中にあるファイルやフォルダの一覧を表示する。',
    examples: [
      { command: 'ls', meaning: '今いるフォルダの中身' },
      { command: 'ls -la', meaning: '隠しファイルも含めて、権限や大きさの詳しい一覧' },
      { command: 'ls /var/www/html', meaning: 'nginx の公開フォルダの中身' },
    ],
    note: '-l は詳しく、-a は「.」で始まる隠しファイルも表示する。',
    usedIn: ['模擬演習の練習画面'],
  },
  {
    name: 'cd',
    reading: 'change directory',
    category: 'file',
    summary: '別のフォルダへ移動する。',
    examples: [
      { command: 'cd /var/www/html', meaning: '公開フォルダへ移動' },
      { command: 'cd ..', meaning: '1つ上のフォルダへ' },
      { command: 'cd', meaning: '自分のホーム（~）へ戻る' },
    ],
    note: '「~」は自分のホームフォルダ、「..」は1つ上、「.」は今いるフォルダを表す。',
    usedIn: ['模擬演習の練習画面'],
  },
  {
    name: 'cat',
    reading: 'concatenate',
    category: 'file',
    summary: 'ファイルの中身を表示する。',
    examples: [
      { command: 'cat /var/www/html/index.html', meaning: '自作ページの中身を見る' },
      { command: 'cat /etc/os-release', meaning: 'Ubuntu のバージョンを見る' },
    ],
    usedIn: ['模擬演習の練習画面'],
  },
  {
    name: 'mkdir',
    reading: 'make directory',
    category: 'file',
    summary: '新しいフォルダを作る。',
    examples: [
      { command: 'mkdir work', meaning: 'work フォルダを作る' },
      { command: 'mkdir -p a/b/c', meaning: '途中のフォルダもまとめて作る' },
    ],
    usedIn: ['模擬演習の練習画面'],
  },
  {
    name: 'touch',
    category: 'file',
    summary: '空のファイルを作る（あれば更新日時だけ変える）。',
    examples: [{ command: 'touch memo.txt', meaning: '空の memo.txt を作る' }],
    usedIn: ['模擬演習の練習画面'],
  },
  {
    name: 'rm',
    reading: 'remove',
    category: 'file',
    summary: 'ファイルを削除する。',
    examples: [{ command: 'rm memo.txt', meaning: 'memo.txt を消す' }],
    note: 'ゴミ箱には入らず、元に戻せない。消す前に ls で確かめる。',
    usedIn: ['模擬演習の練習画面'],
  },
  {
    name: 'cp',
    reading: 'copy',
    category: 'file',
    summary: 'ファイルをコピーする。',
    examples: [{ command: 'sudo cp index.html /var/www/html/', meaning: '作ったページを公開フォルダへコピー' }],
    note: 'コピー先が /var/www/html のような管理者のフォルダなら sudo が要る。',
    usedIn: [`${WEB} 問7（実機演習）`],
  },
  {
    name: 'nano',
    category: 'file',
    summary: '画面の中で文字を書き換えられる、かんたんなテキストエディタ。',
    examples: [{ command: 'nano index.html', meaning: 'index.html を開いて編集する' }],
    note: '保存は Ctrl+O、終了は Ctrl+X。',
    usedIn: [`${WEB} 問6（実機演習）`],
  },
  {
    name: 'echo',
    category: 'file',
    summary: '書いた文字をそのまま表示する。| や > と組み合わせてファイルに書き込むのにも使う。',
    examples: [
      { command: "echo 'hello'", meaning: 'hello と表示する' },
      { command: "echo '<h1>Hi</h1>' | sudo tee /var/www/html/index.html", meaning: 'ページを公開フォルダに書き込む' },
    ],
    usedIn: [`${WEB} 問7（模擬演習）`],
  },
  {
    name: 'tee',
    category: 'file',
    summary: '受け取った文字を、画面に出しつつファイルにも書き込む。',
    examples: [
      { command: "echo 'Hi' | sudo tee /var/www/html/index.html", meaning: '管理者の権限でファイルに書く' },
      { command: "echo 'more' | sudo tee -a memo.txt", meaning: '-a で末尾に書き足す' },
    ],
    note: '「sudo echo … > ファイル」は、書き込みが自分の権限のままなので失敗する。管理者のフォルダに書くときは「| sudo tee」を使う。',
    usedIn: [`${WEB} 問7（模擬演習）`],
  },

  // ---- パッケージ ----
  {
    name: 'apt',
    reading: 'アプト（Advanced Package Tool）',
    category: 'package',
    summary: 'Ubuntu でソフト（パッケージ）を入れたり、更新したりする。',
    examples: [
      { command: 'sudo apt update', meaning: '入れられるパッケージの一覧を最新にする' },
      { command: 'sudo apt install -y nginx', meaning: 'nginx をインストールする（確認に自動で「はい」）' },
      { command: 'sudo apt upgrade', meaning: '入っているパッケージを新しくする' },
    ],
    note: 'update は「一覧の更新」だけで、ソフト自体は新しくならない。新しくするのは upgrade。apt-get も同じように使える。',
    usedIn: [`${WEB} 問1・2`],
  },

  // ---- サービス ----
  {
    name: 'systemctl',
    reading: 'システムコントロール',
    category: 'service',
    summary: 'サービス（裏で動き続けるプログラム）を起動・停止したり、自動起動を設定したりする。',
    examples: [
      { command: 'sudo systemctl start nginx', meaning: '今すぐ起動する' },
      { command: 'sudo systemctl stop nginx', meaning: '今すぐ止める' },
      { command: 'sudo systemctl restart nginx', meaning: '止めてから起動し直す' },
      { command: 'sudo systemctl enable nginx', meaning: '次にサーバーを起動したとき、自動で立ち上がるようにする' },
      { command: 'sudo systemctl enable --now nginx', meaning: '自動起動にして、今すぐ起動もする' },
      { command: 'sudo systemctl disable --now nginx', meaning: '自動起動を切って、今すぐ止める' },
      { command: 'systemctl status nginx', meaning: '状態をまとめて見る（Active と enabled）' },
      { command: 'systemctl is-active nginx', meaning: '今動いているか（active / inactive）' },
      { command: 'systemctl is-enabled nginx', meaning: '自動起動か（enabled / disabled）' },
    ],
    note: 'start は「今だけ」、enable は「次の起動から」。両方したいときは enable --now。見るだけ（status・is-active・is-enabled）なら sudo は要らない。',
    usedIn: [`${WEB} 問3〜6`],
  },
  {
    name: 'nginx',
    reading: 'エンジンエックス',
    category: 'service',
    summary: 'Webサーバーのソフト。ブラウザからの要求に、ページを返す。',
    examples: [
      { command: 'nginx -v', meaning: 'バージョンを表示する' },
      { command: 'sudo nginx -t', meaning: '設定ファイルに書き間違いがないか確かめる' },
    ],
    note: 'Ubuntu では、インストールした時点で起動し、自動起動にもなっている。ページは /var/www/html に置く。',
    usedIn: [`${WEB} 問3（実機演習）`, '模擬演習の練習画面'],
  },

  // ---- ネットワーク ----
  {
    name: 'curl',
    reading: 'カール',
    category: 'network',
    summary: 'URL にアクセスして、返ってきた中身を表示する。ブラウザの代わりに、ターミナルでページを確かめられる。',
    examples: [
      { command: 'curl localhost', meaning: '自分のサーバーのページを取ってくる' },
      { command: 'curl -I localhost', meaning: '中身ではなく、返事の見出し（ヘッダー）だけを見る' },
      { command: 'curl -i localhost', meaning: 'ヘッダーと中身の両方を見る' },
    ],
    note: 'ヘッダーの1行目の「200 OK」は成功。「Couldn\'t connect to server」なら、Webサーバーが止まっている。',
    usedIn: [`${WEB} 問8・9`],
  },
  {
    name: 'hostname',
    category: 'network',
    summary: 'サーバーの名前を表示する。-I を付けると IP アドレスだけを表示する。',
    examples: [
      { command: 'hostname', meaning: 'サーバーの名前' },
      { command: 'hostname -I', meaning: 'サーバーの IP アドレス' },
    ],
    usedIn: [`${WEB} 問10（模擬演習）`],
  },
  {
    name: 'ip',
    category: 'network',
    summary: 'ネットワークの設定を表示・変更する。',
    examples: [{ command: 'ip a', meaning: 'ネットワークの口ごとに IP アドレスを詳しく表示する（ip addr と同じ）' }],
    note: '「inet」の後ろが IP アドレス。127.0.0.1 は自分自身を指す特別なアドレス。',
    usedIn: [`${WEB} 問10`],
  },
  {
    name: 'localhost',
    category: 'network',
    summary: '「このサーバー自身」を指す名前。IP アドレスでは 127.0.0.1。',
    examples: [{ command: 'curl http://localhost/', meaning: '自分のサーバーにアクセスする' }],
    note: 'スマホから localhost を開くと、スマホ自身を指してしまう。スマホからはサーバーの IP アドレスを使う。',
    usedIn: [`${WEB} 問8・9・11`],
  },

  // ---- ログイン・ユーザー ----
  {
    name: 'ssh',
    reading: 'Secure Shell',
    category: 'account',
    summary: '離れた場所にあるサーバーへ、安全に接続してログインする。',
    examples: [{ command: 'ssh you@server-assistant', meaning: 'ユーザー you として server-assistant に接続する' }],
    note: '「ユーザー名@サーバー名」の形で書く。',
    usedIn: ['ログイン画面'],
  },
  {
    name: 'adduser',
    category: 'account',
    summary: '新しいユーザー（アカウント）を作る。',
    examples: [{ command: 'sudo adduser you', meaning: 'ユーザー you を作る' }],
    usedIn: ['アカウント作成画面'],
  },
  {
    name: 'passwd',
    reading: 'パスワード',
    category: 'account',
    summary: 'パスワードを変える。',
    examples: [{ command: 'passwd', meaning: '自分のパスワードを変える' }],
    usedIn: ['パスワード再設定画面'],
  },

  // ---- 記号・キー ----
  {
    name: '|',
    reading: 'パイプ',
    category: 'symbol',
    summary: '左のコマンドの出力を、右のコマンドに渡す。',
    examples: [{ command: "echo 'Hi' | sudo tee index.html", meaning: 'echo の出力を tee に渡す' }],
    usedIn: [`${WEB} 問7（模擬演習）`],
  },
  {
    name: '>',
    reading: 'リダイレクト',
    category: 'symbol',
    summary: 'コマンドの出力を、画面ではなくファイルに書き込む（上書き）。「>>」なら末尾に書き足す。',
    examples: [{ command: "echo 'Hi' > memo.txt", meaning: 'memo.txt に Hi と書く' }],
    note: '書き込みは自分の権限で行われるので、sudo を付けても /var/www/html などには書けない。',
    usedIn: [`${WEB} 問7（模擬演習）`],
  },
  {
    name: '--now',
    category: 'symbol',
    summary: 'systemctl の enable・disable に付けると、設定と同時に今すぐ起動・停止も行う。',
    examples: [
      { command: 'sudo systemctl enable --now nginx', meaning: '自動起動にして、今すぐ起動' },
      { command: 'sudo systemctl disable --now nginx', meaning: '自動起動を切って、今すぐ停止' },
    ],
    usedIn: [`${WEB} 問4・5`],
  },
  {
    name: '-y',
    category: 'symbol',
    summary: 'apt の「続けますか？ [Y/n]」に、自動で「はい」と答える。',
    examples: [{ command: 'sudo apt install -y nginx', meaning: '確認なしでインストール' }],
    usedIn: [`${WEB} 問2`],
  },
  {
    name: 'Ctrl+C',
    reading: 'コントロール・シー',
    category: 'symbol',
    summary: '動いているコマンドを途中で止める。ターミナルには「^C」と表示される。',
    examples: [{ command: '^C', meaning: '打ちかけたコマンドや、終わらないコマンドを中断する' }],
    note: 'ターミナルではコピーではなく「中断」になる。',
    usedIn: ['ログイン画面の切り替え'],
  },
];

/** 辞書の見出しにない、コマンドに続けて書く言葉（サブコマンド・引数）の簡単解説 */
const wordHints: Record<string, string> = {
  update: 'パッケージの一覧を最新にする（apt update）',
  upgrade: '入っているパッケージを新しくする（apt upgrade）',
  install: 'パッケージをインストールする（apt install）',
  remove: 'パッケージを削除する（apt remove）',
  start: 'サービスを今すぐ起動する（systemctl start）',
  stop: 'サービスを今すぐ止める（systemctl stop）',
  restart: 'サービスを止めてから起動し直す（systemctl restart）',
  reload: 'サービスを止めずに設定を読み直す（systemctl reload）',
  enable: '次にサーバーを起動したとき、自動で立ち上がるようにする（systemctl enable）',
  disable: '自動起動を切る（systemctl disable）',
  status: 'サービスの状態をまとめて表示する（systemctl status）',
  'is-active': '今動いているかを表示する（active / inactive）',
  'is-enabled': '自動起動かを表示する（enabled / disabled）',
  apache2: 'nginx とは別の Webサーバーのソフト。このサーバーには入っていない',
  '-I': 'curl：中身ではなくヘッダーだけを表示する。hostname：IP アドレスだけを表示する',
  '-s': 'curl：進み具合などの表示を出さない',
  a: 'ip a：ネットワークの口ごとに IP アドレスを表示する（address の略）',
  'example.com': '説明用に予約されている、インターネット上のドメイン名',
  'apt-get': 'apt と同じく、パッケージを入れたり更新したりする',
  '/var/www/html/index.html': 'nginx がトップページとして返すファイル',
  '/var/www/html/': 'nginx の公開フォルダ。ここに置いたファイルがブラウザから見られる',
};

/** コマンドのブロックを長押し・ホバーしたときに出す簡単解説 */
export function tokenHint(label: string): string | undefined {
  const entry = dictionary.find((item) => item.name === label);
  if (entry) return entry.summary;
  if (wordHints[label]) return wordHints[label];
  if (/^['"].*['"]$/.test(label)) return '引用符で囲んだ文字。空白があっても1つのまとまりとして扱われる';
  return undefined;
}
