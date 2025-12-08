/**
 * 対話型コマンドハンドラ
 * ダイアログ風のUIでコマンドを入力・再利用できる
 */

const readline = require('readline');
const fs = require('fs');
const path = require('path');

class InteractiveCommandHandler {
  constructor(bot, logger = null) {
    this.bot = bot;
    this.logger = logger;
    this.rl = null;
    this.historyFile = path.join(__dirname, '../../command_history.json');
    this.commandHistory = this.loadHistory();
    this.isRunning = false;
  }

  /**
   * コマンド履歴を読み込み
   */
  loadHistory() {
    try {
      if (fs.existsSync(this.historyFile)) {
        const content = fs.readFileSync(this.historyFile, 'utf8');
        return JSON.parse(content);
      }
    } catch (error) {
      this.logger?.error(`履歴読み込みエラー: ${error.message}`);
    }
    return [];
  }

  /**
   * コマンド履歴を保存
   */
  saveHistory() {
    try {
      fs.writeFileSync(this.historyFile, JSON.stringify(this.commandHistory, null, 2), 'utf8');
    } catch (error) {
      this.logger?.error(`履歴保存エラー: ${error.message}`);
    }
  }

  /**
   * コマンドを履歴に追加
   */
  addToHistory(command) {
    const trimmedCommand = command.trim();
    if (!trimmedCommand) return;

    // 既存のコマンドを検索
    const existingIndex = this.commandHistory.findIndex(
      item => item.command === trimmedCommand
    );

    if (existingIndex >= 0) {
      // 既存のコマンドの使用回数と最終使用日時を更新
      this.commandHistory[existingIndex].useCount = (this.commandHistory[existingIndex].useCount || 0) + 1;
      this.commandHistory[existingIndex].lastUsed = new Date().toISOString();
      
      // 最新のものを先頭に移動
      const item = this.commandHistory.splice(existingIndex, 1)[0];
      this.commandHistory.unshift(item);
    } else {
      // 新しいコマンドを追加
      this.commandHistory.unshift({
        command: trimmedCommand,
        useCount: 1,
        lastUsed: new Date().toISOString(),
        createdAt: new Date().toISOString()
      });
    }

    // 履歴を最大100件に制限
    if (this.commandHistory.length > 100) {
      this.commandHistory = this.commandHistory.slice(0, 100);
    }

    this.saveHistory();
  }

  /**
   * 履歴をソート（最近使用したものを優先）
   */
  getSortedHistory() {
    return [...this.commandHistory].sort((a, b) => {
      // 最終使用日時でソート（新しいもの優先）
      const dateA = new Date(a.lastUsed || 0);
      const dateB = new Date(b.lastUsed || 0);
      return dateB - dateA;
    });
  }

  /**
   * メニューを表示
   */
  displayMenu() {
    console.clear();
    console.log('╔═══════════════════════════════════════════════════════════╗');
    console.log('║          Minecraft Bot コマンド入力ダイアログ            ║');
    console.log('╚═══════════════════════════════════════════════════════════╝');
    console.log('');
    console.log('【メニュー】');
    console.log('  1. 新しいコマンドを入力');
    console.log('  2. 履歴から選択');
    console.log('  3. 履歴を表示');
    console.log('  4. 履歴をクリア');
    console.log('  5. 終了');
    console.log('');
  }

  /**
   * 履歴選択メニューを表示
   */
  displayHistoryMenu() {
    const sortedHistory = this.getSortedHistory();
    
    console.clear();
    console.log('╔═══════════════════════════════════════════════════════════╗');
    console.log('║                   コマンド履歴                            ║');
    console.log('╚═══════════════════════════════════════════════════════════╝');
    console.log('');
    
    if (sortedHistory.length === 0) {
      console.log('  履歴がありません');
      console.log('');
      return null;
    }

    // 最大20件まで表示
    const displayCount = Math.min(sortedHistory.length, 20);
    for (let i = 0; i < displayCount; i++) {
      const item = sortedHistory[i];
      const useCount = item.useCount || 1;
      const lastUsed = item.lastUsed ? new Date(item.lastUsed).toLocaleString('ja-JP') : '未使用';
      const index = (i + 1).toString().padStart(2, ' ');
      const command = item.command.length > 50 ? item.command.substring(0, 47) + '...' : item.command;
      console.log(`  ${index}. ${command.padEnd(50)} (使用: ${useCount}回, 最終: ${lastUsed})`);
    }
    
    console.log('');
    console.log(`  ${displayCount + 1}. 戻る`);
    console.log('');
    
    return displayCount;
  }

  /**
   * ユーザー入力を取得
   */
  async getUserInput(prompt) {
    return new Promise((resolve) => {
      this.rl.question(prompt, (answer) => {
        resolve(answer.trim());
      });
    });
  }

  /**
   * 数値入力を取得
   */
  async getNumberInput(prompt, min = 1, max = 999) {
    while (true) {
      const input = await this.getUserInput(prompt);
      const num = parseInt(input);
      if (!isNaN(num) && num >= min && num <= max) {
        return num;
      }
      console.log(`  無効な入力です。${min}から${max}の数値を入力してください。`);
    }
  }

  /**
   * 対話型モードを開始
   */
  async startInteractiveMode() {
    this.isRunning = true;
    this.rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    this.logger?.info('対話型コマンドモードを開始しました');

    while (this.isRunning) {
      try {
        this.displayMenu();
        const choice = await this.getUserInput('選択してください (1-5): ');

        switch (choice) {
          case '1':
            await this.handleNewCommand();
            break;
          case '2':
            await this.handleSelectFromHistory();
            break;
          case '3':
            await this.handleShowHistory();
            break;
          case '4':
            await this.handleClearHistory();
            break;
          case '5':
          case 'exit':
          case 'quit':
            this.isRunning = false;
            break;
          default:
            console.log('  無効な選択です。');
            await this.waitForEnter();
        }
      } catch (error) {
        if (error.message !== 'SIGINT') {
          this.logger?.error(`エラー: ${error.message}`);
        }
      }
    }

    this.stop();
  }

  /**
   * 新しいコマンドを入力
   */
  async handleNewCommand() {
    console.clear();
    console.log('╔═══════════════════════════════════════════════════════════╗');
    console.log('║                   新しいコマンド入力                     ║');
    console.log('╚═══════════════════════════════════════════════════════════╝');
    console.log('');
    console.log('例: 家を建てて, 木を10個取ってきて, bot -100 70 -200');
    console.log('');

    const command = await this.getUserInput('コマンドを入力してください: ');
    
    if (command) {
      this.addToHistory(command);
      await this.executeCommand(command);
    } else {
      console.log('  コマンドが入力されませんでした。');
      await this.waitForEnter();
    }
  }

  /**
   * 履歴から選択
   */
  async handleSelectFromHistory() {
    const sortedHistory = this.getSortedHistory();
    
    if (sortedHistory.length === 0) {
      console.clear();
      console.log('  履歴がありません。');
      await this.waitForEnter();
      return;
    }

    const displayCount = this.displayHistoryMenu();
    if (!displayCount) {
      await this.waitForEnter();
      return;
    }

    const choice = await this.getNumberInput(
      `選択してください (1-${displayCount + 1}): `,
      1,
      displayCount + 1
    );

    if (choice === displayCount + 1) {
      // 戻る
      return;
    }

    const selectedCommand = sortedHistory[choice - 1].command;
    this.addToHistory(selectedCommand);
    await this.executeCommand(selectedCommand);
  }

  /**
   * 履歴を表示
   */
  async handleShowHistory() {
    this.displayHistoryMenu();
    await this.waitForEnter();
  }

  /**
   * 履歴をクリア
   */
  async handleClearHistory() {
    console.clear();
    console.log('╔═══════════════════════════════════════════════════════════╗');
    console.log('║                   履歴のクリア                           ║');
    console.log('╚═══════════════════════════════════════════════════════════╝');
    console.log('');
    
    const confirm = await this.getUserInput('本当に履歴をクリアしますか？ (yes/no): ');
    
    if (confirm.toLowerCase() === 'yes' || confirm.toLowerCase() === 'y') {
      this.commandHistory = [];
      this.saveHistory();
      console.log('  履歴をクリアしました。');
    } else {
      console.log('  キャンセルしました。');
    }
    
    await this.waitForEnter();
  }

  /**
   * コマンドを実行
   */
  async executeCommand(command) {
    console.clear();
    console.log('╔═══════════════════════════════════════════════════════════╗');
    console.log('║                   コマンド実行中                          ║');
    console.log('╚═══════════════════════════════════════════════════════════╝');
    console.log('');
    console.log(`実行中: ${command}`);
    console.log('');

    // コマンドを処理するためのイベントを発火
    if (this.bot && this.bot.emit) {
      this.bot.emit('command', {
        username: 'interactive',
        message: command,
        instruction: command,
        isMentioned: true,
        source: 'interactive'
      });
    }

    // 実行完了を待つ（簡単な実装）
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    console.log('');
    console.log('  コマンドを送信しました。');
    await this.waitForEnter();
  }

  /**
   * Enterキーを待つ
   */
  async waitForEnter() {
    await this.getUserInput('  Enterキーを押して続行...');
  }

  /**
   * コマンドハンドラを停止
   */
  stop() {
    if (this.rl) {
      this.rl.close();
      this.rl = null;
    }
    this.isRunning = false;
    this.logger?.info('対話型コマンドモードを終了しました');
  }
}

module.exports = InteractiveCommandHandler;

