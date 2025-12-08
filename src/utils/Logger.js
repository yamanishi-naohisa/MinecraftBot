const fs = require('fs');
const path = require('path');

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
    
    // コンソールに出力
    if (level === 'ERROR') {
      console.error(logMessage);
    } else {
      console.log(logMessage);
    }
    
    // ファイルに出力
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
}

module.exports = Logger;

