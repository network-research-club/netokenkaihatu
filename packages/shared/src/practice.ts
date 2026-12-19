export const WEB_PRACTICE_STEPS = [
  { question: 1, id: 'apt-update', actionId: 'apt.update', command: 'sudo apt update' },
  { question: 2, id: 'install-nginx', actionId: 'nginx.install', command: 'sudo apt install -y nginx' },
  { question: 3, id: 'nginx-version', actionId: 'nginx.version', command: 'nginx -v' },
  { question: 4, id: 'start-nginx', actionId: 'nginx.start', command: 'sudo systemctl start nginx' },
  { question: 4, id: 'enable-nginx', actionId: 'nginx.enable', command: 'sudo systemctl enable nginx' },
  { question: 4, id: 'enable-nginx-now', actionId: 'nginx.enable-now', command: 'sudo systemctl enable --now nginx' },
  { question: 5, id: 'check-autostart', actionId: 'nginx.check-enabled', command: 'systemctl is-enabled nginx' },
  { question: 6, id: 'save-page', actionId: 'page.save', command: 'nano index.html' },
  { question: 7, id: 'publish-page', actionId: 'page.publish', command: 'sudo cp index.html /var/www/html/' },
  { question: 8, id: 'read-page', actionId: 'page.read', command: 'curl localhost' },
  { question: 9, id: 'read-headers', actionId: 'page.headers', command: 'curl -I localhost' },
  { question: 10, id: 'show-address', actionId: 'network.address', command: 'ip a' },
  { question: 11, id: 'preview-page', actionId: 'page.preview', command: 'スマホ用リンクを作る' },
] as const;

export const PRACTICE_ACTION_IDS = [
  'nginx.lesson-prepare', 'course.prepare', ...WEB_PRACTICE_STEPS.map(step => step.actionId),
] as const;
export type PracticeActionId = (typeof PRACTICE_ACTION_IDS)[number];
export const PRACTICE_PAGE_MAX_BYTES = 200;

type WebPracticeStep = (typeof WEB_PRACTICE_STEPS)[number];

// Explicit equivalents only. Never interpret learner input as shell syntax.
const loopbackUrls = ['localhost', 'http://localhost', 'http://localhost/', 'localhost/', '127.0.0.1', 'http://127.0.0.1', 'http://127.0.0.1/'] as const;
const nginxUnits = ['nginx', 'nginx.service'] as const;
const aptPrograms = ['apt', 'apt-get'] as const;
const assumeYesFlags = ['-y', '--yes', '--assume-yes'] as const;
const commandAliases: Partial<Record<WebPracticeStep['actionId'], readonly string[]>> = {
  'apt.update': aptPrograms.map(program => `sudo ${program} update`),
  'nginx.install': aptPrograms.flatMap(program => assumeYesFlags.flatMap(flag => [
    `sudo ${program} install ${flag} nginx`,
    `sudo ${program} install nginx ${flag}`,
    `sudo ${program} ${flag} install nginx`,
  ])),
  'nginx.start': nginxUnits.map(unit => `sudo systemctl start ${unit}`),
  'nginx.enable': nginxUnits.map(unit => `sudo systemctl enable ${unit}`),
  'nginx.enable-now': nginxUnits.flatMap(unit => [
    `sudo systemctl enable --now ${unit}`,
    `sudo systemctl enable ${unit} --now`,
    `sudo systemctl --now enable ${unit}`,
  ]),
  'nginx.check-enabled': nginxUnits.flatMap(unit => [
    `systemctl is-enabled ${unit}`, `sudo systemctl is-enabled ${unit}`,
  ]),
  'page.save': ['nano ./index.html'],
  'page.publish': ['index.html', './index.html'].flatMap(source =>
    ['/var/www/html/', '/var/www/html', '/var/www/html/index.html'].map(target => `sudo cp ${source} ${target}`)
  ),
  'page.read': loopbackUrls.map(url => `curl ${url}`),
  'page.headers': loopbackUrls.flatMap(url => ['-I', '--head'].flatMap(flag => [
    `curl ${flag} ${url}`, `curl ${url} ${flag}`,
  ])),
  'network.address': ['ip addr', 'ip address', 'ip a show', 'ip addr show', 'ip address show'],
};

export function matchesWebPracticeCommand(step: WebPracticeStep, input: string): boolean {
  // Permit ordinary shell spacing, but never line breaks, controls or shell metacharacters.
  if (input.length > 512 || /[\x00-\x08\x0a-\x1f\x7f]/.test(input)) return false;
  const normalized = input.replace(/^[ \t]+|[ \t]+$/g, '').replace(/[ \t]+/g, ' ');
  return normalized === step.command || (commandAliases[step.actionId]?.includes(normalized) ?? false);
}
