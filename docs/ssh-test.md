# SSH実連携テスト画面

`apps/ssh-test-web`は、友達が制作中の新フロントへ変更を加えずに、認証済みブラウザ → Express API → Supabaseジョブ → SSHワーカー → Ubuntu VM 102 の経路を確認するための独立アプリです。

画面はモック出力を生成しません。`stdout`、`stderr`、終了コード、状態は`command_jobs` / `command_results`に保存された値だけを表示します。

## セキュリティ境界

- ブラウザはSupabase Publishable keyとログイン後のアクセストークンだけを使う
- ジョブ作成APIはアクセストークンを検証し、ログインユーザーのIDでジョブを作る
- ブラウザから任意のシェル文字列を受け取らず、`action_id`だけを受け取る
- ワーカーはコード内の許可リストから`whoami`、`hostname`、`pwd`、Nginx操作へ変換する
- Nginx操作は`SSH_TEST_VM_NAME`と`SSH_NGINX_ALLOWED_VM_NAME`が一致する場合だけAPIに公開する
- Supabase Secret keyはExpress APIだけが持つ
- SSH秘密鍵はワーカーのローカルファイルだけに置く
- APIとワーカー間は専用の`SSH_WORKER_TOKEN`で認証する
- ワーカーはSSHホスト鍵のSHA-256 fingerprintを必ず検証する

## 必要な環境変数

値は`.env`または配備先のシークレット設定へ保存し、Gitへコミットしません。

### ブラウザへ配信してよい値

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

### Express APIだけが持つ値

- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SECRET_KEY`
- `SSH_TEST_VM_NAME`（DBの`vm_instances.name`と一致させる）
- `SSH_TEST_VM_LABEL`（画面表示用。例: `Ubuntu VM 101`）
- `SSH_TEST_ALLOWED_USER_IDS`（利用を許可するSupabase Auth user UUID。複数はカンマ区切り）
- `SSH_NGINX_ALLOWED_VM_NAME`（Nginx変更を明示的に許可するVM名。VM 102の`SSH_TEST_VM_NAME`と一致させる）
- `SSH_WORKER_TOKEN`
- `WEB_ORIGIN`
- `PORT`

### SSHワーカーだけが持つ値

- `SSH_WORKER_API_BASE_URL`
- `SSH_WORKER_TOKEN`（API側と同じ、十分に長いランダム値）
- `SSH_PRIVATE_KEY_PATH`（秘密鍵ファイルの絶対パス）
- `SSH_CREDENTIAL_REF`（DBの`vm_instances.credential_ref`と一致させる）
- `SSH_KNOWN_HOST_FINGERPRINT`（`SHA256:...`形式）
- `SSH_WORKER_POLL_INTERVAL_MS`
- `SSH_CONNECT_TIMEOUT_MS`
- `SSH_COMMAND_TIMEOUT_MS`
- `SSH_INSTALL_TIMEOUT_MS`（Nginxインストール用。最大300000ms）

`SUPABASE_SECRET_KEY`、`SSH_WORKER_TOKEN`、秘密鍵を`VITE_*`へ設定してはいけません。

通常の`npm run dev`は既存フロントとAPIだけを起動し、SSHワーカーを起動しません。秘密情報がない友達のフロント開発を妨げないためです。実連携テスト時だけ`npm run dev:ssh-test`を使います。

## Supabase準備

1. 開発用Supabaseプロジェクトへ、次の順でマイグレーションを適用する。
   - `supabase/migrations/202612100001_initial_schema.sql`
   - `supabase/migrations/202612170001_ssh_test_pipeline.sql`
2. VM 102を`lab_hosts`と`vm_instances`へ登録する。
3. `lab_hosts.status`を`online`、`vm_instances.status`を`available`にする。
4. `vm_instances.name`を`SSH_TEST_VM_NAME`、`credential_ref`を`SSH_CREDENTIAL_REF`と一致させる。
5. `ssh_host`には、ワーカーを動かすマシンから到達できるVM 102のアドレスを設定する。

秘密鍵そのものやパスワードは、上記テーブルへ登録しません。

## VM 102のNginx操作準備

ワーカーへ一般的なパスワードなしsudoを与えず、root所有の固定ヘルパーだけを許可します。まず`ops/server-assistant-nginx-install`をVM 102へ転送し、VM 102のコンソールまたは管理者SSHで次を行います。

```bash
sudo install -o root -g root -m 0755 /tmp/server-assistant-nginx-install /usr/local/sbin/server-assistant-nginx-install
echo '<SSHユーザー名> ALL=(root) NOPASSWD: /usr/local/sbin/server-assistant-nginx-install' \
  | sudo tee /etc/sudoers.d/server-assistant-nginx >/dev/null
sudo chmod 0440 /etc/sudoers.d/server-assistant-nginx
sudo visudo -cf /etc/sudoers.d/server-assistant-nginx
rm /tmp/server-assistant-nginx-install
```

`<SSHユーザー名>`は`vm_instances.ssh_username`と同じ値へ置き換えます。ヘルパーは固定引数で`apt-get update`、`apt-get install -y nginx`、`systemctl enable --now nginx`だけを行います。

`.env`では`SSH_TEST_VM_NAME`と`SSH_NGINX_ALLOWED_VM_NAME`を、同じVM 102のDB名に設定します。一致しない場合、Nginxボタンは画面に表示されません。

## Proxmox上のSSHトンネル

現在の開発環境では、Tailscale側の`100.93.23.47:22103`をVM 102のSSHへ転送します。設定例は`ops/vm102-ssh-tunnel.service`です。IPアドレス、ポート、SSHユーザー、鍵パスは環境固有なので、別環境へコピーする前に必ず確認してください。

Proxmoxで次のように配置します。

```bash
install -o root -g root -m 0644 \
  ops/vm102-ssh-tunnel.service \
  /etc/systemd/system/vm102-ssh-tunnel.service
systemd-analyze verify /etc/systemd/system/vm102-ssh-tunnel.service
systemctl daemon-reload
systemctl enable --now vm102-ssh-tunnel.service
```

確認コマンド:

```bash
systemctl is-enabled vm102-ssh-tunnel.service
systemctl is-active vm102-ssh-tunnel.service
ss -ltnp | grep ':22103'
journalctl -u vm102-ssh-tunnel.service -n 20 --no-pager
```

`StrictHostKeyChecking=yes`を使用するため、VM 102のホスト鍵が`/root/.ssh/known_hosts`へ事前登録されている必要があります。VM 102が停止中はサービスが再試行し、VM 102を手動起動するとトンネルが復旧します。電源異常への配慮から、VM 102自体のProxmox起動時自動起動は現在有効化していません。

## 起動

```bash
npm install
Copy-Item .env.example .env
npm run dev:ssh-test
```

- SSH test Web: `http://localhost:5174`
- API health check: `http://localhost:3001/api/health`

独立画面でSupabase Authの既存アカウントへログインします。認証設定がない場合は画面を無効化し、プレビューやモックジョブを作りません。

本番構成でワーカーをNEC側に置く場合、Web/APIとワーカーを別プロセスで起動できます。

```bash
npm run build:ssh-test
npm run start -w @server-assistant/api
npm run start -w @server-assistant/worker
```

## 実機確認手順

1. NECとVM 102の電源状態を目視・コンソールで確認する。
2. ワーカーマシンからVM 102へ、同じユーザー・秘密鍵・ホスト鍵で手動SSHできることを確認する。
3. API health checkが成功することを確認する。
4. ワーカーの起動ログに`server-assistant SSH worker is ready`が出ることを確認する。
5. `http://localhost:5174`で`whoami`を実行し、`queued → running → succeeded/failed`の状態遷移を見る。
6. `hostname`と`pwd`も実行し、stdout、stderr、exit codeが実機の結果と一致するか確認する。
7. 「Nginxをインストールして自動起動」を実行し、最大310秒の範囲で実ジョブの完了を待つ。
8. 「NginxとローカルHTTP応答を確認」を実行し、`enabled`、`active`、`HTTP check: ok`を確認する。
9. DBでジョブ所有者、割り当てVM、結果が同じユーザーへ関連付いていることを確認する。
10. 「セッション終了・VM解放」を押し、実行中ジョブがない場合だけセッションが`ended`、割り当てが`released`、VMが`available`へ変わることを確認する。

## セッション終了とVM解放

`POST /api/ssh-test/session/end`は、ログインユーザー自身の`ssh-test`セッションだけを終了します。処理は`release_ssh_test_session` RPCの1トランザクションで行われます。

- 実行中ジョブがある場合はHTTP 409で拒否し、VMを解放しない
- 待機中ジョブは`cancelled`へ変更する
- セッションを`ended`、割り当てを`released`へ変更する
- 対象VMが安全な稼働状態の場合だけ`available`へ戻す
- 同じ終了要求を繰り返しても、解放対象がなければ`released: false`を返す

ブラウザのタブ終了やログアウトでは自動解放しません。コマンド実行中の誤解放を避けるため、独立テスト画面の明示ボタンからだけ要求します。

失敗や待機上限超過を成功として扱いません。画面のエラー、`worker_error_code`、API/ワーカーログを記録してください。

現段階の画面は誤操作範囲を小さくするため、API側で設定したVM 102の1台だけを対象にします。VM選択UIはまだ追加しません。

## 既存フロントへの統合

友達が制作中の新フロントからは、独立テスト画面のUIを取り込まず、次のAPI契約だけを再利用します。

1. レッスンJSONの`actionId`を`POST /api/ssh-test/jobs`相当の認証済みジョブ作成APIへ送る
2. 返されたジョブIDを`GET /api/ssh-test/jobs/:jobId`相当の所有者限定APIで追跡する
3. 完了後の`stdout`、`stderr`、終了コードを練習画面へ表示する

テスト専用の`lesson_id = ssh-test`と固定VM設定は、本番統合時に通常の学習セッション／VM割り当てへ置き換えます。ジョブ、結果、ワーカーの契約はそのまま利用できます。

## 電源・学校回線への配慮

- 原因未特定の電源異常が再発した場合は、連続再起動や無人での通電を避け、学校担当者の確認を優先する
- 学校ネットワークや外部回線で常駐通信・ポート公開を行う前に、学校と回線事業者の許可範囲を確認する
- 外部からVMのSSHポートを直接公開せず、ワーカーから内部VMへの接続に限定する
- 許可が確認できない間は、ローカル／閉域でのAPI・DB検証までに留める

## 2026-12-17の実機確認結果

開発用SupabaseとUbuntu VM 102（`sa-test02`）を使い、独立テスト画面から次を実確認しました。

- Supabaseマイグレーション適用と、VM 102の`lab_hosts` / `vm_instances`登録
- `whoami`: `sa-worker`、exit 0、stderrなし
- `hostname`: `sa-test02`、exit 0、stderrなし
- Nginx `1.24.0-2ubuntu7.23`のインストール、systemd enable、起動
- 最終検証: `enabled`、`active`、`HTTP check: ok`、exit 0

初回の`apt-get update`はUbuntu公式ミラーの同期中によりexit 100で失敗しました。失敗結果をジョブへ保存・表示したうえで再実行し、2回目に成功しています。失敗を成功として扱う処理やモック出力は使用していません。

## 現時点で未確認の項目

- NEC実機の電源異常の原因と、長時間連続稼働の安全性
- 学校／回線事業者が常駐ワーカー通信を許可しているか
- Proxmox本体を実際に再起動した場合のTailscale・SSHトンネル復旧（サービス単体の再起動復旧は確認済み）
- 本番Supabase環境へのマイグレーション適用
- VM 101との実連携（今回の実機確認対象はVM 102のみ）

これらは今回確認した開発環境の成功とは別の確認項目です。
