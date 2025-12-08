/**
 * サーバーの起動状態を確認するスクリプト
 */

const ConfigManager = require('./src/config/ConfigManager');
const ServerManager = require('./src/utils/ServerManager');

async function checkServer() {
  try {
    const configManager = new ConfigManager();
    configManager.load();
    
    const serverManager = new ServerManager(configManager);
    
    console.log('サーバーの起動状態を確認中...');
    const isRunning = await serverManager.isServerRunning();
    
    if (isRunning) {
      console.log('✓ サーバーは起動しています');
    } else {
      console.log('✗ サーバーは起動していません');
    }
    
    process.exit(0);
  } catch (error) {
    console.error('エラー:', error.message);
    process.exit(1);
  }
}

checkServer();

