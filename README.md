# server-assistant

ゲーム感覚でLinuxコマンドを学びながら、実際のUbuntuサーバー構築を体験するモバイルファーストの学習アプリです。

## 構成

- `apps/web`: React + TypeScript + Vite + Tailwind CSS + Motion
- `apps/ssh-test-web`: 既存フロントと分離したSSH・Nginx実連携テスト画面
- `apps/ssh-viewer-web`: Vercel向けの読み取り専用スマホビューアー
- `apps/provisioner`: PVEホスト上で動く許可リスト式VMライフサイクルワーカー
- `apps/api`: Node.js + Express + TypeScript
- `apps/worker`: SSH実行を担当する常駐Node.jsワーカー
- `packages/shared`: API・レッスン・ジョブの共通型
- `content/lessons`: Gitで管理するレッスンJSON

## 必要環境

- Node.js 22.12以上
- npm 11以上を推奨

## 開発

```bash
npm install
Copy-Item .env.example .env
npm run dev
```

- Web: <http://localhost:5173>
- API health check: <http://localhost:3001/api/health>
- SSH実連携テスト（独立アプリ）: <http://localhost:5174>
- SSHコマンドビューアー（読み取り専用）: <http://localhost:5175>

### ログイン機能の開発設定

Supabaseで開発用プロジェクトを作成し、プロジェクトURLとPublishable keyを`.env`へ設定します。

```dotenv
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

`VITE_`が付く値はブラウザへ配信されるため、Publishable keyだけを使用します。Secret keyやService role keyを`VITE_`変数へ設定してはいけません。接続情報が未設定のローカル環境では、ログイン画面からダッシュボードの表示確認だけを行えるプレビューモードになります。

ログイン後のAPI疎通確認には、SupabaseのアクセストークンをBearerトークンとして`GET /api/me`へ送ります。APIはSupabaseへ問い合わせ、利用者が有効かを確認します。

## 検証

```bash
npm run lint
npm run typecheck
npm run build
```

## セキュリティ方針

- SSH認証情報とSupabaseの秘密キーをブラウザへ渡さない
- ブラウザから受け取った任意コマンドを直接実行しない
- レッスンの操作IDをワーカー側の許可済みコマンドへ変換する
- SSH接続時に既知のホスト鍵を検証する
- 実行時間、出力量、同時実行数を制限する

VM 102へのSSH接続と、許可済みWeb操作によるNginxのインストール・自動起動テストの設定手順は`docs/ssh-test.md`を参照してください。実機で未確認の結果を成功として扱わないでください。

## 設計資料

- `docs/architecture.md`: 利用セッション別VMと復旧方針
- `docs/database-design.md`: Supabaseのテーブル、RLS、VM割り当て設計
- `supabase/migrations/202612100001_initial_schema.sql`: 初期DBマイグレーション
- `supabase/migrations/202612170001_ssh_test_pipeline.sql`: SSHジョブのclaim・完了処理
- `docs/ssh-test.md`: 独立テスト画面、環境変数、VM 102のNginxテスト手順
- `docs/ssh-viewer.md`: スマホビューアーのローカル確認とVercel引き継ぎ手順
- `docs/vm-auto-provisioning.md`: VM自動作成・停止・再利用の安全条件と導入手順
