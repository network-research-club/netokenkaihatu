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
