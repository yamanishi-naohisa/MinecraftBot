const ServerManager = require('./ServerManager');
const ClientLauncher = require('./ClientLauncher');
const ConfigManager = require('../config/ConfigManager');

class AutoStarter {
  constructor() {
    this.configManager = new ConfigManager();
    this.serverManager = null;
    this.clientLauncher = null;
  }

  /**
   * すべてを自動起動
   */
  async startAll() {
    try {
      console.log('=== 自動起動開始 ===\n');

      // 設定を読み込み
      const config = this.configManager.load();
      console.log('✓ 設定ファイルを読み込みました\n');

      // サーバーマネージャーを初期化
      this.serverManager = new ServerManager(this.configManager);

      // サーバーが既に起動しているか確認
      if (await this.serverManager.isServerRunning()) {
        console.log('✓ サーバーは既に起動しています\n');
      } else {
        // サーバーを起動
        const serverStarted = await this.serverManager.startServer();
        if (!serverStarted) {
          throw new Error('サーバーの起動に失敗しました');
        }
        console.log('');
      }

      // クライアントを起動（設定されている場合）
      const clientConfig = config.client;
      if (clientConfig && clientConfig.autoLaunch !== false) {
        this.clientLauncher = new ClientLauncher(this.configManager);
        await this.clientLauncher.launchClient();
        console.log('');
      }

      console.log('=== 自動起動完了 ===');
      return true;

    } catch (error) {
      console.error('自動起動エラー:', error.message);
      throw error;
    }
  }

  /**
   * すべてを停止
   */
  async stopAll() {
    console.log('\n=== 自動停止開始 ===');

    if (this.clientLauncher) {
      this.clientLauncher.killClient();
    }

    if (this.serverManager) {
      this.serverManager.stopServer();
    }

    console.log('=== 自動停止完了 ===');
  }
}

module.exports = AutoStarter;

