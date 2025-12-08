/**
 * ボットの接続状態を確認するスクリプト
 */

const ConfigManager = require('./src/config/ConfigManager');
const ConnectionManager = require('./src/managers/ConnectionManager');

async function checkBotStatus() {
  try {
    const configManager = new ConfigManager();
    configManager.load();
    
    const connectionManager = new ConnectionManager(configManager);
    const status = connectionManager.getStatus();
    
    console.log('=== ボット状態確認 ===');
    console.log(`接続中: ${status.isConnected ? '✓' : '✗'}`);
    console.log(`接続試行中: ${status.isConnecting ? '✓' : '✗'}`);
    console.log(`再接続試行回数: ${status.reconnectAttempts}`);
    
    if (status.bot) {
      console.log(`ボット名: ${status.bot.username}`);
      if (status.bot.entity) {
        console.log(`位置: X=${status.bot.entity.position.x.toFixed(2)}, Y=${status.bot.entity.position.y.toFixed(2)}, Z=${status.bot.entity.position.z.toFixed(2)}`);
      } else {
        console.log('ボットはまだスポーンしていません');
      }
    } else {
      console.log('ボットインスタンスが存在しません');
    }
    
    process.exit(0);
  } catch (error) {
    console.error('エラー:', error.message);
    process.exit(1);
  }
}

checkBotStatus();

