/**
 * 接続テスト用スクリプト
 * サーバーへの接続のみをテストします
 */

const ConfigManager = require('./src/config/ConfigManager');
const ConnectionManager = require('./src/managers/ConnectionManager');

async function testConnection() {
  console.log('=== 接続テスト開始 ===\n');

  try {
    // 設定を読み込み
    const configManager = new ConfigManager();
    const config = configManager.load();
    console.log('✓ 設定ファイルを読み込みました');
    console.log(`  サーバー: ${config.server.host}:${config.server.port}`);
    console.log(`  ボット名: ${config.bot.username}\n`);

    // 接続管理を初期化
    const connectionManager = new ConnectionManager(configManager);
    
    console.log('サーバーに接続中...');
    const bot = await connectionManager.connect();
    
    console.log('\n✓ 接続成功！');
    console.log(`  ボット名: ${bot.username}`);
    console.log(`  位置: X=${bot.entity.position.x.toFixed(2)}, Y=${bot.entity.position.y.toFixed(2)}, Z=${bot.entity.position.z.toFixed(2)}`);
    console.log(`  ディメンション: ${bot.game.dimension}`);
    
    // 5秒待機してから切断
    console.log('\n5秒後に切断します...');
    setTimeout(() => {
      connectionManager.disconnect();
      console.log('✓ 切断しました');
      console.log('\n=== 接続テスト完了 ===');
      process.exit(0);
    }, 5000);

  } catch (error) {
    console.error('\n✗ 接続テスト失敗');
    console.error(`エラー: ${error.message}`);
    if (error.stack) {
      console.error('\nスタックトレース:');
      console.error(error.stack);
    }
    process.exit(1);
  }
}

// 実行
testConnection();

