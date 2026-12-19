// 演習画面モックの問の定義と、nginxの状態を画面内で再現する簡易シェル。
// 実際のVMには接続しない。

import { getMockQuestion } from './mockQuestions';
import type { ShellState } from './mockShell';

export type TokenKind = 'base' | 'command' | 'action' | 'target' | 'option';

export interface Token {
  label: string;
  kind: TokenKind;
}

export interface LogLine {
  text: string;
  tone: 'prompt' | 'output' | 'muted' | 'error' | 'success';
}

export interface NginxState {
  active: boolean;
  enabled: boolean;
  /** `systemctl is-enabled nginx` で自動起動を確かめたか */
  checkedEnabled: boolean;
}

export interface QuestionDef {
  title: string;
  mission: string;
  hint: string;
  initialTokens: Token[];
  palette: Token[];
  initialLog: LogLine[];
  initialState: NginxState;
  isSolved: (state: NginxState) => boolean;
  /** 模擬演習の簡易シェルで解く問。あれば isSolved ではなくこちらで判定する */
  shell?: { initial: ShellState; isSolved: (state: ShellState) => boolean };
}

const sudo: Token = { label: 'sudo', kind: 'base' };
const systemctl: Token = { label: 'systemctl', kind: 'command' };
const nginx: Token = { label: 'nginx', kind: 'target' };
const apache2: Token = { label: 'apache2', kind: 'target' };

function simpleQuestion(title: string, mission: string, hint: string, command: string): QuestionDef {
  const tokens: Token[] = command ? command.split(' ').map((label, index) => ({
    label, kind: (index === 0 ? 'base' : index === 1 ? 'command' : 'target'),
  })) : [];
  return { title, mission, hint, initialTokens: tokens.slice(0, 1), palette: tokens.slice(1),
    initialLog: [], initialState: { active: false, enabled: false, checkedEnabled: false }, isSolved: () => false };
}

const questionsByLesson: Record<string, Record<number, QuestionDef>> = {
  'web-server': {
    1: simpleQuestion('aptを更新しよう', 'Ubuntuのパッケージ一覧を更新しよう。', 'sudo apt update', 'sudo apt update'),
    2: simpleQuestion('nginxをインストールしよう', 'aptでnginxをインストールしよう。', 'sudo apt install -y nginx', 'sudo apt install -y nginx'),
    3: simpleQuestion('バージョンを確認しよう', 'インストールされたnginxのバージョンを表示しよう。', 'nginx -v', 'nginx -v'),
    4: {
      title: 'nginxを起動しよう',
      mission: 'nginxを起動して、サーバーを再起動しても自動で立ち上がるようにしよう。',
      hint: '起動は start、自動起動は enable です。enable に --now を付けると、両方を一度に行えます。サービスの操作には sudo が必要です。',
      initialTokens: [sudo, systemctl],
      palette: [
        { label: 'start', kind: 'action' },
        { label: 'enable', kind: 'action' },
        { label: 'stop', kind: 'action' },
        { label: 'restart', kind: 'action' },
        nginx,
        apache2,
        { label: '--now', kind: 'option' },
      ],
      initialLog: [
        { text: 'sudo apt install -y nginx', tone: 'prompt' },
        { text: 'nginx (1.24.0) を設定しています …', tone: 'muted' },
        { text: 'systemctl is-active nginx', tone: 'prompt' },
        { text: 'inactive', tone: 'error' },
      ],
      initialState: { active: false, enabled: false, checkedEnabled: false },
      isSolved: (state) => state.active && state.enabled,
    },
    5: {
      title: '自動起動を確かめよう',
      mission: 'nginxが自動起動に設定されているか、コマンドで確かめよう。',
      hint: '自動起動の設定は is-enabled で確認できます。確認するだけなので sudo は不要です。',
      initialTokens: [systemctl],
      palette: [
        { label: 'is-active', kind: 'action' },
        { label: 'is-enabled', kind: 'action' },
        nginx,
        apache2,
      ],
      initialLog: [
        { text: 'sudo systemctl enable --now nginx', tone: 'prompt' },
        { text: 'Created symlink /etc/systemd/system/multi-user.target.wants/nginx.service.', tone: 'muted' },
      ],
      initialState: { active: true, enabled: true, checkedEnabled: false },
      isSolved: (state) => state.checkedEnabled,
    },
    6: simpleQuestion('index.htmlを作ろう', 'ページ本文を書いて、VMにindex.htmlを保存しよう。', '入力した本文からHTMLを作成します。', ''),
    7: simpleQuestion('公開フォルダに置こう', '作ったページをnginxの公開フォルダにコピーしよう。', 'sudo cp index.html /var/www/html/', 'sudo cp index.html /var/www/html/'),
    8: simpleQuestion('curlで確認しよう', 'VMの中から、公開したページの本文を取得しよう。', 'curl localhost', 'curl localhost'),
    9: simpleQuestion('ステータスコードを読もう', 'HTTPヘッダーを表示し、ステータスコードを確認しよう。', 'curl -I localhost', 'curl -I localhost'),
    10: simpleQuestion('IPアドレスを調べよう', '演習VMのネットワークインターフェースを確認しよう。', 'ip a', 'ip a'),
    11: simpleQuestion('スマホで開こう', 'VMから取得したページをスマホで開き、表示を確認しよう。', 'スマホ用リンクを同じアカウントで開きます。', ''),
  },
};

/** live が true なら実機演習の問、false なら模擬演習の問（Ubuntu の実際の動きを正とした修正版）を返す */
export function getQuestion(lessonId: string, number: number, live = false): QuestionDef | undefined {
  if (!live) return getMockQuestion(lessonId, number);
  return questionsByLesson[lessonId]?.[number];
}

export function runCommand(input: string, state: NginxState): { lines: LogLine[]; next: NginxState } {
  const words = input.trim().split(/\s+/).filter(Boolean);
  const out = (text: string, tone: LogLine['tone'] = 'output'): LogLine => ({ text, tone });
  if (words.length === 0) return { lines: [], next: state };

  const hasSudo = words[0] === 'sudo';
  const args = hasSudo ? words.slice(1) : words;
  if (args[0] !== 'systemctl') {
    return { lines: [out(`${args[0] ?? 'sudo'}: command not found`, 'error')], next: state };
  }

  const action = args[1] ?? '';
  const flags = args.slice(2).filter((word) => word.startsWith('--'));
  const unit = args.slice(2).find((word) => !word.startsWith('--'));

  if (!['start', 'enable', 'stop', 'restart', 'is-active', 'is-enabled'].includes(action)) {
    return { lines: [out(action ? `Unknown command verb ${action}.` : 'Too few arguments.', 'error')], next: state };
  }
  if (!unit) {
    return { lines: [out('Too few arguments.', 'error')], next: state };
  }
  if (unit !== 'nginx') {
    if (action.startsWith('is-')) return { lines: [out(action === 'is-active' ? 'inactive' : 'not-found', 'error')], next: state };
    return { lines: [out(`Failed to ${action} ${unit}.service: Unit ${unit}.service not found.`, 'error')], next: state };
  }

  if (action === 'is-active') {
    return { lines: [out(state.active ? 'active' : 'inactive', state.active ? 'success' : 'error')], next: state };
  }
  if (action === 'is-enabled') {
    return {
      lines: [out(state.enabled ? 'enabled' : 'disabled', state.enabled ? 'success' : 'error')],
      next: { ...state, checkedEnabled: state.checkedEnabled || state.enabled },
    };
  }
  if (!hasSudo) {
    return { lines: [out(`Failed to ${action} nginx.service: Interactive authentication required.`, 'error')], next: state };
  }

  switch (action) {
    case 'start':
    case 'restart':
      return { lines: [], next: { ...state, active: true } };
    case 'stop':
      return { lines: [], next: { ...state, active: false } };
    default:
      return {
        lines: state.enabled
          ? []
          : [
              out('Synchronizing state of nginx.service with SysV service script.', 'muted'),
              out('Created symlink /etc/systemd/system/multi-user.target.wants/nginx.service.', 'muted'),
            ],
        next: { ...state, active: flags.includes('--now') ? true : state.active, enabled: true },
      };
  }
}
