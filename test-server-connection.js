/**
 * サーバーへの接続をテストするスクリプト
 */

const net = require('net');

function testConnection(host, port) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    const timeout = 3000;

    socket.setTimeout(timeout);
    
    socket.once('connect', () => {
      console.log(`✓ ${host}:${port} に接続成功`);
      socket.destroy();
      resolve(true);
    });

    socket.once('timeout', () => {
      console.log(`✗ ${host}:${port} への接続がタイムアウトしました`);
      socket.destroy();
      resolve(false);
    });

    socket.once('error', (err) => {
      console.log(`✗ ${host}:${port} への接続エラー: ${err.message}`);
      resolve(false);
    });

    console.log(`${host}:${port} への接続をテスト中...`);
    socket.connect(port, host);
  });
}

async function main() {
  console.log('=== サーバー接続テスト ===\n');

  const hosts = ['localhost', '127.0.0.1', '0.0.0.0'];
  const port = 25565;

  for (const host of hosts) {
    const result = await testConnection(host, port);
    if (result) {
      console.log(`\n推奨: ${host}:${port} で接続してください`);
      break;
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  console.log('\n=== テスト完了 ===');
  process.exit(0);
}

main();

