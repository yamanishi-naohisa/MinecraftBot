const { spawn } = require('child_process');
const net = require('net');
const path = require('path');

class ServerManager {
  constructor(config) {
    this.config = config;
    this.serverProcess = null;
    this.serverConfig = config.getSection('server');
    this.serverPath = this.serverConfig.serverPath || null;
    this.serverJar = this.serverConfig.serverJar || 'server.jar';
    this.serverArgs = this.serverConfig.serverArgs || ['-Xmx1024M', '-Xms1024M', '-jar'];
  }

  /**
   * サーバーが起動しているか確認
   */
  async isServerRunning() {
    return new Promise((resolve) => {
      const socket = new net.Socket();
      const timeout = 1000; // 1秒

      socket.setTimeout(timeout);
      socket.once('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.once('timeout', () => {
        socket.destroy();
        resolve(false);
      });
      socket.once('error', () => {
        resolve(false);
      });

      socket.connect(this.serverConfig.port, this.serverConfig.host);
    });
  }

  /**
   * サーバーが起動するまで待機
   */
  async waitForServer(maxWaitTime = 60000, checkInterval = 2000) {
    const startTime = Date.now();
    console.log('サーバーの起動を待機中...');

    while (Date.now() - startTime < maxWaitTime) {
      if (await this.isServerRunning()) {
        console.log('✓ サーバーが起動しました');
        return true;
      }
      await new Promise(resolve => setTimeout(resolve, checkInterval));
      process.stdout.write('.');
    }

    console.log('\n✗ サーバーの起動待機がタイムアウトしました');
    return false;
  }

  /**
   * サーバーを起動
   */
  async startServer() {
    if (!this.serverPath) {
      throw new Error('サーバーパスが設定されていません。config.yamlのserver.serverPathを設定してください。');
    }

    if (await this.isServerRunning()) {
      console.log('サーバーは既に起動しています');
      return true;
    }

    const serverJarPath = path.join(this.serverPath, this.serverJar);
    const javaPath = this.serverConfig.javaPath || 'java';

    console.log(`サーバーを起動中: ${serverJarPath}`);

    const args = [...this.serverArgs, serverJarPath];
    if (this.serverConfig.nogui !== false) {
      args.push('nogui');
    }

    this.serverProcess = spawn(javaPath, args, {
      cwd: this.serverPath,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    this.serverProcess.stdout.on('data', (data) => {
      const output = data.toString();
      // サーバーログを表示（オプション）
      if (this.serverConfig.showLogs) {
        process.stdout.write(`[サーバー] ${output}`);
      }
    });

    this.serverProcess.stderr.on('data', (data) => {
      const output = data.toString();
      // エラーログを表示
      process.stderr.write(`[サーバーエラー] ${output}`);
    });

    this.serverProcess.on('exit', (code) => {
      if (code !== 0 && code !== null) {
        console.log(`\nサーバーが終了しました (コード: ${code})`);
      }
      this.serverProcess = null;
    });

    // サーバーが起動するまで待機
    return await this.waitForServer();
  }

  /**
   * サーバーを停止
   */
  stopServer() {
    if (this.serverProcess) {
      console.log('サーバーを停止中...');
      this.serverProcess.stdin.write('stop\n');
      this.serverProcess = null;
    }
  }

  /**
   * サーバープロセスを強制終了
   */
  killServer() {
    if (this.serverProcess) {
      console.log('サーバープロセスを強制終了中...');
      this.serverProcess.kill();
      this.serverProcess = null;
    }
  }
}

module.exports = ServerManager;

