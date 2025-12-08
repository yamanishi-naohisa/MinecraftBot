/**
 * アイテム収集機能
 * ブロックを破壊してアイテムを収集する
 */

const collectBlock = require('mineflayer-collectblock').plugin;
const Vec3 = require('vec3');

class ItemCollector {
  constructor(bot) {
    this.bot = bot;
    // collectblockプラグインをロード
    this.bot.loadPlugin(collectBlock);
    this.isCollecting = false;
  }

  /**
   * 指定されたブロックを破壊してアイテムを収集
   * @param {Array} blocks - 破壊するブロックのリスト [{position: {x, y, z}, type: string}, ...]
   * @param {number} targetQuantity - 目標数量
   * @param {string} itemName - アイテム名（ログ用）
   * @returns {Promise<number>} 収集したアイテムの数量
   */
  async collectBlocks(blocks, targetQuantity, itemName = 'アイテム') {
    if (this.isCollecting) {
      console.log('[収集] 既に収集中です');
      return 0;
    }

    this.isCollecting = true;
    let collectedCount = 0;
    const collectedItems = [];

    try {
      console.log(`[収集] ${itemName}を${targetQuantity}個収集開始...`);
      console.log(`[収集] 見つかったブロック数: ${blocks.length}`);

      // 現在のインベントリのアイテム数を確認
      const initialCount = this.getItemCount(itemName);
      console.log(`[収集] 初期アイテム数: ${initialCount}`);

      for (let i = 0; i < blocks.length && collectedCount < targetQuantity; i++) {
        const block = blocks[i];
        const blockPos = new Vec3(block.position.x, block.position.y, block.position.z);
        const blockAtPos = this.bot.blockAt(blockPos);

        if (!blockAtPos) {
          console.log(`[収集] ブロックが見つかりません: (${block.position.x}, ${block.position.y}, ${block.position.z})`);
          continue;
        }

        try {
          console.log(`[収集] ブロック破壊中: (${block.position.x}, ${block.position.y}, ${block.position.z}) - ${block.type}`);
          
          // ブロックまでの距離を確認（遠すぎる場合はスキップ）
          const distance = this.bot.entity.position.distanceTo(blockPos);
          if (distance > 32) {
            console.log(`[収集] ブロックが遠すぎます（距離: ${distance.toFixed(2)}）。スキップします。`);
            continue;
          }
          
          // ブロックを破壊（タイムアウトを設定）
          const collectPromise = this.bot.collectBlock.collect(blockAtPos);
          const timeoutPromise = new Promise((_, reject) => 
            setTimeout(() => reject(new Error('タイムアウト')), 10000)
          );
          
          await Promise.race([collectPromise, timeoutPromise]);
          
          // 少し待ってからアイテム数を確認
          await new Promise(resolve => setTimeout(resolve, 500));
          
          const currentCount = this.getItemCount(itemName);
          const newItems = currentCount - initialCount - collectedCount;
          
          if (newItems > 0) {
            collectedCount += newItems;
            console.log(`[収集] 進捗: ${collectedCount}/${targetQuantity}個`);
          }

          // 目標数量に達したら終了
          if (collectedCount >= targetQuantity) {
            console.log(`[収集] 目標数量に到達しました: ${collectedCount}個`);
            break;
          }
        } catch (error) {
          const errorMsg = error.message || error.toString();
          if (errorMsg.includes('timeout') || errorMsg.includes('タイムアウト') || errorMsg.includes('Took to long')) {
            console.log(`[収集] ブロック到達タイムアウト (${block.position.x}, ${block.position.y}, ${block.position.z})。スキップします。`);
          } else {
            console.error(`[収集] ブロック破壊エラー (${block.position.x}, ${block.position.y}, ${block.position.z}):`, errorMsg);
          }
          // エラーが発生しても次のブロックを試行
          continue;
        }
      }

      console.log(`[収集] 収集完了: ${collectedCount}個`);
      return collectedCount;

    } catch (error) {
      console.error('[収集] 収集エラー:', error.message);
      return collectedCount;
    } finally {
      this.isCollecting = false;
    }
  }

  /**
   * インベントリ内のアイテム数を取得
   * @param {string} itemName - アイテム名
   * @returns {number} アイテム数
   */
  getItemCount(itemName) {
    const itemMap = {
      '木': ['oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log', 'dark_oak_log', 'mangrove_log', 'cherry_log'],
      'オークの木': ['oak_log'],
      'シラカバの木': ['birch_log'],
      'マツの木': ['spruce_log']
    };

    let count = 0;
    const itemTypes = itemMap[itemName] || [itemName];

    for (const item of Object.values(this.bot.inventory.items())) {
      const itemName_lower = item.name.toLowerCase();
      for (const type of itemTypes) {
        if (itemName_lower.includes(type.toLowerCase()) || type.toLowerCase().includes(itemName_lower)) {
          count += item.count;
          break;
        }
      }
    }

    return count;
  }

  /**
   * 指定されたアイテムをインベントリから取得
   * @param {string} itemName - アイテム名
   * @param {number} quantity - 数量
   * @returns {Array} アイテムのリスト
   */
  getItems(itemName, quantity) {
    const items = [];
    let remaining = quantity;

    const itemMap = {
      '木': ['oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log', 'dark_oak_log', 'mangrove_log', 'cherry_log'],
      'オークの木': ['oak_log'],
      'シラカバの木': ['birch_log'],
      'マツの木': ['spruce_log']
    };

    const itemTypes = itemMap[itemName] || [itemName];

    for (const item of Object.values(this.bot.inventory.items())) {
      if (remaining <= 0) break;

      const itemName_lower = item.name.toLowerCase();
      for (const type of itemTypes) {
        if (itemName_lower.includes(type.toLowerCase()) || type.toLowerCase().includes(itemName_lower)) {
          const takeCount = Math.min(remaining, item.count);
          items.push({ item, count: takeCount });
          remaining -= takeCount;
          break;
        }
      }
    }

    return items;
  }
}

module.exports = ItemCollector;

