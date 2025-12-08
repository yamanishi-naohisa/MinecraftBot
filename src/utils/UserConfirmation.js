/**
 * ユーザー確認機能
 * チャットでユーザーに確認を求める
 */

class UserConfirmation {
  constructor(bot, chatHandler, logger = null) {
    this.bot = bot;
    this.chatHandler = chatHandler;
    this.logger = logger;
    this.pendingConfirmations = new Map(); // {username: {question: string, resolve: Function, reject: Function, timeout: NodeJS.Timeout}}
    this.setupChatListener();
  }

  /**
   * チャットリスナーを設定
   */
  setupChatListener() {
    this.bot.on('chat', (username, message) => {
      // ボット自身のメッセージは無視
      if (username === this.bot.username) {
        return;
      }

      // 保留中の確認をチェック
      const confirmation = this.pendingConfirmations.get(username);
      if (confirmation) {
        const lowerMessage = message.toLowerCase().trim();
        
        // 「はい」「yes」「ok」「作成」「探す」などの肯定応答
        if (this.isPositiveResponse(lowerMessage)) {
          clearTimeout(confirmation.timeout);
          this.pendingConfirmations.delete(username);
          confirmation.resolve(true);
          return;
        }
        
        // 「いいえ」「no」「キャンセル」などの否定応答
        if (this.isNegativeResponse(lowerMessage)) {
          clearTimeout(confirmation.timeout);
          this.pendingConfirmations.delete(username);
          confirmation.resolve(false);
          return;
        }
      }
    });
  }

  /**
   * ユーザーに確認を求める
   * @param {string} username - ユーザー名
   * @param {string} question - 質問内容
   * @param {number} timeout - タイムアウト（ミリ秒、デフォルト: 30000）
   * @returns {Promise<boolean>} ユーザーの応答（true: はい、false: いいえ）
   */
  async ask(username, question, timeout = 30000) {
    return new Promise((resolve, reject) => {
      // 既存の確認があれば削除
      const existing = this.pendingConfirmations.get(username);
      if (existing) {
        clearTimeout(existing.timeout);
        existing.reject(new Error('新しい確認が開始されました'));
      }

      // 確認メッセージを送信
      this.chatHandler.sendResponse(question);
      this.chatHandler.sendResponse('「はい」/「いいえ」、または「y」/「n」でお答えください。');
      this.chatHandler.sendResponse('（30秒以内に応答がない場合は「はい」とみなします）');

      // タイムアウトを設定（デフォルトで「はい」とみなす）
      const timeoutHandle = setTimeout(() => {
        this.pendingConfirmations.delete(username);
        this.chatHandler.sendResponse('応答がなかったため、続行します。');
        resolve(true); // デフォルトで「はい」
      }, timeout);

      // 確認を保存
      this.pendingConfirmations.set(username, {
        question: question,
        resolve: resolve,
        reject: reject,
        timeout: timeoutHandle
      });
    });
  }

  /**
   * 肯定応答かどうかを判定
   * @param {string} message - メッセージ
   * @returns {boolean} 肯定応答かどうか
   */
  isPositiveResponse(message) {
    const lowerMessage = message.toLowerCase().trim();
    
    // 短い応答（y/n、+/-など）
    if (lowerMessage === 'y' || lowerMessage === '+' || lowerMessage === '1') {
      return true;
    }
    
    const positiveKeywords = [
      'はい', 'yes', 'ok', 'okay', '作成', '作る', '探す', '探して', 
      '移動', '移動して', 'いい', '良い', 'よし', '了解', '承知',
      'やる', '実行', 'する', 'やります', '実行します', 'お願い', 'お願いします'
    ];
    
    return positiveKeywords.some(keyword => lowerMessage.includes(keyword));
  }

  /**
   * 否定応答かどうかを判定
   * @param {string} message - メッセージ
   * @returns {boolean} 否定応答かどうか
   */
  isNegativeResponse(message) {
    const lowerMessage = message.toLowerCase().trim();
    
    // 短い応答（n、-など）
    if (lowerMessage === 'n' || lowerMessage === '-' || lowerMessage === '0') {
      return true;
    }
    
    const negativeKeywords = [
      'いいえ', 'no', 'キャンセル', 'やめる', 'やらない', 'しない',
      '不要', 'いらない', 'だめ', 'ダメ', '無理', 'できない'
    ];
    
    return negativeKeywords.some(keyword => lowerMessage.includes(keyword));
  }

  /**
   * 保留中の確認をキャンセル
   * @param {string} username - ユーザー名
   */
  cancel(username) {
    const confirmation = this.pendingConfirmations.get(username);
    if (confirmation) {
      clearTimeout(confirmation.timeout);
      this.pendingConfirmations.delete(username);
      confirmation.reject(new Error('確認がキャンセルされました'));
    }
  }
}

module.exports = UserConfirmation;

