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
      console.error('ボットエラー:', err.message || err);
      
      // AggregateErrorの場合は、errors配列を確認
      let errorCode = err.code;
      let errorMessage = err.message || String(err);
      
      // AggregateErrorの場合、errors配列からエラーコードを取得
      if (err.errors && Array.isArray(err.errors) && err.errors.length > 0) {
        const firstError = err.errors[0];
        errorCode = firstError.code || errorCode;
        errorMessage = firstError.message || errorMessage;
      }
      
      // 接続関連のエラーのみ再接続を試行
      const isConnectionError = 
        errorCode === 'ECONNREFUSED' ||
        errorCode === 'ETIMEDOUT' ||
        errorMessage.includes('ECONNREFUSED') || 
        errorMessage.includes('timeout') ||
        errorMessage.includes('disconnect') ||
        errorMessage.includes('Connection refused');
      
      if (isConnectionError) {
        this.isConnecting = false;
        this.isConnected = false;
        
        if (this.reconnectAttempts < this.maxReconnectAttempts) {
          this.scheduleReconnect();
        } else {
          console.error('最大再接続試行回数に達しました');
        }
      } else {
        // その他のエラーはログに記録するだけ
        console.error('エラーが発生しましたが、接続は維持します:', errorMessage);
      }
    });

    this.bot.on('end', () => {
      console.log('ボットが切断されました');
      this.isConnected = false;
      this.isConnecting = false;

      // 手動で切断された場合は再接続しない
      // 自動再接続は、エラーによる切断の場合のみ
      // ここでは再接続を試行しない（エラーハンドラーで処理）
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
    // 最初の再接続は5秒後、その後は指数バックオフ（最大30秒）
    const delay = Math.min(this.reconnectDelay * this.reconnectAttempts, 30000);
    console.log(`[再接続] ${delay / 1000}秒後に再接続を試みます (試行 ${this.reconnectAttempts}/${this.maxReconnectAttempts})`);
    console.log(`[再接続] サーバーが起動していない可能性があります。サーバーを起動してください。`);

    setTimeout(() => {
      if (!this.isConnected && !this.isConnecting) {
        console.log(`[再接続] 再接続を試みます...`);
        this.connect().catch(err => {
          console.error('[再接続] 再接続に失敗しました:', err.message || err);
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

