/**
 * コマンドハンドラ
 * チャット以外の方法で指示を受け取る
 */

const readline = require('readline');
const fs = require('fs');
const path = require('path');

class CommandHandler {
  constructor(bot, logger = null) {
    this.bot = bot;
    this.logger = logger;
    this.rl = null;
    this.commandQueue = [];
    this.isProcessing = false;
    this.fileWatchPath = path.join(__dirname, '../../commands.txt');
    this.fileWatcher = null;
  }


  /**
   * HTTPサーバーモードを開始
   * @param {number} port - ポート番号（デフォルト: 3000）
   */
  startHttpServerMode(port = 3000) {
    const http = require('http');
    
    const server = http.createServer(async (req, res) => {
      // CORSヘッダーを設定
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

      if (req.method === 'OPTIONS') {
        res.writeHead(200);
        res.end();
        return;
      }

      if (req.method === 'POST' && req.url === '/command') {
        let body = '';
        req.on('data', chunk => {
          body += chunk.toString();
        });

        req.on('end', async () => {
          try {
            const data = JSON.parse(body);
            const command = data.command || data.message || '';
            const username = data.username || 'http_user';

            if (command) {
              const result = await this.processCommand(command, username);
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ success: true, result }));
            } else {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ success: false, error: 'コマンドが指定されていません' }));
            }
          } catch (error) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: error.message }));
          }
        });
      } else if (req.method === 'GET' && req.url === '/status') {
        // Botの現在の活動状況を取得
        let currentActivity = null;
        if (this.bot && this.bot.currentTask) {
          currentActivity = {
            task: this.bot.currentTask,
            isIdle: this.bot.isIdle || false
          };
        }
        
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ 
          status: 'running',
          bot: this.bot ? this.bot.username : 'not connected',
          currentActivity: currentActivity
        }));
      } else {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Not found' }));
      }
    });

    server.listen(port, () => {
      this.logger?.info(`HTTPサーバーを開始しました: http://localhost:${port}`);
      this.logger?.info('POST /command でコマンドを送信できます');
      this.logger?.info('GET /status でステータスを確認できます');
    });

    return server;
  }

  /**
   * コマンドを処理
   * @param {string} command - コマンド
   * @param {string} source - コマンドの送信元（'console', 'file', ユーザー名など）
   * @returns {Promise<Object>} 処理結果
   */
  async processCommand(command, source = 'unknown') {
    if (this.isProcessing) {
      this.commandQueue.push({ command, source });
      this.logger?.info(`コマンドをキューに追加しました: ${command} (送信元: ${source})`);
      return { queued: true };
    }

    this.isProcessing = true;
    this.logger?.info(`[コマンド] ${source}からの指示: ${command}`);

    // コマンドを処理するためのイベントを発火
    // index.jsでこのイベントをリッスンして処理する
    if (this.bot && this.bot.emit) {
      this.bot.emit('command', {
        username: source,
        message: command,
        instruction: command,
        isMentioned: true,
        source: source
      });
    }

    // キューに残っているコマンドを処理
    this.isProcessing = false;
    if (this.commandQueue.length > 0) {
      const next = this.commandQueue.shift();
      setTimeout(() => this.processCommand(next.command, next.source), 100);
    }

    return { processed: true };
  }

  /**
   * コマンドハンドラを停止
   */
  stop() {
    // HTTPサーバーは自動的に停止されるため、特に処理は不要
    this.logger?.info('コマンドハンドラを停止しました');
  }
}

module.exports = CommandHandler;

