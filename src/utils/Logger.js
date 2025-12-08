const fs = require('fs');
const path = require('path');
const chalk = require('chalk');

class Logger {
  constructor(logDir = 'logs') {
    this.logDir = logDir;
    this.logFile = null;
    this.ensureLogDirectory();
    this.setupLogFile();
  }

  ensureLogDirectory() {
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }
  }

  setupLogFile() {
    const now = new Date();
    const dateStr = now.toISOString().split('T')[0].replace(/-/g, '');
    const timeStr = now.toTimeString().split(' ')[0].replace(/:/g, '-');
    const filename = `bot-${dateStr}-${timeStr}.log`;
    this.logFile = path.join(this.logDir, filename);
  }

  log(level, message, ...args) {
    const timestamp = new Date().toISOString();
    const logMessage = `[${timestamp}] [${level}] ${message} ${args.length > 0 ? JSON.stringify(args) : ''}`;
    
    // 色付きコンソール出力
    let coloredMessage;
    switch(level) {
      case 'ERROR':
        coloredMessage = chalk.red(`[${timestamp}] [${level}] ${message}`);
        break;
      case 'WARN':
        coloredMessage = chalk.yellow(`[${timestamp}] [${level}] ${message}`);
        break;
      case 'DEBUG':
        coloredMessage = chalk.gray(`[${timestamp}] [${level}] ${message}`);
        break;
      case 'INFO':
        coloredMessage = chalk.blue(`[${timestamp}] [${level}] ${message}`);
        break;
      default:
        coloredMessage = `[${timestamp}] [${level}] ${message}`;
    }
    
    if (args.length > 0) {
      coloredMessage += ' ' + chalk.gray(JSON.stringify(args));
    }
    
    // コンソールに出力
    if (level === 'ERROR') {
      console.error(coloredMessage);
    } else {
      console.log(coloredMessage);
    }
    
    // ファイルに出力（色なし）
    if (this.logFile) {
      fs.appendFileSync(this.logFile, logMessage + '\n', 'utf8');
    }
  }

  info(message, ...args) {
    this.log('INFO', message, ...args);
  }

  error(message, ...args) {
    this.log('ERROR', message, ...args);
  }

  debug(message, ...args) {
    this.log('DEBUG', message, ...args);
  }

  warn(message, ...args) {
    this.log('WARN', message, ...args);
  }

  // カスタムカラー出力用のメソッド
  success(message, ...args) {
    const timestamp = new Date().toISOString();
    const coloredMessage = chalk.green(`[${timestamp}] [SUCCESS] ${message}`);
    console.log(coloredMessage);
    if (this.logFile) {
      fs.appendFileSync(this.logFile, `[${timestamp}] [SUCCESS] ${message} ${args.length > 0 ? JSON.stringify(args) : ''}\n`, 'utf8');
    }
  }

  chat(username, message) {
    const coloredMessage = chalk.cyan(`<${username}>`) + ' ' + message;
    console.log(coloredMessage);
    if (this.logFile) {
      const timestamp = new Date().toISOString();
      fs.appendFileSync(this.logFile, `[${timestamp}] <${username}> ${message}\n`, 'utf8');
    }
  }

  bot(message, ...args) {
    const coloredMessage = chalk.magenta(`[ボット]`) + ' ' + chalk.white(message);
    console.log(coloredMessage);
    if (this.logFile) {
      const timestamp = new Date().toISOString();
      fs.appendFileSync(this.logFile, `[${timestamp}] [ボット] ${message} ${args.length > 0 ? JSON.stringify(args) : ''}\n`, 'utf8');
    }
  }

  ai(message, ...args) {
    const coloredMessage = chalk.cyan(`[AI]`) + ' ' + chalk.white(message);
    console.log(coloredMessage);
    if (this.logFile) {
      const timestamp = new Date().toISOString();
      fs.appendFileSync(this.logFile, `[${timestamp}] [AI] ${message} ${args.length > 0 ? JSON.stringify(args) : ''}\n`, 'utf8');
    }
  }

  building(message, ...args) {
    const coloredMessage = chalk.yellow(`[建築]`) + ' ' + chalk.white(message);
    console.log(coloredMessage);
    if (this.logFile) {
      const timestamp = new Date().toISOString();
      fs.appendFileSync(this.logFile, `[${timestamp}] [建築] ${message} ${args.length > 0 ? JSON.stringify(args) : ''}\n`, 'utf8');
    }
  }

  debugLog(message, ...args) {
    const coloredMessage = chalk.gray(`[デバッグ]`) + ' ' + chalk.gray(message);
    console.log(coloredMessage);
    if (this.logFile) {
      const timestamp = new Date().toISOString();
      fs.appendFileSync(this.logFile, `[${timestamp}] [デバッグ] ${message} ${args.length > 0 ? JSON.stringify(args) : ''}\n`, 'utf8');
    }
  }
}

module.exports = Logger;

