# Proxmox VM自動作成

この機能は、空きVMがない学習セッションに対して、ProxmoxのCloud-InitテンプレートからUbuntu VMを作成します。ブラウザとVercelのフロントにはProxmox認証情報、秘密鍵、Supabaseのsecret keyを置きません。

## 現在確認済みの実機前提

- Proxmoxノード: `pve`
- Cloud-Initテンプレート: VM 9000 `ubuntu-2404-template`
- ストレージ: `local-lvm`
- VMネットワーク: `vmbr1` / `10.10.10.0/24`
- ゲートウェイ: `10.10.10.1`
- VM 101、102は既存テストVMとして保持する
- VM 9000は停止状態のテンプレートとして保持する

2026-12-17の実機確認ではホストメモリは7.5GiB、VM102だけが2GiBで稼働し、利用可能メモリは4.8GiBでした。このため、既定値は同時稼働VMを最大2台、VM起動後に最低2GiBをホストへ残す設定です。

## 動作

1. APIは既存の停止済み自動作成VMを先に探す。
2. 見つかれば`start`要求を作り、新規クローンを作らず再利用する。
3. 見つからない場合だけ`create`要求を作る。
4. PVEホスト上の専用プロビジョナーが起動台数、メモリ、ストレージを確認する。
5. 条件を満たす場合だけVM 9000をフルクローンし、Cloud-InitのIPとSSH鍵を設定して起動する。
6. 固定のブートストラップ処理で`sa-worker`と許可済みNginxヘルパーだけを設定する。
7. TailscaleアドレスへSSHトンネルを作り、ホスト鍵フィンガープリントと接続先をDBへ登録する。
8. セッション終了時は`stop`要求を作り、自動作成VMを停止してRAMを解放する。VMディスクは削除せず、次回再利用する。

作成、起動、停止の失敗はDBへ失敗として記録し、成功として扱いません。失敗後のVMは自動削除せず、停止を試みたうえで管理者確認対象として残します。

## 安全条件

- `qm`へ渡すVMID、名前、IP、ポートは設定範囲からプロビジョナーが決定する。
- ブラウザがシェルコマンド、VMID、IPを指定するAPIはない。
- プロビジョナーAPIは`VM_PROVISIONER_TOKEN`でSSHワーカーとは分離する。
- 自動作成VMの`onboot`は無効にする。
- 起動中VM数が`PVE_MAX_RUNNING_VMS`以上なら拒否する。
- 起動後の推定空きメモリが`PVE_MIN_AVAILABLE_MEMORY_MIB`を下回る場合は拒否する。
- `local-lvm`の空き容量が`PVE_MIN_STORAGE_FREE_GIB`未満ならクローンを拒否する。
- 自動削除は行わない。

## 必要な環境変数

値はリポジトリへコミットしません。全項目はルートの`.env.example`を参照してください。

API側:

- `SSH_TEST_AUTO_PROVISION`
- `SSH_NGINX_ALLOW_PROVISIONED_VMS`
- `VM_PROVISION_LAB_HOST_NAME`
- `VM_PROVISIONER_TOKEN`

PVEプロビジョナー側:

- `VM_PROVISIONER_API_BASE_URL`
- `VM_PROVISIONER_TOKEN`
- `PVE_TEMPLATE_VMID`
- `PVE_STORAGE`
- `PVE_VM_ID_MIN` / `PVE_VM_ID_MAX`
- `PVE_GUEST_IP_POOL`（発表用は `10.10.10.20-10.10.10.22` の3アドレスに限定）
- `PVE_GUEST_GATEWAY` / `PVE_NAMESERVER`
- `PVE_TAILSCALE_IP`
- `PVE_TUNNEL_PORT_MIN` / `PVE_TUNNEL_PORT_MAX`
- `PVE_BOOTSTRAP_PRIVATE_KEY_PATH` / `PVE_BOOTSTRAP_PUBLIC_KEY_PATH`
- `PVE_WORKER_PUBLIC_KEY_PATH`
- `PVE_L2_NFT_TABLE` / `PVE_L2_MAC_SET` / `PVE_L2_IP_SET`
- `PVE_MAX_RUNNING_VMS`
- `PVE_MIN_AVAILABLE_MEMORY_MIB`
- `PVE_MIN_STORAGE_FREE_GIB`

## PVEへの配置（許可後のみ）

リポジトリをビルドした成果物を`/opt/server-assistant`へ配置し、秘密値は`/etc/server-assistant/provisioner.env`へ保存します。systemd定義のひな形は`ops/provisioner/server-assistant-provisioner.service`です。

PVE 9 / Debian 13の標準Node.js 20は、このリポジトリの要件（Node.js 22.12以上）を満たしません。PVEの標準パッケージを置き換えず、公式Node.js 22バイナリを`/opt/node-v22`へ分離配置し、サービスは`/opt/node-v22/bin/node`を直接使用します。

サービスを有効化する前に、次を個別に確認します。

- PVE上のNode.jsがリポジトリの要求バージョンを満たす
- APIの接続先がPVEから到達可能
- `PVE_WORKER_PUBLIC_KEY_PATH`にコマンドワーカーの公開鍵だけがある
- IPプールがDHCPや固定IPと重複しない
- トンネルポート範囲が他サービスと重複しない
- PVE内のL2送信元検証テーブルとMAC/IPセットが存在する
- `PVE_MIN_STORAGE_FREE_GIB`を満たす

systemdサービスは`qm`、systemd、ゲスト初期設定を実行するためrootで動作します。その代わり、ブラウザ入力をコマンドへ渡さず、VMID・IP・ポートを設定範囲から内部選択し、固定処理以外を実行しない設計です。

## まだ実環境で未確認の項目

- 新しいマイグレーションの開発Supabaseへの適用
- PVEでのプロビジョナー起動
- VM 9000からの実クローン
- IPプール、SSHトンネル用ポート範囲が学校ネットワークで許可されていること
- セッション終了後の自動停止と次回再起動
- Proxmox再起動後の復旧

許可が確認できるまではマイグレーション適用やPVEへのsystemdサービス配置を行いません。
