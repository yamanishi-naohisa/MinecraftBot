/**
 * サーバーのみを起動するスクリプト（Botは起動しない）
 */

const AutoStarter = require('./src/utils/AutoStarter');

async function main() {
  const autoStarter = new AutoStarter();

  try {
    // サーバーのみを起動（クライアントとBotは起動しない）
    const config = autoStarter.configManager.load();
    
    // サーバーマネージャーを初期化
    const ServerManager = require('./src/utils/ServerManager');
    const serverManager = new ServerManager(autoStarter.configManager);

    // サーバーが既に起動しているか確認
    if (await serverManager.isServerRunning()) {
      console.log('✓ サーバーは既に起動しています');
      process.exit(0);
    }

    // サーバーを起動
    console.log('サーバーを起動中...');
    const serverStarted = await serverManager.startServer();
    
    if (!serverStarted) {
      throw new Error('サーバーの起動に失敗しました');
    }

    console.log('✓ サーバーが正常に起動しました');
    // サーバーが起動したら、このプロセスは終了しない（サーバーが動作中）
    // サーバープロセスは別プロセスで実行されているため、このスクリプトは終了可能
    
  } catch (error) {
    console.error('サーバー起動エラー:', error.message);
    process.exit(1);
  }
}

// 実行
if (require.main === module) {
  main();
}

module.exports = main;

