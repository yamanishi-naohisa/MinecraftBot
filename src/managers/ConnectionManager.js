const mineflayer = require('mineflayer');

class ConnectionManager {
  constructor(config) {
    this.config = config;
    this.bot = null;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 10;
    this.reconnectDelay = 5000; // 5秒
    this.isConnecting = false;
    this.isConnected = false;
  }

  /**
   * サーバーに接続
   */
  connect() {
    if (this.isConnecting || this.isConnected) {
      console.log('既に接続中または接続済みです');
      return Promise.resolve(this.bot);
    }

    this.isConnecting = true;

    return new Promise((resolve, reject) => {
      try {
        const serverConfig = this.config.getSection('server');
        const botConfig = this.config.getSection('bot');

        console.log(`サーバーに接続中: ${serverConfig.host}:${serverConfig.port}`);

        this.bot = mineflayer.createBot({
          host: serverConfig.host,
          port: serverConfig.port,
          username: botConfig.username || 'BuildingBot',
          version: serverConfig.version,
          viewDistance: botConfig.viewDistance || 8
        });

        this.setupEventHandlers(resolve, reject);
      } catch (error) {
        this.isConnecting = false;
        reject(error);
      }
    });
  }

  /**
   * イベントハンドラーの設定
   */
  setupEventHandlers(resolve, reject) {
    this.bot.once('spawn', () => {
      console.log('✓ ボットがサーバーに参加しました');
      this.isConnecting = false;
      this.isConnected = true;
      this.reconnectAttempts = 0;
      resolve(this.bot);
    });

    this.bot.on('error', (err) => {
      console.error('ボットエラー:', err.message);
      this.isConnecting = false;
      this.isConnected = false;
      
      if (this.reconnectAttempts < this.maxReconnectAttempts) {
        this.scheduleReconnect();
      } else {
        console.error('最大再接続試行回数に達しました');
        reject(err);
      }
    });

    this.bot.on('end', () => {
      console.log('ボットが切断されました');
      this.isConnected = false;
      this.isConnecting = false;

      if (this.reconnectAttempts < this.maxReconnectAttempts) {
        this.scheduleReconnect();
      }
    });

    this.bot.on('kicked', (reason) => {
      console.log('ボットがキックされました:', reason);
      this.isConnected = false;
    });
  }

  /**
   * 再接続をスケジュール
   */
  scheduleReconnect() {
    this.reconnectAttempts++;
    const delay = this.reconnectDelay * this.reconnectAttempts;
    console.log(`${delay / 1000}秒後に再接続を試みます (試行 ${this.reconnectAttempts}/${this.maxReconnectAttempts})`);

    setTimeout(() => {
      if (!this.isConnected && !this.isConnecting) {
        this.connect().catch(err => {
          console.error('再接続に失敗しました:', err.message);
        });
      }
    }, delay);
  }

  /**
   * 手動で再接続
   */
  reconnect() {
    this.reconnectAttempts = 0;
    this.disconnect();
    return this.connect();
  }

  /**
   * サーバーから切断
   */
  disconnect() {
    if (this.bot) {
      this.bot.quit();
      this.bot = null;
    }
    this.isConnected = false;
    this.isConnecting = false;
  }

  /**
   * 接続状態を取得
   */
  getStatus() {
    return {
      isConnected: this.isConnected,
      isConnecting: this.isConnecting,
      reconnectAttempts: this.reconnectAttempts,
      bot: this.bot
    };
  }

  /**
   * ボットインスタンスを取得
   */
  getBot() {
    return this.bot;
  }
}

module.exports = ConnectionManager;

