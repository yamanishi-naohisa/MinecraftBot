/**
 * ボットとサーバーを停止するスクリプト
 */

const { exec } = require('child_process');

console.log('ボットとサーバーを停止中...');

// Windowsの場合、Javaプロセス（サーバー）とNodeプロセス（ボット）を終了
if (process.platform === 'win32') {
  // Javaプロセス（サーバー）を終了
  exec('taskkill /F /IM java.exe', (error, stdout, stderr) => {
    if (error) {
      console.log('Javaプロセスが見つかりませんでした（既に停止している可能性があります）');
    } else {
      console.log('✓ サーバーを停止しました');
    }
  });

  // Nodeプロセス（ボット）を終了
  // 注意: これによりすべてのNodeプロセスが終了する可能性があります
  console.log('注意: すべてのNodeプロセスを終了します');
  console.log('Ctrl+Cでこのスクリプトを終了してください');
  
  // または、特定のプロセスIDを指定する場合は、プロセスIDを取得する必要があります
} else {
  // Linux/Macの場合
  exec('pkill -f "node.*start-all.js"', (error) => {
    if (error) {
      console.log('ボットプロセスが見つかりませんでした');
    } else {
      console.log('✓ ボットを停止しました');
    }
  });
  
  exec('pkill -f "java.*paper"', (error) => {
    if (error) {
      console.log('サーバープロセスが見つかりませんでした');
    } else {
      console.log('✓ サーバーを停止しました');
    }
  });
}

console.log('\n手動で停止する場合:');
console.log('1. タスクマネージャーを開く（Ctrl+Shift+Esc）');
console.log('2. "java.exe" と "node.exe" を探す');
console.log('3. プロセスを右クリックして「タスクの終了」を選択');

