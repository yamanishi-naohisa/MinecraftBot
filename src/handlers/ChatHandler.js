class ChatHandler {
  constructor(bot, config, logger = null) {
    this.bot = bot;
    this.config = config;
    this.logger = logger;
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
      return {
        isMentioned: false,
        username: username,
        message: message,
        ignored: true
      };
    }

    if (this.logger) {
      this.logger.chat(username, message);
      this.logger.debugLog(`ボット名: "${this.botUsername}", メッセージ: "${message}"`);
    } else {
      console.log(`<${username}> ${message}`);
      console.log(`[デバッグ] ボット名: "${this.botUsername}", メッセージ: "${message}"`);
    }

    // メンション検出
    const isMentioned = this.isMentioned(message);
    if (this.logger) {
      this.logger.debugLog(`メンション検出結果: ${isMentioned}`);
    } else {
      console.log(`[デバッグ] メンション検出結果: ${isMentioned}`);
    }
    
    if (isMentioned) {
      if (this.logger) {
        this.logger.info(`[メンション検出] ${username}からの指示: ${message}`);
      } else {
        console.log(`[メンション検出] ${username}からの指示: ${message}`);
      }
      const instruction = this.extractInstruction(message);
      if (this.logger) {
        this.logger.debugLog(`抽出された指示: "${instruction}"`);
      } else {
        console.log(`[デバッグ] 抽出された指示: "${instruction}"`);
      }
      return {
        isMentioned: true,
        username: username,
        message: message,
        instruction: instruction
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
    if (!message || typeof message !== 'string') {
      console.log(`[デバッグ] メッセージが無効: ${message}`);
      return false;
    }

    const lowerMessage = message.toLowerCase().trim();
    const lowerBotName = this.botUsername.toLowerCase();
    
    console.log(`[デバッグ] メンション検出 - メッセージ: "${lowerMessage}", ボット名: "${lowerBotName}"`);

    // ボット名でのメンション（@付き）
    if (lowerMessage.includes(`@${lowerBotName}`)) {
      console.log(`[デバッグ] @付きボット名で検出`);
      return true;
    }
    
    // ボット名が単語として含まれているか（単語境界を考慮）
    const botNameRegex = new RegExp(`\\b${lowerBotName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (botNameRegex.test(lowerMessage)) {
      console.log(`[デバッグ] ボット名（単語境界）で検出`);
      return true;
    }

    // キーワードでのメンション（単語境界を考慮してより正確に検出）
    console.log(`[デバッグ] キーワードリスト: ${JSON.stringify(this.mentionKeywords)}`);
    for (const keyword of this.mentionKeywords) {
      const keywordLower = keyword.toLowerCase();
      // @付きのキーワード
      if (lowerMessage.includes(`@${keywordLower}`)) {
        console.log(`[デバッグ] @付きキーワード "${keywordLower}" で検出`);
        return true;
      }
      // キーワードが含まれているか（日本語の場合は単語境界を考慮しない）
      // 日本語キーワードの場合は、単純に含まれているかチェック
      if (keyword.match(/[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]/)) {
        // 日本語キーワードの場合
        if (lowerMessage.includes(keywordLower)) {
          console.log(`[デバッグ] 日本語キーワード "${keywordLower}" で検出`);
          return true;
        }
      } else {
        // 英語キーワードの場合は単語境界を考慮
        const keywordRegex = new RegExp(`\\b${keywordLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        if (keywordRegex.test(lowerMessage)) {
          console.log(`[デバッグ] キーワード "${keywordLower}"（単語境界）で検出`);
          return true;
        }
      }
    }

    console.log(`[デバッグ] メンション検出されませんでした`);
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

    // ボットが接続されているか確認
    if (!this.bot.entity || !this.bot.entity.position) {
      console.warn('ボットがまだスポーンしていないため、メッセージを送信できません');
      return;
    }

    try {
      // メッセージが空でないことを確認
      if (!message || message.trim().length === 0) {
        console.warn('空のメッセージは送信できません');
        return;
      }

      this.bot.chat(message);
      if (this.logger) {
        this.logger.bot(message);
      } else {
        console.log(`[ボット] ${message}`);
      }
    } catch (error) {
      if (this.logger) {
        this.logger.error('チャット送信エラー:', error.message);
      } else {
        console.error('チャット送信エラー:', error.message);
      }
      // エラーを再スローしない（ボットを切断しないため）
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

