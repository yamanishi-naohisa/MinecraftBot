# Gemini API 設定手順

## ステップ1: Google AI StudioでAPIキーを取得

1. ブラウザで以下のURLを開きます：
   - https://aistudio.google.com/app/apikey

2. Googleアカウントでログインします（未ログインの場合）

3. 「Create API Key」ボタンをクリックします

4. プロジェクトを選択します（新規作成も可能）
   - 既存のプロジェクトを選択するか
   - 「Create new project」で新規作成

5. APIキーが表示されたら、**すぐにコピー**します
   - ⚠️ **重要**: この画面でしか表示されません。後で確認できません。

## ステップ2: .envファイルの作成・設定

1. プロジェクトルート（`minecraft-bot`フォルダ）に`.env`ファイルを作成します

2. 以下の内容を記述します：

```env
# Google Gemini API
GEMINI_API_KEY=ここに取得したAPIキーを貼り付け
```

**例**:
```env
GEMINI_API_KEY=AIzaSyAbc123Xyz456Def789Ghi012Jkl345Mno
```

3. ファイルを保存します

## ステップ3: 必要なパッケージのインストール

以下のコマンドを実行して、Gemini API用のパッケージをインストールします：

```bash
npm install @google/generative-ai
```

## ステップ4: config.yamlの確認

`config.yaml`の`ai`セクションが以下のようになっていることを確認します：

```yaml
ai:
  provider: "gemini"
  apiKey: "${GEMINI_API_KEY}"
  model: "gemini-pro"
  temperature: 0.7
  maxTokens: 2000
```

## ステップ5: 動作確認

設定が完了したら、ボットを起動して動作確認します：

```bash
npm start
```

## トラブルシューティング

### APIキーが無効と表示される場合

1. `.env`ファイルのAPIキーが正しく設定されているか確認
2. APIキーに余分なスペースや改行が含まれていないか確認
3. Google AI StudioでAPIキーが有効になっているか確認

### リクエスト制限エラーが出る場合

- Gemini APIの無料枠は1分あたり約15リクエストです
- 連続してリクエストを送信しすぎないように注意してください
- エラーが出た場合は、少し待ってから再試行してください

## 参考リンク

- [Google AI Studio](https://aistudio.google.com/)
- [Gemini API ドキュメント](https://ai.google.dev/docs)
- [Node.js SDK ドキュメント](https://ai.google.dev/tutorials/node_quickstart)

