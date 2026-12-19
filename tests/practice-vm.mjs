/* global console, crypto */
// Isolated SQL verification; never connects to the real Supabase or Proxmox.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
const row = async (sql, args = []) => (await db.query(sql, args)).rows[0];
try {
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key,raw_user_meta_data jsonb,email text); create function auth.uid() returns uuid language sql as 'select current_setting(''app.uid'')::uuid';");
  for (const f of fs.readdirSync('supabase/migrations').sort()) await db.exec(fs.readFileSync('supabase/migrations/' + f, 'utf8'));
  const user = (await row("insert into auth.users(id,email) values(gen_random_uuid(),'learner@test') returning id")).id;
  const other = (await row("insert into auth.users(id,email) values(gen_random_uuid(),'other@test') returning id")).id;
  const host = (await row("insert into lab_hosts(name,host_type,status,capacity_vms) values('pve','shared','online',2) returning id")).id;
  const vm = (await row("insert into vm_instances(lab_host_id,name,status,ssh_host,ssh_username,provider,provider_instance_id,private_ip,power_state) values($1,'sa-auto-200','available','test','sa-worker','proxmox','200','10.10.10.20','stopped') returning id", [host])).id;
  const session = await row("select * from start_practice_session($1,'pve')", [user]);
  assert.equal((await row("select * from start_practice_session($1,'pve')", [user])).id, session.id);
  assert.equal((await row('select count(*)::int n from vm_provision_requests')).n, 1);
  const start = await row('select * from claim_next_vm_lifecycle_request()');
  assert.equal(start.operation, 'start');
  assert.equal(start.proxmox_vmid, 200);
  await assert.rejects(row('select end_practice_session($1,$2)', [other, session.id]), /SESSION_NOT_FOUND/);
  await assert.rejects(row('select end_practice_session($1,$2)', [user, session.id]), /SESSION_PROVISIONING/);
  await row('select complete_vm_start_request($1)', [start.request_id]);
  const enqueue = (action, step, requestId = crypto.randomUUID()) => row(
    'select * from enqueue_practice_command($1,$2,$3,$4,$5,$6)', [user, session.id, step, action, 'test input', requestId]);
  await assert.rejects(enqueue('nginx.start', 'start-nginx'), /PREPARATION_REQUIRED/);
  await assert.rejects(enqueue('shell.anything', 'bad'), /COMMAND_NOT_ALLOWED/);
  const prep = await enqueue('nginx.lesson-prepare', 'prepare-nginx', session.id);
  assert.equal((await enqueue('nginx.lesson-prepare', 'prepare-nginx', session.id)).id, prep.id);
  const claim = () => row('select * from claim_practice_command_job()');
  assert.equal((await claim()).job_id, prep.id);
  assert.equal(await claim(), undefined);
  await assert.rejects(row('select end_practice_session($1,$2)', [user, session.id]), /SESSION_HAS_RUNNING_JOB/);
  const complete = (id, active, enabled) => row(
    "select complete_practice_command_job($1,'succeeded',0,'real stdout','',false,42,null,$2)",
    [id, { nginx: { active, enabled } }]);
  await complete(prep.id, false, false);
  const requestId = crypto.randomUUID();
  const job = await enqueue('nginx.enable-now', 'enable-nginx-now', requestId);
  assert.equal((await enqueue('nginx.enable-now', 'enable-nginx-now', requestId)).id, job.id);
  assert.equal((await claim()).job_id, job.id);
  await complete(job.id, true, true);
  assert.deepEqual((await row('select completed_step_ids from lesson_progress where user_id=$1', [user])).completed_step_ids, ['question-4']);
  await row('select end_practice_session($1,$2)', [user, session.id]);
  await row('select end_practice_session($1,$2)', [user, session.id]);
  const stop = await row('select * from claim_next_vm_lifecycle_request()');
  assert.equal(stop.operation, 'stop');
  await row('select complete_vm_stop_request($1)', [stop.request_id]);
  assert.deepEqual(await row('select status,power_state from vm_instances where id=$1', [vm]), { status: 'available', power_state: 'stopped' });
  const reused = await row("select * from start_practice_session($1,'pve')", [user]);
  assert.notEqual(reused.id, session.id);
  assert.equal((await row('select * from claim_next_vm_lifecycle_request()')).proxmox_vmid, 200);
  await db.exec('set role authenticated');
  await assert.rejects(row('select * from claim_practice_command_job()'), /permission denied/);
  await assert.rejects(row("select * from start_practice_session($1,'pve')", [user]), /permission denied/);
  console.log('Practice VM: allocation, preparation, execution, ownership, idempotency, progress, release and reuse OK');
} finally { await db.close(); }
