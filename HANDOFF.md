# HANDOFF — NAS上のClaude Codeコンテナ 認証トラブル対応の引き継ぎ

作成日: 2026-08-28
作成元: claude.ai/code リモートセッション(リポジトリ: yamanishi-naohisa/MinecraftBot, ブランチ: claude/homenet-ds423-access-yzcr3s)

このファイルは、Synology NAS上で動くClaude Codeコンテナのログイン問題への対応経緯と、今後の再発防止策の現在状態をまとめた引き継ぎ書です。MinecraftBotのコード自体には変更を加えていません。

## 環境の全体像

- **NAS**: Synology DS423。Tailscale経由でのみ到達可能。
  - DSMのURL: `http://homenet-ds423.tail2a0906.ts.net:5000`(Tailscaleのtailnet `tail2a0906.ts.net` 内からのみアクセス可)
- **Claude Codeコンテナ**: コンテナ名 `claude-nao`(Container Manager管理)。
  - コンテナID(当時): `168e5e22c42829a00f99476cbdd3213f9a3418e71b7340ead12ad99943f3ba89`
  - 主なボリュームマウント:
    - `/volume1/docker/ClaudeCode/workspace` → `/workspace`
    - `/volume1/docker/ClaudeCode/.claude` → `/root/.claude`(認証情報・設定の永続化先)
    - `/volume1/docker/ClaudeCode/cache` → `/root/.cache`
    - `/volume1/docker/ClaudeCode` → `/volume1/docker/ClaudeCode`
    - `/var/run/docker.sock` → `/var/run/docker.sock`
    - ほか `/volume1/music`, `/volume1/video`, `/volume1/photo`, `/volume1/homes`, `/volume1/docker/AITrade`, `/volume1/docker/AIAssistant`, `/volume1/docker/gpxtool`, `/volume1/docker/MailSystem`, `/volume1/docker/tools`
  - 公開ポート: 3002, 5274
  - コンテナ内でClaude Codeが**リモートコントロールモード**で常駐しており、claude.ai/code の環境
    `https://claude.ai/code?environment=env_01GBkL54uJ9L3foubbnrS8tN` として接続される
    (表示名の候補: 「リモートコントロール名の変更」「Voice to Home プロジェクト」、Capacity 3/32)。

## 発生した問題

- claude.ai/code から `claude-nao` 環境にメッセージを送ると
  「**claude-naoのClaude Codeに再度サインインする必要があります。ターミナルで /login を実行してください**」
  というエラーが出て使えなくなった。原因はコンテナ内Claude Codeの認証トークン(OAuth)の期限切れ。
- クラウド側のセッションからはNAS(tailnet内)へ到達できないため、代行不可。ユーザー自身によるコンテナ内での `/login` 再実行が必要だった。

## 対応の経緯と現在の状態

1. DSM Container ManagerのWebターミナルをiPhoneのSafariから操作しようとしたが、
   **ソフトウェアキーボードが出ず文字入力ができない**(既知の問題)ため断念。
2. 代替として **Termius(iOS SSHアプリ)** をセットアップ:
   - DSMでSSHサービスを有効化(コントロールパネル → 端末とSNMP)
   - Termiusから `homenet-ds423.tail2a0906.ts.net` にDSM管理者アカウントでSSH接続(Tailscale ON)
   - `sudo docker exec -it claude-nao claude /login` を実行し、表示されたURLをブラウザで開いて認証、
     コードを貼り付けて**再ログイン完了**。
3. **現在の状態: 認証は復旧済み。claude.ai/code から claude-nao 環境が再び使える状態。**
   TermiusのSSH設定はユーザーのiPhoneに残っており、今後の復旧手段として利用可能。

## 未実施の再発防止策(次のタスク)

認証トークンの期限切れは今後も起こり得るため、**長期トークン(約1年有効)への切り替え**を推奨済みだが、
**まだ実施されていない**。手順:

1. トークン発行(TermiusからNASにSSHして実行):
   ```
   sudo docker exec -it claude-nao claude setup-token
   ```
   ブラウザ認証後に表示される `sk-ant-oat01-...` のトークンを控える(秘密情報。リポジトリ等に書かないこと)。
2. コンテナに環境変数を設定:
   - Container Managerで `claude-nao` を停止 → 設定を編集 → 環境タブ →
     `CLAUDE_CODE_OAUTH_TOKEN=<トークン>` を追加 → 起動
   - docker-composeで管理している場合は composeファイル(おそらく `/volume1/docker/ClaudeCode` 配下)の
     `environment:` に追記する方が、コンテナ再作成時にも消えないため望ましい。
3. 以後、期限切れによる `/login` 要求は約1年間発生しなくなる。切れたら同手順で再発行。

## 別環境で引き継ぐ際の注意

- この作業はNAS・コンテナの運用に関するもので、MinecraftBotリポジトリのコードとは無関係。
  コード変更はこのHANDOFF.mdの追加のみ。
- NASへの操作はTailscaleに参加したデバイス(ユーザーのスマホ/PC)からしか行えない。
  クラウド上のClaude Codeセッションからは到達不可なので、NAS上の操作は手順を提示して
  ユーザーに実行してもらう形になる。
- トークンやパスワード等の秘密情報は本ファイルに含めていない。今後も含めないこと。
