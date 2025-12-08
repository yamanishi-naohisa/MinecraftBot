/**
 * サーバーとクライアントを自動起動するスクリプト
 */

const AutoStarter = require('./src/utils/AutoStarter');
const MinecraftBuildingBot = require('./index');

async function main() {
  const autoStarter = new AutoStarter();
  const bot = new MinecraftBuildingBot();

  try {
    // サーバーとクライアントを起動
    await autoStarter.startAll();

    // 少し待機してからボットを起動
    console.log('ボットを起動中...\n');
    await new Promise(resolve => setTimeout(resolve, 3000));

    // ボットを初期化
    await bot.initialize();

    // 終了シグナルの処理
    process.on('SIGINT', async () => {
      console.log('\n終了シグナルを受信しました...');
      await autoStarter.stopAll();
      bot.shutdown();
    });

    process.on('SIGTERM', async () => {
      console.log('\n終了シグナルを受信しました...');
      await autoStarter.stopAll();
      bot.shutdown();
    });

  } catch (error) {
    console.error('起動エラー:', error);
    await autoStarter.stopAll();
    process.exit(1);
  }
}

// 実行
if (require.main === module) {
  main();
}

module.exports = main;

