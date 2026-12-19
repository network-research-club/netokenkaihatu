// 模擬演習の簡易シェル。Ubuntu 24.04 で nginx を扱うときの動きを、画面の中だけで再現する。
// 実際のVMには接続しない。ls・cd などの普通のコマンドも、ミッションと関係なく実行できる。

import type { LogLine } from './questions';

/** 確かめる系のコマンドを実行したかの記録。問の判定に使う（問ごとに空から始める） */
export type ShellEvent = 'apt-update' | 'status' | 'is-active' | 'is-enabled' | 'nginx-version' | 'curl' | 'curl-head' | 'address';

export interface ShellState {
  cwd: string;
  dirs: string[];
  files: Record<string, string>;
  aptUpdated: boolean;
  nginxInstalled: boolean;
  active: boolean;
  enabled: boolean;
  seen: ShellEvent[];
}

export interface ShellResult {
  lines: LogLine[];
  next: ShellState;
  /** clear を実行したとき。画面のログを消す */
  clear?: boolean;
}

const HOME = '/home/learner';
const USER = 'learner';
const IP_ADDRESS = '192.168.56.10';
const WEB_ROOT = '/var/www/html';
const DEFAULT_PAGE = `${WEB_ROOT}/index.nginx-debian.html`;
const NGINX_VERSION = 'nginx/1.24.0 (Ubuntu)';

const WELCOME_PAGE = `<!DOCTYPE html>
<html>
<head>
<title>Welcome to nginx!</title>
</head>
<body>
<h1>Welcome to nginx!</h1>
<p>If you see this page, the nginx web server is successfully installed and
working. Further configuration is required.</p>
</body>
</html>`;

export const initialShell: ShellState = {
  cwd: HOME,
  dirs: ['/', '/etc', '/home', HOME, '/tmp', '/usr', '/usr/bin', '/var', '/var/log'],
  files: {
    '/etc/hostname': 'practice-vm',
    '/etc/os-release': 'PRETTY_NAME="Ubuntu 24.04 LTS"\nNAME="Ubuntu"\nVERSION_ID="24.04"',
    [`${HOME}/memo.txt`]: 'nginx の練習をする',
  },
  aptUpdated: false,
  nginxInstalled: false,
  active: false,
  enabled: false,
  seen: [],
};

/** 1行のコマンドを実行する */
export function runShell(input: string, state: ShellState): ShellResult {
  const parsed = tokenize(input.trim());
  if (typeof parsed === 'string') return fail(state, parsed);
  if (parsed.length === 0) return { lines: [], next: state };

  const pipeAt = parsed.indexOf('|');
  const redirectAt = parsed.findIndex((word) => word === '>' || word === '>>');
  if (pipeAt >= 0) return runPipe(parsed.slice(0, pipeAt), parsed.slice(pipeAt + 1), state);
  if (redirectAt >= 0) return runRedirect(parsed.slice(0, redirectAt), parsed[redirectAt] === '>>', parsed.slice(redirectAt + 1), state);
  return runSimple(parsed, state);
}

/** 正解のコマンドを順に実行して、その問を始めるときの状態を作る */
export function replay(commands: string[]): ShellState {
  let state = initialShell;
  for (const command of commands) state = runShell(command, state).next;
  return { ...state, cwd: HOME, seen: [] };
}

function runSimple(words: string[], state: ShellState, stdin?: string): ShellResult {
  const sudo = words[0] === 'sudo';
  const [name = '', ...args] = sudo ? words.slice(1) : words;
  if (sudo && !name) return fail(state, 'usage: sudo command');

  switch (name) {
    case 'help':
      return ok(state, [
        '使えるコマンド：',
        '  pwd  ls  cd  cat  mkdir  touch  rm  echo  tee  clear  whoami  date',
        '  hostname  ip  apt  apt-get  nginx  systemctl  curl',
        '管理者の操作には、先頭に sudo を付けます。',
      ].join('\n'));
    case 'clear':
      return { lines: [], next: state, clear: true };
    case 'whoami':
      return ok(state, sudo ? 'root' : USER);
    case 'date':
      return ok(state, new Date().toString());
    case 'pwd':
      return ok(state, state.cwd);
    case 'cd':
      return cd(args, state);
    case 'ls':
      return ls(args, state);
    case 'cat':
      return cat(args, state, stdin);
    case 'mkdir':
      return mkdir(args, state, sudo);
    case 'touch':
      return touch(args, state, sudo);
    case 'rm':
      return rm(args, state, sudo);
    case 'echo':
      return ok(state, args.filter((arg) => arg !== '-e' && arg !== '-n').join(' '));
    case 'tee':
      return tee(args, state, sudo, stdin ?? '');
    case 'hostname':
      if (args.includes('-I') || args.includes('--all-ip-addresses')) return { lines: [out(`${IP_ADDRESS} `)], next: see(state, 'address') };
      return ok(state, 'practice-vm');
    case 'ip':
      return ip(args, state);
    case 'apt':
    case 'apt-get':
      return apt(name, args, state, sudo);
    case 'nginx':
      return nginxCommand(args, state, sudo);
    case 'systemctl':
      return systemctl(args, state, sudo);
    case 'curl':
      return curl(args, state);
    default:
      return fail(state, sudo ? `sudo: ${name}: command not found` : `${name}: command not found`);
  }
}

// ---- パイプとリダイレクト ----

function runPipe(left: string[], right: string[], state: ShellState): ShellResult {
  if (left.length === 0 || right.length === 0) return fail(state, "bash: syntax error near unexpected token `|'");
  const first = runSimple(left, state);
  if (first.lines.some((line) => line.tone === 'error')) return first;
  const piped = first.lines.map((line) => line.text).join('\n');
  const rightName = right[0] === 'sudo' ? right[1] : right[0];
  if (rightName !== 'tee' && rightName !== 'cat') {
    return fail(state, 'この練習用の画面では、パイプ（|）の後ろには tee か cat だけが使えます。');
  }
  return runSimple(right, first.next, piped);
}

function runRedirect(command: string[], append: boolean, target: string[], state: ShellState): ShellResult {
  const [file] = target;
  if (!file || target.length > 1) return fail(state, 'bash: syntax error near unexpected token `newline\'');
  const result = runSimple(command, state);
  if (result.lines.some((line) => line.tone === 'error')) return result;
  // sudo を付けても、書き込み（>）は自分の権限で行われる。だから公開フォルダへは書けない
  const written = writeFile(result.next, file, result.lines.map((line) => line.text).join('\n'), append, false);
  if (typeof written === 'string') return fail(state, `bash: ${written}`);
  return { lines: [], next: written };
}

// ---- ファイル操作 ----

function cd(args: string[], state: ShellState): ShellResult {
  const target = args[0] ?? '~';
  const path = resolve(state.cwd, target);
  if (state.files[path] !== undefined) return fail(state, `bash: cd: ${target}: Not a directory`);
  if (!state.dirs.includes(path)) return fail(state, `bash: cd: ${target}: No such file or directory`);
  return { lines: [], next: { ...state, cwd: path } };
}

function ls(args: string[], state: ShellState): ShellResult {
  const flags = args.filter((arg) => arg.startsWith('-')).join('');
  const all = flags.includes('a');
  const long = flags.includes('l');
  const targets = args.filter((arg) => !arg.startsWith('-'));
  const target = targets[0] ?? '.';
  const path = resolve(state.cwd, target);
  if (state.files[path] !== undefined) return ok(state, long ? longEntry(target, state.files[path] ?? '', false) : target);
  if (!state.dirs.includes(path)) return fail(state, `ls: cannot access '${target}': No such file or directory`);

  const children = [
    ...state.dirs.filter((dir) => dir !== path && parent(dir) === path).map((dir) => ({ name: basename(dir), dir: true, size: 4096 })),
    ...Object.entries(state.files)
      .filter(([file]) => parent(file) === path)
      .map(([file, body]) => ({ name: basename(file), dir: false, size: body.length })),
  ]
    .filter((entry) => all || !entry.name.startsWith('.'))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (long) {
    return ok(state, [`total ${children.length * 4}`, ...children.map((entry) => longEntry(entry.name, 'x'.repeat(entry.size), entry.dir))].join('\n'));
  }
  return ok(state, children.map((entry) => entry.name).join('  '));
}

function longEntry(name: string, body: string, dir: boolean) {
  const owner = name.startsWith('/var') || name.startsWith('/etc') || name.includes('nginx') || name === 'html' ? 'root root   ' : `${USER} ${USER}`;
  return `${dir ? 'drwxr-xr-x' : '-rw-r--r--'} 1 ${owner} ${String(dir ? 4096 : body.length).padStart(5)} Dec 19 10:00 ${name}`;
}

function cat(args: string[], state: ShellState, stdin?: string): ShellResult {
  if (args.length === 0) return ok(state, stdin ?? '');
  const lines: LogLine[] = [];
  for (const arg of args) {
    const path = resolve(state.cwd, arg);
    if (state.dirs.includes(path)) lines.push(out(`cat: ${arg}: Is a directory`, 'error'));
    else if (state.files[path] === undefined) lines.push(out(`cat: ${arg}: No such file or directory`, 'error'));
    else lines.push(out(state.files[path] ?? ''));
  }
  return { lines, next: state };
}

function mkdir(args: string[], state: ShellState, sudo: boolean): ShellResult {
  const withParents = args.includes('-p');
  let next = state;
  for (const arg of args.filter((value) => !value.startsWith('-'))) {
    const path = resolve(state.cwd, arg);
    if (next.dirs.includes(path)) {
      if (withParents) continue;
      return fail(next, `mkdir: cannot create directory '${arg}': File exists`);
    }
    if (!next.dirs.includes(parent(path)) && !withParents) {
      return fail(next, `mkdir: cannot create directory '${arg}': No such file or directory`);
    }
    if (!sudo && !writable(path)) return fail(next, `mkdir: cannot create directory '${arg}': Permission denied`);
    next = addDir(next, path);
  }
  if (next === state && args.every((value) => value.startsWith('-'))) return fail(state, 'mkdir: missing operand');
  return { lines: [], next };
}

function touch(args: string[], state: ShellState, sudo: boolean): ShellResult {
  const [arg] = args;
  if (!arg) return fail(state, 'touch: missing file operand');
  const path = resolve(state.cwd, arg);
  if (state.files[path] !== undefined || state.dirs.includes(path)) return { lines: [], next: state };
  const written = writeFile(state, arg, '', false, sudo);
  if (typeof written === 'string') return fail(state, `touch: ${written}`);
  return { lines: [], next: written };
}

function rm(args: string[], state: ShellState, sudo: boolean): ShellResult {
  const [arg] = args.filter((value) => !value.startsWith('-'));
  if (!arg) return fail(state, 'rm: missing operand');
  const path = resolve(state.cwd, arg);
  if (state.dirs.includes(path)) return fail(state, `rm: cannot remove '${arg}': Is a directory`);
  if (state.files[path] === undefined) return fail(state, `rm: cannot remove '${arg}': No such file or directory`);
  if (!sudo && !writable(path)) return fail(state, `rm: cannot remove '${arg}': Permission denied`);
  const files = { ...state.files };
  delete files[path];
  return { lines: [], next: { ...state, files } };
}

function tee(args: string[], state: ShellState, sudo: boolean, input: string): ShellResult {
  const append = args.includes('-a') || args.includes('--append');
  const targets = args.filter((arg) => !arg.startsWith('-'));
  let next = state;
  const lines: LogLine[] = [out(input)];
  for (const target of targets) {
    const written = writeFile(next, target, input, append, sudo);
    if (typeof written === 'string') lines.push(out(`tee: ${written}`, 'error'));
    else next = written;
  }
  return { lines, next };
}

function writeFile(state: ShellState, target: string, body: string, append: boolean, sudo: boolean): ShellState | string {
  const path = resolve(state.cwd, target);
  if (state.dirs.includes(path)) return `${target}: Is a directory`;
  if (!state.dirs.includes(parent(path))) return `${target}: No such file or directory`;
  if (!sudo && !writable(path)) return `${target}: Permission denied`;
  const before = append ? (state.files[path] ?? '') : '';
  return { ...state, files: { ...state.files, [path]: before ? `${before}\n${body}` : body } };
}

// ---- ネットワーク ----

function ip(args: string[], state: ShellState): ShellResult {
  const [object = ''] = args;
  if (!['a', 'addr', 'address'].includes(object)) return fail(state, 'この練習用の画面では ip a（ip addr）だけが使えます。');
  return {
    lines: [
      out(
        [
          '1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN group default qlen 1000',
          '    link/loopback 00:00:00:00:00:00 brd 00:00:00:00:00:00',
          '    inet 127.0.0.1/8 scope host lo',
          '2: enp0s3: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc fq_codel state UP group default qlen 1000',
          '    link/ether 08:00:27:3c:5a:12 brd ff:ff:ff:ff:ff:ff',
          `    inet ${IP_ADDRESS}/24 brd 192.168.56.255 scope global enp0s3`,
        ].join('\n'),
      ),
    ],
    next: see(state, 'address'),
  };
}

function curl(args: string[], state: ShellState): ShellResult {
  const head = args.includes('-I') || args.includes('--head');
  const include = args.includes('-i') || args.includes('--include');
  const url = args.find((arg) => !arg.startsWith('-'));
  if (!url) return fail(state, "curl: try 'curl --help' or 'curl --manual' for more information");
  const host = url.replace(/^https?:\/\//, '').split(/[/:]/)[0] ?? '';
  if (!['localhost', '127.0.0.1', IP_ADDRESS].includes(host)) return fail(state, `curl: (6) Could not resolve host: ${host}`);
  if (url.startsWith('https://')) return fail(state, `curl: (7) Failed to connect to ${host} port 443 after 0 ms: Couldn't connect to server`);
  if (!state.nginxInstalled || !state.active) {
    return fail(state, `curl: (7) Failed to connect to ${host} port 80 after 0 ms: Couldn't connect to server`);
  }
  const body = state.files[`${WEB_ROOT}/index.html`] ?? state.files[DEFAULT_PAGE] ?? '';
  const headers = [
    'HTTP/1.1 200 OK',
    `Server: ${NGINX_VERSION}`,
    `Date: ${new Date().toUTCString()}`,
    'Content-Type: text/html',
    `Content-Length: ${new TextEncoder().encode(body).length}`,
    'Connection: keep-alive',
    'Accept-Ranges: bytes',
  ].join('\n');
  if (head) return { lines: [out(headers)], next: see(state, 'curl-head') };
  return { lines: [out(include ? `${headers}\n\n${body}` : body)], next: see(include ? see(state, 'curl-head') : state, 'curl') };
}

// ---- パッケージとサービス ----

function apt(program: string, args: string[], state: ShellState, sudo: boolean): ShellResult {
  const [command = ''] = args.filter((arg) => !arg.startsWith('-'));
  const packages = args.filter((arg) => !arg.startsWith('-')).slice(1);
  if (!command) return fail(state, `${program}: コマンドを指定してください（例：${program} update）`);
  if (!['update', 'install', 'upgrade', 'remove'].includes(command)) return fail(state, `E: Invalid operation ${command}`);
  if (!sudo) {
    return fail(state, [
      'E: Could not open lock file /var/lib/dpkg/lock-frontend - open (13: Permission denied)',
      'E: Unable to acquire the dpkg frontend lock (/var/lib/dpkg/lock-frontend), are you root?',
    ].join('\n'));
  }
  if (command === 'update') {
    return {
      lines: [
        out('Hit:1 http://archive.ubuntu.com/ubuntu noble InRelease', 'muted'),
        out('Get:2 http://archive.ubuntu.com/ubuntu noble-updates InRelease [126 kB]', 'muted'),
        out('Get:3 http://security.ubuntu.com/ubuntu noble-security InRelease [126 kB]', 'muted'),
        out('Reading package lists... Done'),
        out('All packages are up to date.'),
      ],
      next: see({ ...state, aptUpdated: true }, 'apt-update'),
    };
  }
  if (command === 'upgrade') return ok(state, '0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.');
  if (packages.length === 0) return ok(state, '0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.');
  const [name] = packages;
  if (name !== 'nginx') return fail(state, `E: Unable to locate package ${name}`);
  if (command === 'remove') return fail(state, 'この練習では nginx を削除しません。');
  if (!state.aptUpdated) {
    return fail(state, ['Reading package lists... Done', 'E: Unable to locate package nginx', '（ヒント：先に sudo apt update でパッケージの一覧を更新します）'].join('\n'));
  }
  if (state.nginxInstalled) return ok(state, 'nginx is already the newest version (1.24.0-2ubuntu7).');
  const assumeYes = args.some((arg) => ['-y', '--yes', '--assume-yes'].includes(arg));
  if (!assumeYes) {
    return fail(state, [
      'The following NEW packages will be installed:',
      '  nginx nginx-common',
      'Do you want to continue? [Y/n] Abort.',
      '（この画面では Y を入力できないので、-y を付けて「はい」と答えておきます）',
    ].join('\n'));
  }
  let next: ShellState = { ...state, nginxInstalled: true, active: true, enabled: true };
  for (const dir of ['/etc/nginx', '/etc/nginx/sites-available', '/etc/nginx/sites-enabled', '/var/log/nginx', '/var/www', WEB_ROOT]) next = addDir(next, dir);
  next = {
    ...next,
    files: {
      ...next.files,
      '/etc/nginx/nginx.conf': 'user www-data;\nworker_processes auto;\n\nhttp {\n\tinclude /etc/nginx/sites-enabled/*;\n}',
      '/etc/nginx/sites-available/default': 'server {\n\tlisten 80 default_server;\n\troot /var/www/html;\n\tindex index.html index.htm index.nginx-debian.html;\n}',
      '/etc/nginx/sites-enabled/default': 'server {\n\tlisten 80 default_server;\n\troot /var/www/html;\n\tindex index.html index.htm index.nginx-debian.html;\n}',
      [DEFAULT_PAGE]: WELCOME_PAGE,
    },
  };
  return {
    lines: [
      out('Reading package lists... Done', 'muted'),
      out('The following NEW packages will be installed:', 'muted'),
      out('  nginx nginx-common', 'muted'),
      out('Setting up nginx (1.24.0-2ubuntu7) ...', 'muted'),
      out('Created symlink /etc/systemd/system/multi-user.target.wants/nginx.service → /usr/lib/systemd/system/nginx.service.', 'muted'),
      out('Processing triggers for man-db (2.12.0-4build2) ...', 'muted'),
    ],
    next,
  };
}

function nginxCommand(args: string[], state: ShellState, sudo: boolean): ShellResult {
  if (!state.nginxInstalled) return fail(state, ["Command 'nginx' not found, but can be installed with:", 'sudo apt install nginx-core'].join('\n'));
  if (args.includes('-v')) return { lines: [out(`nginx version: ${NGINX_VERSION}`)], next: see(state, 'nginx-version') };
  if (args.includes('-t')) {
    if (!sudo) return fail(state, 'nginx: [alert] could not open error log file: open() "/var/log/nginx/error.log" failed (13: Permission denied)');
    return ok(state, 'nginx: the configuration file /etc/nginx/nginx.conf syntax is ok\nnginx: configuration file /etc/nginx/nginx.conf test is successful');
  }
  return fail(state, 'この練習用の画面では nginx -v と nginx -t だけが使えます。');
}

function systemctl(args: string[], state: ShellState, sudo: boolean): ShellResult {
  const now = args.includes('--now');
  const words = args.filter((arg) => !arg.startsWith('-'));
  const [action = '', unitArg] = words;
  const actions = ['start', 'stop', 'restart', 'reload', 'enable', 'disable', 'status', 'is-active', 'is-enabled'];
  if (!action) return fail(state, 'Too few arguments.');
  if (!actions.includes(action)) return fail(state, `Unknown command verb '${action}'.`);
  if (!unitArg) return fail(state, 'Too few arguments.');
  const unit = unitArg.replace(/\.service$/, '');
  const known = unit === 'nginx' && state.nginxInstalled;

  if (action === 'is-active') {
    const active = known && state.active;
    return { lines: [out(active ? 'active' : 'inactive', active ? 'success' : 'error')], next: known ? see(state, 'is-active') : state };
  }
  if (action === 'is-enabled') {
    if (!known) return fail(state, `Failed to get unit file state for ${unit}.service: No such file or directory`);
    return { lines: [out(state.enabled ? 'enabled' : 'disabled', state.enabled ? 'success' : 'error')], next: see(state, 'is-enabled') };
  }
  if (action === 'status') {
    if (!known) return fail(state, `Unit ${unit}.service could not be found.`);
    return {
      lines: [
        out(`${state.active ? '●' : '○'} nginx.service - A high performance web server and a reverse proxy server`, state.active ? 'success' : 'output'),
        out(`     Loaded: loaded (/usr/lib/systemd/system/nginx.service; ${state.enabled ? 'enabled' : 'disabled'}; preset: enabled)`),
        out(
          state.active ? '     Active: active (running) since Sat 2026-12-19 10:00:00 JST; 1min ago' : '     Active: inactive (dead)',
          state.active ? 'success' : 'error',
        ),
        out('       Docs: man:nginx(8)', 'muted'),
        ...(state.active ? [out('   Main PID: 2140 (nginx)', 'muted')] : []),
      ],
      next: see(state, 'status'),
    };
  }

  if (!known) {
    if (action === 'enable' || action === 'disable') return fail(state, `Failed to ${action} unit: Unit file ${unit}.service does not exist.`);
    return fail(state, `Failed to ${action} ${unit}.service: Unit ${unit}.service not found.`);
  }
  if (!sudo) {
    const target = action === 'enable' || action === 'disable' ? 'unit' : 'nginx.service';
    return fail(state, `Failed to ${action} ${target}: Interactive authentication required.\nSee system logs and 'systemctl status nginx.service' for details.`);
  }
  switch (action) {
    case 'start':
    case 'restart':
    case 'reload':
      if (action === 'reload' && !state.active) return fail(state, 'nginx.service is not active, cannot reload.');
      return { lines: [], next: { ...state, active: true } };
    case 'stop':
      return { lines: [], next: { ...state, active: false } };
    case 'enable':
      return {
        lines: state.enabled
          ? []
          : [
              out('Synchronizing state of nginx.service with SysV service script with /usr/lib/systemd/systemd-sysv-install.', 'muted'),
              out('Executing: /usr/lib/systemd/systemd-sysv-install enable nginx', 'muted'),
              out('Created symlink /etc/systemd/system/multi-user.target.wants/nginx.service → /usr/lib/systemd/system/nginx.service.', 'muted'),
            ],
        next: { ...state, enabled: true, active: now ? true : state.active },
      };
    default:
      return {
        lines: state.enabled
          ? [
              out('Synchronizing state of nginx.service with SysV service script with /usr/lib/systemd/systemd-sysv-install.', 'muted'),
              out('Executing: /usr/lib/systemd/systemd-sysv-install disable nginx', 'muted'),
              out('Removed "/etc/systemd/system/multi-user.target.wants/nginx.service".', 'muted'),
            ]
          : [],
        next: { ...state, enabled: false, active: now ? false : state.active },
      };
  }
}

// ---- 小道具 ----

/** 空白で区切る。引用符の中の空白はそのまま残し、引用符の外の | と > は記号として分ける */
function tokenize(input: string): string[] | string {
  const words: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let started = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i] ?? '';
    if (quote) {
      if (char === quote) quote = null;
      else current += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      started = true;
    } else if (char === ' ' || char === '\t') {
      if (started) words.push(current);
      current = '';
      started = false;
    } else if (char === '|' || char === '>') {
      if (started) words.push(current);
      const double = char === '>' && input[i + 1] === '>';
      words.push(double ? '>>' : char);
      if (double) i++;
      current = '';
      started = false;
    } else if (char === ';' || char === '&' || char === '`' || char === '$' || char === '<') {
      return `この練習用の画面では「${char}」は使えません。1回に1つのコマンドを実行してください。`;
    } else {
      current += char;
      started = true;
    }
  }
  if (quote) return 'bash: 引用符（' + quote + '）が閉じていません';
  if (started) words.push(current);
  return words;
}

function resolve(cwd: string, target: string) {
  const raw = target === '~' || target.startsWith('~/') ? HOME + target.slice(1) : target;
  const parts = (raw.startsWith('/') ? raw : `${cwd}/${raw}`).split('/');
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return `/${stack.join('/')}`;
}

function parent(path: string) {
  if (path === '/') return '';
  const index = path.lastIndexOf('/');
  return index <= 0 ? '/' : path.slice(0, index);
}

function basename(path: string) {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** 自分（learner）が書き込める場所か。それ以外は sudo が要る */
function writable(path: string) {
  return path === HOME || path.startsWith(`${HOME}/`) || path.startsWith('/tmp/');
}

function addDir(state: ShellState, path: string): ShellState {
  const dirs = [...state.dirs];
  for (let dir = path; dir && !dirs.includes(dir); dir = parent(dir)) dirs.push(dir);
  return { ...state, dirs };
}

function see(state: ShellState, event: ShellEvent): ShellState {
  return state.seen.includes(event) ? state : { ...state, seen: [...state.seen, event] };
}

function out(text: string, tone: LogLine['tone'] = 'output'): LogLine {
  return { text, tone };
}

function ok(state: ShellState, text: string): ShellResult {
  return { lines: text ? [out(text)] : [], next: state };
}

function fail(state: ShellState, text: string): ShellResult {
  return { lines: [out(text, 'error')], next: state };
}
