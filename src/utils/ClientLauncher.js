const { spawn } = require('child_process');
const path = require('path');

class ClientLauncher {
  constructor(config) {
    this.config = config;
    this.clientConfig = config.getSection('client');
    this.clientProcess = null;
  }

  /**
   * マインクラフトクライアントを起動
   */
  async launchClient() {
    const serverConfig = this.config.getSection('server');
    const serverAddress = `${serverConfig.host}:${serverConfig.port}`;

    // クライアントの起動方法を決定
    const launchMethod = this.clientConfig.launchMethod || 'launcher';

    if (launchMethod === 'launcher') {
      return this.launchWithLauncher(serverAddress);
    } else if (launchMethod === 'direct') {
      return this.launchDirect(serverAddress);
    } else {
      throw new Error(`不明な起動方法: ${launchMethod}`);
    }
  }

  /**
   * Minecraft Launcherを使用して起動
   */
  launchWithLauncher(serverAddress) {
    const launcherPath = this.clientConfig.launcherPath;
    
    if (!launcherPath) {
      // デフォルトのMinecraft Launcherのパスを試行
      const defaultPaths = [
        path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Minecraft Launcher.lnk'),
        path.join(process.env.LOCALAPPDATA, 'Programs', 'launcher', 'Minecraft.exe'),
        'C:\\Program Files (x86)\\Minecraft Launcher\\MinecraftLauncher.exe',
        'C:\\Program Files\\Minecraft Launcher\\MinecraftLauncher.exe'
      ];

      const foundPath = defaultPaths.find(p => {
        try {
          const fs = require('fs');
          return fs.existsSync(p);
        } catch {
          return false;
        }
      });

      if (!foundPath) {
        throw new Error('Minecraft Launcherが見つかりません。config.yamlのclient.launcherPathを設定してください。');
      }

      console.log(`Minecraft Launcherを起動中: ${foundPath}`);
      this.clientProcess = spawn(foundPath, [], {
        detached: true,
        stdio: 'ignore'
      });
      this.clientProcess.unref();

      console.log('✓ Minecraft Launcherを起動しました');
      console.log(`手動でサーバー "${serverAddress}" に接続してください`);
      return true;
    } else {
      console.log(`Minecraft Launcherを起動中: ${launcherPath}`);
      this.clientProcess = spawn(launcherPath, [], {
        detached: true,
        stdio: 'ignore'
      });
      this.clientProcess.unref();

      console.log('✓ Minecraft Launcherを起動しました');
      console.log(`手動でサーバー "${serverAddress}" に接続してください`);
      return true;
    }
  }

  /**
   * 直接jarファイルから起動（高度な設定が必要）
   */
  launchDirect(serverAddress) {
    const javaPath = this.clientConfig.javaPath || 'java';
    const clientJar = this.clientConfig.clientJar;

    if (!clientJar) {
      throw new Error('client.clientJarが設定されていません');
    }

    // マインクラフトクライアントの直接起動は複雑なため、
    // ここでは基本的な実装のみ
    console.log('直接起動は現在サポートされていません。Launcherを使用してください。');
    return this.launchWithLauncher(serverAddress);
  }

  /**
   * クライアントプロセスを終了
   */
  killClient() {
    if (this.clientProcess) {
      this.clientProcess.kill();
      this.clientProcess = null;
    }
  }
}

module.exports = ClientLauncher;

