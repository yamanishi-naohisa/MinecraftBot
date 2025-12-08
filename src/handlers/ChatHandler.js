class ChatHandler {
  constructor(bot, config) {
    this.bot = bot;
    this.config = config;
    this.chatConfig = config.getSection('chat');
    this.botUsername = bot ? bot.username : '';
    this.mentionKeywords = this.chatConfig.mentionKeywords || ['@bot', 'bot'];
    this.responseEnabled = this.chatConfig.responseEnabled !== false;
  }

  /**
   * チャット受信時の処理
   */
  onChat(username, message) {
    // ボット自身のメッセージは無視
    if (username === this.botUsername) {
      return;
    }

    console.log(`<${username}> ${message}`);

    // メンション検出
    if (this.isMentioned(message)) {
      console.log(`[メンション検出] ${username}からの指示: ${message}`);
      return {
        isMentioned: true,
        username: username,
        message: message,
        instruction: this.extractInstruction(message)
      };
    }

    return {
      isMentioned: false,
      username: username,
      message: message
    };
  }

  /**
   * メンションを検出
   */
  isMentioned(message) {
    const lowerMessage = message.toLowerCase();
    const lowerBotName = this.botUsername.toLowerCase();

    // ボット名でのメンション
    if (lowerMessage.includes(`@${lowerBotName}`) || lowerMessage.includes(lowerBotName)) {
      return true;
    }

    // キーワードでのメンション
    for (const keyword of this.mentionKeywords) {
      if (lowerMessage.includes(keyword.toLowerCase())) {
        return true;
      }
    }

    return false;
  }

  /**
   * 指示を抽出（メンション部分を除去）
   */
  extractInstruction(message) {
    let instruction = message;

    // ボット名を除去
    const lowerMessage = message.toLowerCase();
    const lowerBotName = this.botUsername.toLowerCase();
    
    instruction = instruction.replace(new RegExp(`@?${lowerBotName}`, 'gi'), '').trim();
    
    // キーワードを除去
    for (const keyword of this.mentionKeywords) {
      instruction = instruction.replace(new RegExp(keyword, 'gi'), '').trim();
    }

    // 余分な空白を削除
    instruction = instruction.replace(/\s+/g, ' ').trim();

    return instruction;
  }

  /**
   * チャットメッセージを送信
   */
  sendResponse(message) {
    if (!this.responseEnabled) {
      return;
    }

    if (!this.bot || !this.bot.chat) {
      console.warn('ボットが接続されていないため、メッセージを送信できません');
      return;
    }

    try {
      this.bot.chat(message);
      console.log(`[ボット] ${message}`);
    } catch (error) {
      console.error('チャット送信エラー:', error.message);
    }
  }

  /**
   * コマンドを解析（将来の拡張用）
   */
  parseCommand(message) {
    // 基本的なコマンド解析
    const parts = message.trim().split(/\s+/);
    const command = parts[0].toLowerCase();

    return {
      command: command,
      args: parts.slice(1),
      raw: message
    };
  }

  /**
   * ボットインスタンスを更新
   */
  updateBot(bot) {
    this.bot = bot;
    this.botUsername = bot ? bot.username : '';
  }
}

module.exports = ChatHandler;

