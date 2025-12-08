/**
 * インベントリ管理モジュール
 * 材料の確認、収集、管理を行う
 */

const BlockFinder = require('../utils/BlockFinder');
const ItemCollector = require('../utils/ItemCollector');

class InventoryManager {
  constructor(bot) {
    this.bot = bot;
    this.blockFinder = new BlockFinder(bot);
    this.itemCollector = new ItemCollector(bot);
  }

  /**
   * アイテムの所持数を取得
   * @param {string} itemName - アイテム名（例: "oak_planks", "stone"）
   * @returns {number} 所持数
   */
  getItemCount(itemName) {
    const items = this.bot.inventory.items();
    const item = items.find(i => {
      // 完全一致または部分一致
      return i.name === itemName || i.name.includes(itemName) || itemName.includes(i.name);
    });
    return item ? item.count : 0;
  }

  /**
   * 必要な材料が揃っているか確認
   * @param {Array} materials - 材料要件 [{blockType: string, quantity: number}, ...]
   * @returns {Object} {hasAll: boolean, missing: Array, available: Array}
   */
  checkMaterials(materials) {
    const missing = [];
    const available = [];

    for (const material of materials) {
      const count = this.getItemCount(material.blockType);
      available.push({
        blockType: material.blockType,
        required: material.quantity,
        available: count
      });

      if (count < material.quantity) {
        missing.push({
          blockType: material.blockType,
          required: material.quantity,
          available: count,
          needed: material.quantity - count
        });
      }
    }

    return {
      hasAll: missing.length === 0,
      missing: missing,
      available: available
    };
  }

  /**
   * 不足している材料を収集
   * @param {Array} missingMaterials - 不足している材料 [{blockType: string, needed: number}, ...]
   * @returns {Promise<boolean>} 成功したかどうか
   */
  async collectMissingMaterials(missingMaterials) {
    try {
      for (const material of missingMaterials) {
        const needed = material.needed;
        const blockType = material.blockType;

        console.log(`[インベントリ] ${blockType}を${needed}個収集します...`);

        // ブロックタイプを取得
        const blockTypes = this.blockFinder.getBlockTypesForItem(blockType);
        if (blockTypes.length === 0) {
          console.log(`[インベントリ] ${blockType}のブロックタイプが見つかりません`);
          continue;
        }

        // ブロックを検索
        const blocks = this.blockFinder.findBlocks(blockTypes, 16, needed * 2);
        if (blocks.length === 0) {
          console.log(`[インベントリ] ${blockType}が見つかりませんでした`);
          return false;
        }

        // アイテムを収集
        const collected = await this.itemCollector.collectBlocks(blocks, needed, blockType);
        console.log(`[インベントリ] ${blockType}を${collected}個収集しました`);

        if (collected < needed) {
          console.log(`[インベントリ] ${blockType}が不足しています（${collected}/${needed}）`);
          return false;
        }
      }

      return true;
    } catch (error) {
      console.error(`[インベントリ] 材料収集エラー:`, error.message);
      return false;
    }
  }

  /**
   * ブロックを装備（手に持つ）
   * @param {string} blockType - ブロックタイプ
   * @returns {Promise<boolean>} 成功したかどうか
   */
  async equipBlock(blockType) {
    try {
      const items = this.bot.inventory.items();
      const item = items.find(i => {
        // 完全一致または部分一致
        return i.name === blockType || i.name.includes(blockType) || blockType.includes(i.name);
      });

      if (!item) {
        console.log(`[インベントリ] ${blockType}がインベントリに見つかりません`);
        return false;
      }

      await this.bot.equip(item, 'hand');
      console.log(`[インベントリ] ${blockType}を装備しました`);
      return true;
    } catch (error) {
      console.error(`[インベントリ] ブロック装備エラー:`, error.message);
      return false;
    }
  }

  /**
   * アイテム名からブロックタイプへのマッピング
   * @param {string} itemName - アイテム名
   * @returns {Array} ブロックタイプの配列
   */
  getBlockTypesForItem(itemName) {
    return this.blockFinder.getBlockTypesForItem(itemName);
  }
}

module.exports = InventoryManager;

