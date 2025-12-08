/**
 * 最新のログファイルを表示するスクリプト
 */

const fs = require('fs');
const path = require('path');

const logsDir = path.join(__dirname, 'logs');

if (!fs.existsSync(logsDir)) {
  console.log('ログディレクトリが存在しません。ボットを起動するとログが作成されます。');
  process.exit(0);
}

const files = fs.readdirSync(logsDir)
  .filter(file => file.endsWith('.log'))
  .map(file => ({
    name: file,
    path: path.join(logsDir, file),
    time: fs.statSync(path.join(logsDir, file)).mtime
  }))
  .sort((a, b) => b.time - a.time);

if (files.length === 0) {
  console.log('ログファイルが見つかりません。');
  process.exit(0);
}

const latestLog = files[0];
console.log(`最新のログファイル: ${latestLog.name}`);
console.log(`更新日時: ${latestLog.time}`);
console.log('='.repeat(80));
console.log('');

// ログファイルの最後の50行を表示
const content = fs.readFileSync(latestLog.path, 'utf8');
const lines = content.split('\n');
const lastLines = lines.slice(-50);

lastLines.forEach(line => {
  if (line.trim()) {
    console.log(line);
  }
});

console.log('');
console.log('='.repeat(80));
console.log(`完全なログを表示するには: type "${latestLog.path}"`);
console.log(`または: Get-Content "${latestLog.path}" -Tail 100`);

