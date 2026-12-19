import assert from 'node:assert/strict';
import { WEB_PRACTICE_STEPS, matchesWebPracticeCommand } from '../packages/shared/dist/practice.js';

const find = (q, input) => WEB_PRACTICE_STEPS.find(step => step.question === q && matchesWebPracticeCommand(step, input))?.actionId;
for (const step of WEB_PRACTICE_STEPS) assert.equal(find(step.question, step.command), step.actionId);
for (const [q, input, action] of [
  [1, 'sudo apt-get update', 'apt.update'],
  [2, 'sudo apt install nginx -y', 'nginx.install'],
  [2, 'sudo apt-get --assume-yes install nginx', 'nginx.install'],
  [2, 'sudo\tapt  install nginx -y', 'nginx.install'],
  [4, 'sudo systemctl start nginx.service', 'nginx.start'],
  [4, 'sudo systemctl enable nginx --now', 'nginx.enable-now'],
  [5, 'systemctl is-enabled nginx.service', 'nginx.check-enabled'],
  [6, 'nano ./index.html', 'page.save'],
  [7, 'sudo cp ./index.html /var/www/html/index.html', 'page.publish'],
  [8, 'curl http://127.0.0.1/', 'page.read'],
  [9, 'curl localhost --head', 'page.headers'],
  [10, 'ip address show', 'network.address'],
]) assert.equal(find(q, input), action);
for (const [q, input] of [
  [2, 'sudo apt install nginx -y; whoami'],
  [2, 'sudo apt install nginx -y apache2'],
  [2, 'sudo apt install nginx -y\nwhoami'],
  [2, 'sudo apt install nginx -y\n'],
  [4, 'sudo systemctl stop nginx'],
  [8, 'curl http://example.com'],
  [9, 'curl localhost -I -L'],
  [10, 'ip link delete eth0'],
  [2, 'sudo apt update'],
]) assert.equal(find(q, input), undefined);
console.log('All 13 canonical steps, 12 aliases, 9 rejected inputs passed');
