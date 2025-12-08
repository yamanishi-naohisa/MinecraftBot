const mineflayer = require('mineflayer');

const bot = mineflayer.createBot({
  host: 'localhost',      // サーバーアドレス
  port: 25565,            // デフォルト
  username: 'Bot1',       // 任意の名前
  version: '1.21.4'       // 明示的にサーバーに合わせる
});

bot.on('spawn', () => {
  console.log('Bot がサーバーに参加しました');
});

bot.on('chat', (username, message) => {
  if (username === bot.username) return;
  console.log(`<${username}> ${message}`);
});

bot.on('error', (err) => console.log(err));
bot.on('end', () => console.log('Bot が切断されました'));
