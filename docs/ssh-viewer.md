# スマホ用SSHコマンドビューアー

`apps/ssh-viewer-web`は、PCの独立テスト画面で実行したSSHジョブをスマホから確認する読み取り専用Viteアプリです。コマンド実行APIやボタンは持たず、Supabase Authでログインした本人の`command_jobs`と`command_results`だけを直接読み取ります。

## 表示内容

- 最新ジョブのコマンド名
- `queued` / `running` / `succeeded` / `failed` / `timed_out`
- stdout / stderr
- exit code、実行時間、出力切り詰め状態
- 1秒間隔の自動更新

取得に失敗した場合や設定がない場合はエラーを表示し、モック結果は生成しません。

## セキュリティ

- Vercelへ設定するのは`VITE_SUPABASE_URL`と`VITE_SUPABASE_PUBLISHABLE_KEY`だけ
- `SUPABASE_SECRET_KEY`、`SSH_WORKER_TOKEN`、SSH秘密鍵は設定しない
- Supabase RLSとテーブル権限により、認証ユーザーは本人のジョブと結果だけをSELECTできる
- ビューアーはINSERT、UPDATE、DELETE、RPC、ローカルAPI呼び出しを行わない
- コマンド出力へ秘密情報を含む操作は、今後もワーカーの許可リストへ追加しない

## ローカル確認

リポジトリルートで実行します。

```bash
npm install
npm run dev:ssh-viewer
```

閲覧画面: `http://localhost:5175`

既存の`.env`に次の2つが必要です。

```text
VITE_SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY
```

## Vercel引き継ぎ設定

GitHubリポジトリをVercelへ接続し、モノレポのルートをリポジトリ直下にします。

```text
Install Command:
npm install

Build Command:
npm run build:ssh-viewer

Output Directory:
apps/ssh-viewer-web/dist
```

VercelのProductionとPreviewへ、次の環境変数だけを登録します。

```text
VITE_SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY
```

環境変数の値を変更した場合は再デプロイが必要です。ログイン後にPCでコマンドを実行し、スマホ側へ1秒程度で状態と結果が反映されることを確認します。

## 未実施

- Vercelプロジェクトの作成とGitHub連携
- 本番URLでのスマホ実機表示
- Supabase Authの本番URL設定確認
- 友達が制作中のフロントへのデザイン統合
