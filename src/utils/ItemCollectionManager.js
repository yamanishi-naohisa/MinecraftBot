/**
 * アイテム収集管理
 * 「木を10個取ってきて」のような指示を処理
 */

const BlockFinder = require('./BlockFinder');
const ItemCollector = require('./ItemCollector');
const ItemDelivery = require('./ItemDelivery');

const ToolManager = require('./ToolManager');

class ItemCollectionManager {
  constructor(bot) {
    this.bot = bot;
    this.blockFinder = new BlockFinder(bot);
    this.toolManager = new ToolManager(bot);
    this.itemCollector = new ItemCollector(bot, this.toolManager);
    this.itemDelivery = new ItemDelivery(bot);
  }

  /**
   * 指示を解析してアイテム収集タスクを実行
   * @param {string} instruction - 指示（例: "木を10個取ってきて"）
   * @param {string} username - 指示を出したプレイヤー名
   * @returns {Promise<boolean>} 成功したかどうか
   */
  async processCollectionRequest(instruction, username) {
    try {
      console.log(`[収集管理] 指示を解析: "${instruction}"`);

      // 指示を解析
      const parsed = this.parseInstruction(instruction);
      if (!parsed) {
        console.log(`[収集管理] 指示の解析に失敗しました`);
        return false;
      }

      const { itemName, quantity } = parsed;
      console.log(`[収集管理] アイテム: ${itemName}, 数量: ${quantity}`);

      // ブロックタイプを取得
      const blockTypes = this.blockFinder.getBlockTypesForItem(itemName);
      console.log(`[収集管理] 検索するブロックタイプ: ${blockTypes.join(', ')}`);

      // ブロックを検索（検索範囲を制限してメモリ使用量を削減）
      const blocks = this.blockFinder.findBlocks(blockTypes, 16, quantity * 2);
      console.log(`[収集管理] 見つかったブロック数: ${blocks.length}`);

      if (blocks.length === 0) {
        console.log(`[収集管理] ${itemName}が見つかりませんでした`);
        return false;
      }

      // アイテムを収集
      const collectedCount = await this.itemCollector.collectBlocks(blocks, quantity, itemName);
      console.log(`[収集管理] 収集した数量: ${collectedCount}/${quantity}`);

      if (collectedCount < quantity) {
        console.log(`[収集管理] 目標数量に達しませんでした（${collectedCount}/${quantity}）`);
      }

      // プレイヤーに渡す
      if (collectedCount > 0) {
        const success = await this.itemDelivery.deliverItems(username, itemName, collectedCount);
        if (success) {
          console.log(`[収集管理] ${username}に${collectedCount}個の${itemName}を渡しました`);
          return true;
        } else {
          console.log(`[収集管理] アイテムの受け渡しに失敗しました`);
          return false;
        }
      }

      return false;

    } catch (error) {
      console.error('[収集管理] エラー:', error.message);
      console.error('[収集管理] エラースタック:', error.stack);
      return false;
    }
  }

  /**
   * 指示を解析
   * @param {string} instruction - 指示
   * @returns {Object|null} {itemName: string, quantity: number} または null
   */
  parseInstruction(instruction) {
    // パターン1: "木を10個取ってきて"
    let match = instruction.match(/(.+?)(?:を|の)(\d+)(?:個|つ)(?:取って|集めて|持って)(?:きて|来て)?/);
    if (match) {
      return {
        itemName: match[1].trim(),
        quantity: parseInt(match[2])
      };
    }

    // パターン2: "10個の木を取ってきて"
    match = instruction.match(/(\d+)(?:個|つ)(?:の)?(.+?)(?:を|の)(?:取って|集めて|持って)(?:きて|来て)?/);
    if (match) {
      return {
        itemName: match[2].trim(),
        quantity: parseInt(match[1])
      };
    }

    // パターン3: "木 10" または "wood 10"
    match = instruction.match(/(.+?)\s+(\d+)/);
    if (match) {
      return {
        itemName: match[1].trim(),
        quantity: parseInt(match[2])
      };
    }

    // パターン4: "取って" または "集めて" を含む場合
    match = instruction.match(/(.+?)(?:を|の)(?:取って|集めて|持って)(?:きて|来て)?/);
    if (match) {
      // 数量が指定されていない場合は1個と仮定
      return {
        itemName: match[1].trim(),
        quantity: 1
      };
    }

    return null;
  }
}

module.exports = ItemCollectionManager;

