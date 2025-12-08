const ConfigManager = require('./src/config/ConfigManager');
const ConnectionManager = require('./src/managers/ConnectionManager');
const ChatHandler = require('./src/handlers/ChatHandler');

class MinecraftBuildingBot {
  constructor() {
    this.configManager = new ConfigManager();
    this.connectionManager = null;
    this.chatHandler = null;
    this.bot = null;
  }

  /**
   * ボットを初期化
   */
  async initialize() {
    try {
      console.log('=== マインクラフトAI建築ボット 初期化中 ===');
      
      // 設定を読み込み
      const config = this.configManager.load();
      console.log('✓ 設定ファイルを読み込みました');

      // 接続管理を初期化
      this.connectionManager = new ConnectionManager(this.configManager);
      
      // サーバーに接続
      this.bot = await this.connectionManager.connect();
      
      // チャットハンドラーを初期化
      this.chatHandler = new ChatHandler(this.bot, this.configManager);
      
      // イベントリスナーの設定
      this.setupEventListeners();
      
      console.log('=== 初期化完了 ===');
      console.log(`ボット名: ${this.bot.username}`);
      console.log(`サーバー: ${config.server.host}:${config.server.port}`);
      
    } catch (error) {
      console.error('初期化エラー:', error);
      process.exit(1);
    }
  }

  /**
   * イベントリスナーの設定
   */
  setupEventListeners() {
    // チャットイベント
    this.bot.on('chat', (username, message) => {
      const result = this.chatHandler.onChat(username, message);
      
      if (result.isMentioned) {
        this.handleBuildingInstruction(result);
      }
    });

    // エラーイベント
    this.bot.on('error', (err) => {
      console.error('ボットエラー:', err);
    });

    // 終了イベント
    process.on('SIGINT', () => {
      console.log('\n終了シグナルを受信しました。ボットを切断します...');
      this.shutdown();
    });

    process.on('SIGTERM', () => {
      console.log('\n終了シグナルを受信しました。ボットを切断します...');
      this.shutdown();
    });
  }

  /**
   * 建築指示の処理（Phase 2で実装予定）
   */
  async handleBuildingInstruction(result) {
    const { username, instruction } = result;
    
    console.log(`[建築指示] ${username}: ${instruction}`);
    this.chatHandler.sendResponse(`了解しました！「${instruction}」を建築します。`);
    
    // TODO: Phase 2でAI統合と建築実行を実装
    // 1. AIコンテキストの構築
    // 2. AI API呼び出し
    // 3. 建築計画の生成
    // 4. 建築実行
  }

  /**
   * ボットをシャットダウン
   */
  shutdown() {
    if (this.connectionManager) {
      this.connectionManager.disconnect();
    }
    console.log('ボットを終了しました');
    process.exit(0);
  }
}

// メイン実行
if (require.main === module) {
  const bot = new MinecraftBuildingBot();
  bot.initialize().catch(error => {
    console.error('致命的なエラー:', error);
    process.exit(1);
  });
}

module.exports = MinecraftBuildingBot;

