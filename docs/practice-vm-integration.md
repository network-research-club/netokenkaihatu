# 練習画面と実VMの接続

## 全11問版

メイン画面にログインすると演習VMの確保・起動を始めます。画面の移動や再読み込みでは同じVMを使い、プロフィールの「ログアウト」でVMの返却を受け付けた後にログアウトします。ブラウザを閉じるだけでは返却されません。スマホ用プレビューから新しくVMを確保することはありません。

「Webサーバー構築」は問1〜11を実機で行えます。最初に問を開くと演習の準備を自動で始め、選んだ問に必要なNginxの状態と、自分が実機に保存した直近のページ本文を復元します。準備が完了したらコマンドを実行できます。問6の入力は200バイトまでの本文で、VM上にHTMLとして保存されます。

MAPは演習ジョブの後に、Nginxの設定ファイル、問6の下書き、問7の公開ページを実機で確認して更新します。確認結果がない項目は未確認と表示します。ファイル状態の表示には、APIとSSHワーカーの両方で最新版が必要です。

### 学習履歴と演習VMを初期化する

演習VMを確保した状態で、プロフィールの「学習履歴と演習VMを初期化」を選びます。「初期化する」を押すと、現在の演習VMを削除し、本人の「Webサーバー構築」の進捗・コマンド結果・下書きを消去します。次の演習VMはテンプレートから新しく作成されます。処理中のコマンドがある場合は、完了後に操作してください。VMの削除に失敗した場合は履歴が残り、同じ画面から再試行できます。

本番で利用するには `202612190003_web_practice_reset.sql` を適用し、PC側のAPI、Proxmox側のプロビジョナー、本番の画面とAPIを更新してください。VMの削除を処理するのは、初期化対応を通知するプロビジョナーです。更新作業だけで学習履歴やVMが削除されることはありません。

1. 既存の学習API・ワーカー・VM連携のマイグレーションが適用済みの開発DBに、`202612190002_web_server_course.sql` を追加で適用します。
2. PVEではプロビジョナーの最新版をビルドし、`apps/provisioner/dist/index.js` と `ops/server-assistant-nginx-lesson` を通常の配置先に更新してサービスを再起動します。VMはプロビジョナー経由で停止状態から起動させます。起動時にゲスト内の固定ヘルパーが更新されます。
3. `LEARNER_VM_ENABLED=true` を指定した環境でメイン画面、APIとSSHワーカーを起動します。Supabase認証済みのユーザーが利用できます。利用者ごとのセッション所有権とVM容量制限は維持されます。
4. 問11は実機のNginxから取得したHTMLを、同じアカウントでログインしたスマホに表示します。スマホから到達できるフロントと同一オリジンの `/api` を用意してください。PCは `localhost` から演習を進められます。スマホ用リンクのホストはスマホから到達可能なフロントに置き換えます。スマホで「表示を確認した」を押し、元の問11で「確認結果を取得」を押します。

問11で配信するのは、認証済みの所有者が取得したVMのHTTP応答です。VMのポート公開は不要です。ページ作成、配置、HTTP確認は固定のSSH操作で、受け取った本文をシェルとして実行しません。

### PVEへ配備ファイルを転送したあと

`web-practice-pve.tgz` をPVEの `/root/` に送信し、稼働中の演習が終了してから以下を実行します。チェックサムは配布時に提示された値を使います。

```bash
(
  set -eu
  cd /root
  printf '%s  %s\n' '<配布時のSHA-256>' 'web-practice-pve.tgz' | sha256sum -c -
  stage=$(mktemp -d /tmp/sa-web-practice.XXXXXX)
  tar -xzf web-practice-pve.tgz -C "$stage"
  /opt/node-v22/bin/node --check "$stage/apps/provisioner/dist/index.js"
  sh -n "$stage/ops/server-assistant-nginx-lesson"
  base=/opt/server-assistant
  backup=$(mktemp -d "$base/web-practice-backup.XXXXXX")
  cp -a "$base/apps/provisioner/dist/index.js" "$base/ops/server-assistant-nginx-lesson" "$backup/"
  install -m 0755 "$stage/ops/server-assistant-nginx-lesson" "$base/ops/"
  install -m 0644 "$stage/apps/provisioner/dist/index.js" "$base/apps/provisioner/dist/"
  systemctl restart server-assistant-provisioner.service
  systemctl is-active server-assistant-provisioner.service
)
```

ローカルでは、起動済みの同じポートの開発サーバーを終了してから、Git Bashのターミナルを2つ使います。

```bash
npm run build -w @server-assistant/shared
LEARNER_VM_ENABLED=true npm run dev:ssh-test
```

```bash
npm run dev -w @server-assistant/web -- --strictPort
```

以下は問4だけを接続した時点の配備・実機確認記録です。

対象はログイン後の「Webサーバー・問4」です。友達の画面構成を保ち、`VMを準備する` → VM確保／自動作成または再起動 → Nginxの演習準備 → コマンド実行 → 実際の出力・状態表示 → 終了時のVM停止、の順に動きます。

問5とログインなしのプレビューは引き続き模擬演習です。問4では準備前・観測失敗時の状態を未確認として表示し、成功判定は実ジョブの成功とNginxの実観測に限ります。

## 配備

1. Supabaseの開発環境へ `supabase/migrations/202612190001_practice_vm_bridge.sql` を適用します。既存マイグレーションを再実行しないでください。
2. プロビジョナーをビルドし、PVEへ `apps/provisioner/dist/` と `ops/server-assistant-nginx-lesson` を更新します。既存サービスを再起動します。
3. 既存VMは停止中から再起動させます。更新したプロビジョナーが固定ヘルパーと専用sudo権限を配置します。実行中のVMへはこの変更は遡及しません。
4. APIとSSHワーカーが動くPCの `.env` に `LEARNER_VM_ENABLED=true` を設定して再起動します。初期値はfalseです。`SSH_TEST_ALLOWED_USER_IDS` は開発用SSHテスト画面専用です。正式な学習画面はSupabase認証済みユーザーが利用できます。
5. `npm ci`、`npm run build:ssh-test`、`npm run dev:ssh-test` でAPI・SSHワーカーを起動し、別ターミナルで `npm run dev -w @server-assistant/web` を実行します。

新しい秘密値は不要です。既存のSupabase設定、`SSH_*`、`VM_PROVISION_LAB_HOST_NAME`、PVE側の`VM_PROVISIONER_*`設定を再利用します。ブラウザへ渡すのは従来どおり`VITE_SUPABASE_URL`と`VITE_SUPABASE_PUBLISHABLE_KEY`だけです。

## 契約

- `GET /api/practice/config`: 配備の有効状態。
- `POST /api/sessions`: `lessonId: intro-web-server`。同じユーザーの同じ演習は再利用し、別演習との二重割り当てを拒否。
- `GET /api/sessions/:id`: 起動待ちの状態取得。最大15分待ち、失敗を成功扱いしません。
- `POST /api/sessions/:id/prepare`: 同一セッション内で一度だけNginxをインストールし、停止・自動起動無効へ初期化。ジョブ出力を確認します。
- `POST /api/sessions/:id/jobs`: 既存の `stepId,input,requestId`。許可されるのは既存レッスンに定義したstart、enable、enable --nowのみ。任意のシェル入力は渡しません。
- `GET /api/jobs/:id`: 所有者限定のstdout、stderr、終了コード、実観測状態。
- `POST /api/sessions/:id/end`: 実行中コマンド／起動処理があれば拒否。解放後に既存プロビジョナーがVMを停止します。

新しいSQL関数はservice roleだけが実行できます。準備完了はDBでも検証し、準備APIを飛ばしたコマンド投入を拒否します。固定ヘルパーはroot所有で、sudo許可はprepare/start/enable/enable-nowの完全一致のみです。

## 検証と未確認事項

`node tests/practice-vm.mjs` は隔離したPGlite上で割り当て、起動、初期化、コマンド、所有者検証、要求IDの再利用、進捗、停止、再利用、ブラウザロールの実行拒否を検証します（テスト用に`@electric-sql/pglite`が必要）。これは実VM成功の証拠ではありません。

配備後は問4で準備 → start → enableの状態と出力を確認し、終了後にPVEのVM停止・トンネル停止を確認してください。新しい作成経路と既存VM再利用経路の両方が対象です。学校回線・実機電源の許可と状態は従来どおり運用者が確認します。
