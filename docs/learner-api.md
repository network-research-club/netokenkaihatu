# 問4の実機演習

ログイン後、問4で最初のコマンドを実行するとVMを確保する。プレビューと他の設問は模擬演習。ブラウザからは同一オリジンの /api を利用する。スマホにはHTTPSで配信する。

## 準備

1. 開発用Supabaseに初期スキーマ、202612170001、202612170002 の順に未適用分だけ適用する。
2. online の共有ホストに初期状態を確認した VM 101、102 だけを available として登録する。vm_instances.id の UUID と実機の対応表、秘密鍵、ホスト鍵、許可コマンドはワーカー担当が管理する。
3. ルートの .env に .env.example のSupabase設定と WORKER_TOKEN、WORKER_ID=mvp を設定する。ブラウザに秘密情報を渡さない。ワーカーとの通信はHTTPSまたはアクセスを制限したTailscaleを使う。
4. 下記の準備確認もワーカーに実装してから接続する。学習者のJWTとワーカー用Bearerトークンは別にする。

## ワーカー担当との接続手順

全て POST /api/worker/ 以下。Authorization: Bearer <WORKER_TOKEN> と Content-Type: application/json を付ける。単一ワーカーが順番に処理し、空なら次の種類も確認する。全て空なら約2秒待つ。

| 操作 | 入力 | 応答 |
| --- | --- | --- |
| preparations/claim | {claimId} | {id,vmInstanceId,allocationId} |
| preparations/:id/result | VmCheckResult | {accepted:true} |
| jobs/claim | WorkerClaimRequest | WorkerClaimResponse |
| jobs/:jobId/result | WorkerJobResult | {accepted:true} |
| resets/claim | {claimId} | {id,vmInstanceId,allocationId} |
| resets/:id/result | VmCheckResult | {accepted:true} |

型は packages/shared/src/worker.ts を参照。claimId は毎回新しい UUID を作り、応答が届かなかった場合だけ同じ値を使う。空は204。準備と初期化の id は取得時の claimId。準備は初期状態の確認、初期化は実際にVMを戻した後の確認。どちらも status=succeeded、sshReachable と nginxInstalled が true、nginxActive と nginxEnabled が false のときだけ成功。失敗時は管理者が確認する。受付の200はチェック合格を保証しない。

準備成功後に starting から active に変わる。jobs/claim だけでは starting のまま。nginx.start、nginx.enable、nginx.enable-now を固定コマンドに対応付ける。実行後に active と enabled をそれぞれ確認し、未確認は null。stdout と stderr は各 UTF-8 64 KiB まで。超過分はAPIでも切り詰める。結果本文は最大1 MiB。

キュー待ち30秒、実行30秒、結果送信猶予120秒。実行期限内の同一claim再取得では残り秒数を返す。ワーカーは実行済みなら保存した結果だけを再送する。同一結果の再送は200、不一致や期限切れは409。実行中のまま報告期限が過ぎた場合は次回の新規ジョブ取得時にVMを隔離する。自動再実行しない。準備や初期化の結果を失った場合も管理者が状態を確認する。

## 学習者API

- POST /api/sessions に {lessonId:"intro-web-server"} を渡す。既存セッションを再利用し、空きなしは409。
- GET /api/sessions/:id で active を待つ。
- POST /api/sessions/:id/jobs に {stepId,input,requestId} を渡す。stepId は start-nginx、enable-nginx、enable-nginx-now。入力はレッスンJSONと照合する。通信再試行時は同一requestIdを使う。
- GET /api/jobs/:id の result.observedState.nginx.active が true なら点灯。enabled も true なら web-server の question-4 を記録する。章全体の50XPは付与しない。GET /api/progress で復元する。
- POST /api/sessions/:id/end で待機中の処理を取り消し、実行中の結果を待って初期化対象にする。画面を閉じる前に演習内から終了する。タブ強制終了時の自動回収は未実装。

## ローカル検証

ビルド後にルートで node tests/learner-worker.mjs を実行する。SupabaseへのHTTP通信はテスト用サーバーに接続する。DBテストは npm install --no-save --package-lock=false @electric-sql/pglite@0.6.3 の後に node tests/lab-db.mjs を実行する。実際の認証とSSH疎通は別途確認する。
