import type {
  ProvisionerClaimResponse,
  ProvisionerCompletionRequest,
  ProvisionerFailureRequest,
} from '@server-assistant/shared';
import dotenv from 'dotenv';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { access, appendFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { fileURLToPath } from 'node:url';

const rootEnvPath = fileURLToPath(new URL('../../../.env', import.meta.url));
dotenv.config({ path: rootEnvPath, quiet: true });

const config = {
  apiBaseUrl: requiredEnv('VM_PROVISIONER_API_BASE_URL').replace(/\/$/, ''),
  token: requiredEnv('VM_PROVISIONER_TOKEN'),
  pollIntervalMs: integerEnv('VM_PROVISIONER_POLL_INTERVAL_MS', 3000, 500, 60_000),
  templateVmid: integerEnv('PVE_TEMPLATE_VMID', 9000, 100, 999_999_999),
  storage: safeNameEnv('PVE_STORAGE', 'local-lvm'),
  vmidMin: integerEnv('PVE_VM_ID_MIN', 200, 100, 999_999_999),
  vmidMax: integerEnv('PVE_VM_ID_MAX', 299, 100, 999_999_999),
  vmNamePrefix: safeNameEnv('PVE_VM_NAME_PREFIX', 'sa-auto'),
  guestIps: parseIpPool(requiredEnv('PVE_GUEST_IP_POOL')),
  cidrPrefix: integerEnv('PVE_GUEST_CIDR_PREFIX', 24, 8, 30),
  gateway: ipv4Env('PVE_GUEST_GATEWAY'),
  nameserver: ipv4Env('PVE_NAMESERVER'),
  tailscaleIp: ipv4Env('PVE_TAILSCALE_IP'),
  tunnelPortMin: integerEnv('PVE_TUNNEL_PORT_MIN', 23000, 1024, 65_535),
  tunnelPortMax: integerEnv('PVE_TUNNEL_PORT_MAX', 23099, 1024, 65_535),
  bootstrapPrivateKeyPath: absolutePathEnv('PVE_BOOTSTRAP_PRIVATE_KEY_PATH'),
  bootstrapPublicKeyPath: absolutePathEnv('PVE_BOOTSTRAP_PUBLIC_KEY_PATH'),
  workerPublicKeyPath: absolutePathEnv('PVE_WORKER_PUBLIC_KEY_PATH'),
  credentialRef: requiredEnv('SSH_CREDENTIAL_REF'),
  templateVersion: safeNameEnv('PVE_TEMPLATE_VERSION', 'ubuntu-2404-v1'),
  l2NftTable: safeNameEnv('PVE_L2_NFT_TABLE', 'sa_vm_l2'),
  l2MacSet: safeNameEnv('PVE_L2_MAC_SET', 'vm_macs'),
  l2IpSet: safeNameEnv('PVE_L2_IP_SET', 'vm_ips'),
  maxRunningVms: integerEnv('PVE_MAX_RUNNING_VMS', 2, 1, 20),
  minAvailableMemoryMib: integerEnv('PVE_MIN_AVAILABLE_MEMORY_MIB', 2048, 512, 1_048_576),
  minStorageFreeGib: integerEnv('PVE_MIN_STORAGE_FREE_GIB', 20, 1, 1_048_576),
};

if (config.vmidMin > config.vmidMax) throw new Error('PVE_VM_ID_MIN must not exceed PVE_VM_ID_MAX');
if (config.tunnelPortMin > config.tunnelPortMax) {
  throw new Error('PVE_TUNNEL_PORT_MIN must not exceed PVE_TUNNEL_PORT_MAX');
}
if ((config.vmidMax - config.vmidMin) > (config.tunnelPortMax - config.tunnelPortMin)) {
  throw new Error('The tunnel port range must cover the configured VM ID range');
}

const knownHostsPath = '/etc/server-assistant/provisioner_known_hosts';

await preflight();
console.log('server-assistant Proxmox provisioner is ready');
void pollForever();

async function pollForever() {
  for (;;) {
    try {
      const claimed = await apiRequest<ProvisionerClaimResponse>('/api/provisioner/requests/claim', {
        method: 'POST',
        body: JSON.stringify({ supportsPracticeReset: true }),
      });
      if (claimed.request) {
        await handleRequest(claimed.request);
        continue;
      }
    } catch (error) {
      console.error('provisioner poll failed', messageFrom(error));
    }
    await delay(config.pollIntervalMs);
  }
}

async function handleRequest(request: NonNullable<ProvisionerClaimResponse['request']>) {
  if (request.operation === 'practice-reset') {
    await handlePracticeReset(request);
    return;
  }

  let vmid: number | undefined = request.proxmoxVmid;
  let vmName: string | undefined = request.vmName;
  let guestIp: string | undefined = request.guestIp;
  try {
    if (request.operation === 'start') {
      if (vmid === undefined || !guestIp) throw new ProvisioningError('INVALID_START_REQUEST');
      await startExistingVm(vmid, guestIp);
      await apiRequest(`/api/provisioner/requests/${request.id}/start-complete`, { method: 'POST' });
      console.log(`lifecycle request ${request.id}: VM ${vmid} started`);
      return;
    }
    if (request.operation === 'stop') {
      if (vmid === undefined) throw new ProvisioningError('INVALID_STOP_REQUEST');
      await stopExistingVm(vmid);
      await apiRequest(`/api/provisioner/requests/${request.id}/stop-complete`, { method: 'POST' });
      console.log(`lifecycle request ${request.id}: VM ${vmid} stopped`);
      return;
    }

    await assertResourceBudget();
    const inventory = await readVmInventory();
    vmid = chooseVmid(inventory.map((vm) => vm.vmid));
    vmName = `${config.vmNamePrefix}-${vmid}`;
    guestIp = await chooseGuestIp(inventory.map((vm) => vm.vmid));
    const tunnelPort = chooseTunnelPort(vmid);
    await assertPortFree(tunnelPort);

    console.log(`provisioning request ${request.id}: cloning VM ${vmid} (${guestIp})`);
    await run('/usr/sbin/qm', [
      'clone', String(config.templateVmid), String(vmid),
      '--name', vmName,
      '--full', '1',
      '--storage', config.storage,
    ], 15 * 60_000);

    await run('/usr/sbin/qm', [
      'set', String(vmid),
      '--ciuser', 'ubuntu',
      '--sshkeys', config.bootstrapPublicKeyPath,
      '--ipconfig0', `ip=${guestIp}/${config.cidrPrefix},gw=${config.gateway}`,
      '--nameserver', config.nameserver,
      '--onboot', '0',
    ], 60_000);

    await ensureVmNetworkAccess(vmid, guestIp);
    await assertResourceBudget();
    await run('/usr/sbin/qm', ['start', String(vmid)], 120_000);
    await waitForBootstrapSsh(guestIp);
    await bootstrapWorkerAccount(guestIp);

    const hostKeyLine = await scanHostKey(guestIp);
    const hostFingerprint = fingerprintFromKnownHostLine(hostKeyLine);
    await installTunnelService(vmid, guestIp, tunnelPort, hostKeyLine);

    const completion: ProvisionerCompletionRequest = {
      proxmoxVmid: vmid,
      vmName,
      guestIp,
      sshHost: config.tailscaleIp,
      sshPort: tunnelPort,
      sshUsername: 'sa-worker',
      credentialRef: config.credentialRef,
      hostFingerprint,
      templateVersion: config.templateVersion,
    };
    await apiRequest(`/api/provisioner/requests/${request.id}/complete`, {
      method: 'POST',
      body: JSON.stringify(completion),
    });
    console.log(`provisioning request ${request.id}: VM ${vmid} is ready`);
  } catch (error) {
    const errorCode = classifyError(error);
    console.error(`provisioning request ${request.id} failed: ${errorCode}`, messageFrom(error));
    if (vmid !== undefined) await stopFailedVm(vmid);
    const failure: ProvisionerFailureRequest = {
      errorCode,
      ...(vmid !== undefined ? { proxmoxVmid: vmid } : {}),
      ...(vmName ? { vmName } : {}),
      ...(guestIp ? { guestIp } : {}),
    };
    try {
      await apiRequest(`/api/provisioner/requests/${request.id}/fail`, {
        method: 'POST',
        body: JSON.stringify(failure),
      });
    } catch (reportError) {
      console.error(`failed to report provisioning error for ${request.id}`, messageFrom(reportError));
    }
  }
}

async function handlePracticeReset(request: NonNullable<ProvisionerClaimResponse['request']>) {
  let errorCode: string | null = null;
  try {
    await retirePracticeVm(request.proxmoxVmid, request.vmName, request.guestIp);
  } catch (error) {
    errorCode = classifyError(error);
    console.error(`practice reset ${request.id} failed: ${errorCode}`, messageFrom(error));
  }

  for (let attempt = 0; ; attempt++) {
    try {
      await apiRequest(`/api/provisioner/practice-resets/${request.id}/finish`, {
        method: 'POST',
        body: JSON.stringify({ errorCode }),
      });
      return;
    } catch (error) {
      if (attempt >= 2) throw error;
      await delay(config.pollIntervalMs);
    }
  }
}

async function retirePracticeVm(vmid: number | undefined, name: string | undefined, guestIp: string | undefined) {
  if (vmid === undefined || !Number.isInteger(vmid) || vmid < config.vmidMin || vmid > config.vmidMax
    || vmid === config.templateVmid || name !== `${config.vmNamePrefix}-${vmid}` || !guestIp || !config.guestIps.includes(guestIp)) {
    throw new ProvisioningError('INVALID_PRACTICE_RESET_VM');
  }

  const inventory = await readVmInventory();
  if (inventory.some(vm => vm.vmid === vmid)) {
    const { stdout: vmConfig } = await run('/usr/sbin/qm', ['config', String(vmid)], 30_000);
    const vmName = /^name:[ \t]*(\S+)$/m.exec(vmConfig)?.[1];
    const vmIp = /^ipconfig0:[ \t]*ip=([^/,]+)\//m.exec(vmConfig)?.[1];
    const mac = /^net0:[ \t]*virtio=([0-9a-f]{2}(?::[0-9a-f]{2}){5})(?:,|$)/im.exec(vmConfig)?.[1];
    if (vmName !== name || vmIp !== guestIp || !mac || /^template:[ \t]*1\b/m.test(vmConfig)) {
      throw new ProvisioningError('PRACTICE_RESET_VM_MISMATCH');
    }
    await stopExistingVm(vmid);
    const tap = `"tap${vmid}i0"`;
    await ensureNftSetElement(config.l2MacSet, `${tap} . ${mac}`, false);
    await ensureNftSetElement(config.l2IpSet, `${tap} . ${guestIp}`, false);
    await run('/usr/sbin/qm', ['destroy', String(vmid)], 180_000);
    if ((await readVmInventory()).some(vm => vm.vmid === vmid)) {
      throw new ProvisioningError('PRACTICE_RESET_VM_STILL_PRESENT');
    }
  }

  const service = tunnelServiceName(vmid);
  await run('/usr/bin/systemctl', ['disable', '--now', service], 60_000, true);
  const tunnel = await run('/usr/bin/systemctl', ['is-active', service], 30_000, true);
  if (['active', 'activating', 'reloading', 'deactivating'].includes(tunnel.stdout.trim())) {
    throw new ProvisioningError('PRACTICE_RESET_TUNNEL_RUNNING');
  }
  await rm(`/etc/systemd/system/${service}`, { force: true });
  await run('/usr/bin/systemctl', ['daemon-reload'], 30_000);

  const knownHost = await run('/usr/bin/ssh-keygen', ['-F', guestIp, '-f', knownHostsPath], 30_000, true);
  if (knownHost.exitCode === 0) await run('/usr/bin/ssh-keygen', ['-R', guestIp, '-f', knownHostsPath], 30_000);
}

async function startExistingVm(vmid: number, guestIp: string) {
  await assertResourceBudget();
  await ensureVmNetworkAccess(vmid, guestIp);
  await run('/usr/sbin/qm', ['start', String(vmid)], 120_000);
  await waitForBootstrapSsh(guestIp);
  await bootstrapWorkerAccount(guestIp);
  await run('/usr/bin/systemctl', ['enable', '--now', tunnelServiceName(vmid)], 60_000);
}

async function stopExistingVm(vmid: number) {
  await run('/usr/bin/systemctl', ['disable', '--now', tunnelServiceName(vmid)], 60_000, true);
  const initialStatus = await run('/usr/sbin/qm', ['status', String(vmid)], 30_000);
  if (initialStatus.stdout.includes('stopped')) return;
  const shutdown = await run('/usr/sbin/qm', ['shutdown', String(vmid), '--timeout', '30'], 45_000, true);
  if (shutdown.exitCode !== 0) await run('/usr/sbin/qm', ['stop', String(vmid)], 45_000);
  const status = await run('/usr/sbin/qm', ['status', String(vmid)], 30_000);
  if (!status.stdout.includes('stopped')) throw new ProvisioningError('PVE_STOP_FAILED');
}

async function preflight() {
  if (process.platform !== 'linux') throw new Error('The Proxmox provisioner must run on Linux');
  if (typeof process.getuid !== 'function' || process.getuid() !== 0) {
    throw new Error('The Proxmox provisioner must run as root');
  }
  await Promise.all([
    access('/usr/sbin/qm', constants.X_OK),
    access('/usr/bin/ssh', constants.X_OK),
    access('/usr/bin/ssh-keygen', constants.X_OK),
    access('/usr/bin/ssh-keyscan', constants.X_OK),
    access('/usr/bin/systemctl', constants.X_OK),
    access('/usr/sbin/nft', constants.X_OK),
    access(config.bootstrapPrivateKeyPath, constants.R_OK),
    access(config.bootstrapPublicKeyPath, constants.R_OK),
    access(config.workerPublicKeyPath, constants.R_OK),
  ]);
  await mkdir('/etc/server-assistant', { recursive: true, mode: 0o700 });
  const template = await run('/usr/sbin/qm', ['config', String(config.templateVmid)], 30_000);
  if (!/^template:\s*1$/m.test(template.stdout)) throw new Error('PVE_TEMPLATE_VMID is not a template');
  await Promise.all([
    run('/usr/sbin/nft', ['list', 'set', 'bridge', config.l2NftTable, config.l2MacSet], 30_000),
    run('/usr/sbin/nft', ['list', 'set', 'bridge', config.l2NftTable, config.l2IpSet], 30_000),
  ]);
}

async function ensureVmNetworkAccess(vmid: number, guestIp: string) {
  const vmConfig = await run('/usr/sbin/qm', ['config', String(vmid)], 30_000);
  const guestMac = /^net0:\s*virtio=([0-9a-f]{2}(?::[0-9a-f]{2}){5})(?:,|$)/im.exec(vmConfig.stdout)?.[1];
  if (!guestMac) throw new ProvisioningError('PVE_VM_MAC_MISSING');

  const tapName = `tap${vmid}i0`;
  await ensureNftSetElement(config.l2MacSet, `"${tapName}" . ${guestMac.toLowerCase()}`);
  await ensureNftSetElement(config.l2IpSet, `"${tapName}" . ${guestIp}`);
}

async function ensureNftSetElement(setName: string, element: string, present = true) {
  const current = await run('/usr/sbin/nft', [
    'list', 'set', 'bridge', config.l2NftTable, setName,
  ], 30_000);
  if (current.stdout.toLowerCase().includes(element.toLowerCase()) === present) return;

  await runWithInput(
    '/usr/sbin/nft',
    ['-f', '-'],
    `${present ? 'add' : 'delete'} element bridge ${config.l2NftTable} ${setName} { ${element} }\n`,
    30_000,
  );
}

async function assertResourceBudget() {
  const inventory = await readVmInventory();
  const runningCount = inventory.filter((vm) => vm.status === 'running').length;
  if (runningCount >= config.maxRunningVms) {
    throw new ProvisioningError('RUNNING_VM_LIMIT_REACHED');
  }

  const memoryInfo = await readFile('/proc/meminfo', 'utf8');
  const availableKib = Number(/^MemAvailable:\s+(\d+)\s+kB$/m.exec(memoryInfo)?.[1] ?? 0);
  const template = await run('/usr/sbin/qm', ['config', String(config.templateVmid)], 30_000);
  const templateMemoryMib = Number(/^memory:\s*(\d+)$/m.exec(template.stdout)?.[1] ?? 2048);
  const requiredKib = (config.minAvailableMemoryMib + templateMemoryMib) * 1024;
  if (!availableKib || availableKib < requiredKib) {
    throw new ProvisioningError('INSUFFICIENT_HOST_MEMORY');
  }

  // PVE 9's pvesm status reports capacity columns in KiB and does not accept
  // the --bytes option, so compare the reported available KiB directly.
  const storage = await run('/usr/sbin/pvesm', ['status', '--storage', config.storage], 30_000);
  const dataLine = storage.stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).at(-1);
  const columns = dataLine?.split(/\s+/) ?? [];
  const availableStorageKib = Number(columns[5] ?? 0);
  if (!availableStorageKib || availableStorageKib < config.minStorageFreeGib * 1024 ** 2) {
    throw new ProvisioningError('INSUFFICIENT_HOST_STORAGE');
  }
}

async function readVmInventory() {
  const result = await run('/usr/sbin/qm', ['list'], 30_000);
  return result.stdout.split(/\r?\n/).slice(1).map((line) => line.trim()).filter(Boolean).map((line) => {
    const columns = line.split(/\s+/);
    return { vmid: Number(columns[0]), status: columns[2] ?? 'unknown' };
  }).filter((vm) => Number.isInteger(vm.vmid));
}

function chooseVmid(usedVmids: number[]) {
  const used = new Set(usedVmids);
  for (let candidate = config.vmidMin; candidate <= config.vmidMax; candidate += 1) {
    if (!used.has(candidate)) return candidate;
  }
  throw new ProvisioningError('VM_ID_POOL_EXHAUSTED');
}

async function chooseGuestIp(vmids: number[]) {
  const used = new Set<string>();
  for (const vmid of vmids) {
    const result = await run('/usr/sbin/qm', ['config', String(vmid)], 30_000);
    for (const match of result.stdout.matchAll(/ip=(\d{1,3}(?:\.\d{1,3}){3})\//g)) {
      if (match[1]) used.add(match[1]);
    }
  }
  for (const candidate of config.guestIps) {
    if (used.has(candidate)) continue;
    const ping = await run('/usr/bin/ping', ['-c', '1', '-W', '1', candidate], 5_000, true);
    if (ping.exitCode !== 0) return candidate;
  }
  throw new ProvisioningError('GUEST_IP_POOL_EXHAUSTED');
}

function chooseTunnelPort(vmid: number) {
  const port = config.tunnelPortMin + (vmid - config.vmidMin);
  if (port > config.tunnelPortMax) throw new ProvisioningError('TUNNEL_PORT_POOL_EXHAUSTED');
  return port;
}

async function assertPortFree(port: number) {
  const result = await run('/usr/bin/ss', ['-H', '-ltn'], 30_000);
  if (result.stdout.split(/\r?\n/).some((line) => line.includes(`:${port} `))) {
    throw new ProvisioningError('TUNNEL_PORT_IN_USE');
  }
}

async function waitForBootstrapSsh(ip: string) {
  const deadline = Date.now() + 5 * 60_000;
  while (Date.now() < deadline) {
    const result = await run('/usr/bin/ssh', bootstrapSshArgs(ip, ['true']), 15_000, true);
    if (result.exitCode === 0) return;
    await delay(5000);
  }
  throw new ProvisioningError('GUEST_SSH_TIMEOUT');
}

async function bootstrapWorkerAccount(ip: string) {
  const workerPublicKey = (await readFile(config.workerPublicKeyPath, 'utf8')).trim();
  if (!/^ssh-ed25519\s+[A-Za-z0-9+/=]+(?:\s+.*)?$/.test(workerPublicKey)) {
    throw new ProvisioningError('INVALID_WORKER_PUBLIC_KEY');
  }
  const encodedKey = Buffer.from(workerPublicKey).toString('base64');
  const lessonHelper = await readFile(new URL('../../../ops/server-assistant-nginx-lesson', import.meta.url), 'utf8');
  const encodedHelper = Buffer.from(lessonHelper).toString('base64');
  const script = `set -eu
id sa-worker >/dev/null 2>&1 || useradd --create-home --shell /bin/bash sa-worker
install -d -o sa-worker -g sa-worker -m 0700 /home/sa-worker/.ssh
printf '%s' '${encodedKey}' | base64 -d > /home/sa-worker/.ssh/authorized_keys
chown sa-worker:sa-worker /home/sa-worker/.ssh/authorized_keys
chmod 0600 /home/sa-worker/.ssh/authorized_keys
printf '%s' '${encodedHelper}' | base64 -d > /usr/local/sbin/server-assistant-nginx-lesson
chown root:root /usr/local/sbin/server-assistant-nginx-lesson
chmod 0755 /usr/local/sbin/server-assistant-nginx-lesson
cat > /usr/local/sbin/server-assistant-nginx-install <<'SCRIPT'
#!/bin/sh
set -eu
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y nginx
systemctl enable --now nginx
SCRIPT
chown root:root /usr/local/sbin/server-assistant-nginx-install
chmod 0755 /usr/local/sbin/server-assistant-nginx-install
cat > /etc/sudoers.d/server-assistant-nginx <<'SUDOERS'
sa-worker ALL=(root) NOPASSWD: /usr/local/sbin/server-assistant-nginx-install
sa-worker ALL=(root) NOPASSWD: /usr/local/sbin/server-assistant-nginx-lesson prepare, /usr/local/sbin/server-assistant-nginx-lesson start, /usr/local/sbin/server-assistant-nginx-lesson enable, /usr/local/sbin/server-assistant-nginx-lesson enable-now
sa-worker ALL=(root) NOPASSWD: /usr/local/sbin/server-assistant-nginx-lesson reset, /usr/local/sbin/server-assistant-nginx-lesson apt-update, /usr/local/sbin/server-assistant-nginx-lesson install, /usr/local/sbin/server-assistant-nginx-lesson publish
SUDOERS
chown root:root /etc/sudoers.d/server-assistant-nginx
chmod 0440 /etc/sudoers.d/server-assistant-nginx
visudo -cf /etc/sudoers.d/server-assistant-nginx
`;
  await runWithInput('/usr/bin/ssh', bootstrapSshArgs(ip, ['sudo', '/bin/bash', '-s']), script, 120_000);
}

function bootstrapSshArgs(ip: string, remoteCommand: string[]) {
  return [
    '-i', config.bootstrapPrivateKeyPath,
    '-o', 'BatchMode=yes',
    '-o', 'IdentitiesOnly=yes',
    '-o', 'StrictHostKeyChecking=accept-new',
    '-o', `UserKnownHostsFile=${knownHostsPath}`,
    '-o', 'ConnectTimeout=10',
    `ubuntu@${ip}`,
    ...remoteCommand,
  ];
}

async function scanHostKey(ip: string) {
  const result = await run('/usr/bin/ssh-keyscan', ['-T', '5', '-t', 'ed25519', ip], 15_000);
  const line = result.stdout.split(/\r?\n/).find((candidate) => candidate && !candidate.startsWith('#'));
  if (!line) throw new ProvisioningError('HOST_KEY_SCAN_FAILED');
  return line;
}

function fingerprintFromKnownHostLine(line: string) {
  const encodedKey = line.trim().split(/\s+/)[2];
  if (!encodedKey) throw new ProvisioningError('HOST_KEY_SCAN_FAILED');
  return `SHA256:${createHash('sha256').update(Buffer.from(encodedKey, 'base64')).digest('base64').replace(/=+$/, '')}`;
}

async function installTunnelService(vmid: number, guestIp: string, port: number, hostKeyLine: string) {
  await appendFile(knownHostsPath, `${hostKeyLine}\n`, { encoding: 'utf8', mode: 0o600 });
  const serviceName = tunnelServiceName(vmid);
  const servicePath = `/etc/systemd/system/${serviceName}`;
  const unit = `[Unit]
Description=Server Assistant SSH tunnel for VM ${vmid}
Wants=network-online.target tailscaled.service
After=network-online.target tailscaled.service

[Service]
Type=simple
User=root
ExecStart=/usr/bin/ssh -i ${config.bootstrapPrivateKeyPath} -N -g -o BatchMode=yes -o IdentitiesOnly=yes -o ExitOnForwardFailure=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=${knownHostsPath} -o ConnectTimeout=10 -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -L ${config.tailscaleIp}:${port}:127.0.0.1:22 ubuntu@${guestIp}
Restart=always
RestartSec=5
TimeoutStopSec=15

[Install]
WantedBy=multi-user.target
`;
  await writeFile(servicePath, unit, { encoding: 'utf8', mode: 0o644, flag: 'wx' });
  await run('/usr/bin/systemctl', ['daemon-reload'], 30_000);
  await run('/usr/bin/systemctl', ['enable', '--now', serviceName], 60_000);
}

function tunnelServiceName(vmid: number) {
  return `server-assistant-vm-${vmid}-tunnel.service`;
}

async function stopFailedVm(vmid: number) {
  await run('/usr/bin/systemctl', ['disable', '--now', tunnelServiceName(vmid)], 60_000, true);
  const status = await run('/usr/sbin/qm', ['status', String(vmid)], 30_000, true);
  if (!status.stdout.includes('running')) return;
  const shutdown = await run('/usr/sbin/qm', ['shutdown', String(vmid), '--timeout', '30'], 45_000, true);
  if (shutdown.exitCode !== 0) await run('/usr/sbin/qm', ['stop', String(vmid)], 45_000, true);
}

async function apiRequest<T = void>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`${config.apiBaseUrl}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'x-provisioner-token': config.token,
      ...init.headers,
    },
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Provisioner API ${response.status}: ${body.slice(0, 500)}`);
  }
  if (response.status === 204) return undefined as T;
  return await response.json() as T;
}

async function run(
  file: string,
  args: string[],
  timeoutMs: number,
  allowFailure = false,
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  return runWithInput(file, args, undefined, timeoutMs, allowFailure);
}

function runWithInput(
  file: string,
  args: string[],
  input: string | undefined,
  timeoutMs: number,
  allowFailure = false,
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
    child.once('error', reject);
    child.once('close', (code) => {
      clearTimeout(timer);
      const result = {
        stdout: Buffer.concat(stdout).toString('utf8'),
        stderr: Buffer.concat(stderr).toString('utf8'),
        exitCode: code ?? -1,
      };
      if (!allowFailure && result.exitCode !== 0) {
        reject(new Error(`${file} exited ${result.exitCode}: ${result.stderr.slice(0, 1000)}`));
        return;
      }
      resolve(result);
    });
    if (input === undefined) child.stdin.end();
    else child.stdin.end(input);
  });
}

class ProvisioningError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

function classifyError(error: unknown) {
  if (error instanceof ProvisioningError) return error.code;
  const message = messageFrom(error).toLowerCase();
  if (message.includes('clone')) return 'PVE_CLONE_FAILED';
  if (message.includes('qm') && message.includes('start')) return 'PVE_START_FAILED';
  if (message.includes('systemctl')) return 'TUNNEL_SERVICE_FAILED';
  if (message.includes('nft')) return 'PVE_NETWORK_ALLOWLIST_FAILED';
  if (message.includes('ssh')) return 'GUEST_SSH_FAILED';
  return 'PROVISIONING_FAILED';
}

function requiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function integerEnv(name: string, fallback: number, minimum: number, maximum: number) {
  const raw = process.env[name]?.trim();
  const value = raw ? Number(raw) : fallback;
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${name} must be an integer between ${minimum} and ${maximum}`);
  }
  return value;
}

function safeNameEnv(name: string, fallback: string) {
  const value = process.env[name]?.trim() || fallback;
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(value)) throw new Error(`${name} is invalid`);
  return value;
}

function absolutePathEnv(name: string) {
  const value = requiredEnv(name);
  if (!value.startsWith('/')) throw new Error(`${name} must be an absolute path`);
  return value;
}

function ipv4Env(name: string) {
  const value = requiredEnv(name);
  ipToInteger(value);
  return value;
}

function parseIpPool(value: string) {
  const parts = value.split('-', 2).map((part) => part.trim());
  const startText = parts[0];
  const endText = parts[1] || startText;
  if (!startText || !endText) throw new Error('PVE_GUEST_IP_POOL is invalid');
  const start = ipToInteger(startText);
  const end = ipToInteger(endText);
  if (start > end || end - start > 255) throw new Error('PVE_GUEST_IP_POOL must contain at most 256 addresses');
  return Array.from({ length: end - start + 1 }, (_, index) => integerToIp(start + index));
}

function ipToInteger(value: string) {
  const octets = value.split('.').map(Number);
  if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) {
    throw new Error(`Invalid IPv4 address: ${value}`);
  }
  const [first, second, third, fourth] = octets as [number, number, number, number];
  return (((first * 256 + second) * 256 + third) * 256 + fourth) >>> 0;
}

function integerToIp(value: number) {
  return [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join('.');
}

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function delay(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
