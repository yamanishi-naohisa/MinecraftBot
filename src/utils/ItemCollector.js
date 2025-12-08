/**
 * アイテム収集機能
 * ブロックを破壊してアイテムを収集する
 */

const collectBlock = require('mineflayer-collectblock').plugin;
const Vec3 = require('vec3');

class ItemCollector {
  constructor(bot, toolManager = null) {
    this.bot = bot;
    // collectblockプラグインをロード
    this.bot.loadPlugin(collectBlock);
    this.isCollecting = false;
    this.toolManager = toolManager;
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
          // ブロックまでの距離を確認（遠すぎる場合はスキップ）
          const distance = this.bot.entity.position.distanceTo(blockPos);
          if (distance > 32) {
            console.log(`[収集] ブロックが遠すぎます（距離: ${distance.toFixed(2)}）。スキップします。`);
            continue;
          }

          // 必要な道具を確認・装備
          let toolInfo = '素手';
          let toolDetails = '';
          if (this.toolManager) {
            const blockData = this.toolManager.getBlockData(block.type);
            const requiredTool = this.toolManager.getRequiredTool(block.type);
            const requiredLevel = this.toolManager.getRequiredToolLevel(block.type);
            const silkTouchRequired = this.toolManager.isSilkTouchRequired(block.type);
            const silkTouchBeneficial = this.toolManager.isSilkTouchBeneficial(block.type);
            const fortuneBeneficial = this.toolManager.isFortuneBeneficial(block.type);

            if (requiredTool) {
              const hasTool = this.toolManager.hasTool(requiredTool, requiredLevel);
              if (hasTool) {
                await this.toolManager.equipTool(requiredTool, block.type);
                const equippedItem = this.bot.inventory.slots[this.bot.getEquipmentDestSlot('hand')];
                toolInfo = equippedItem ? equippedItem.name : `${requiredTool}（装備失敗）`;
                
                // 詳細情報を構築
                const details = [];
                if (requiredLevel) details.push(`最小レベル: ${requiredLevel}`);
                if (silkTouchRequired) details.push('シルクタッチ必須');
                else if (silkTouchBeneficial) details.push('シルクタッチ推奨');
                if (fortuneBeneficial) details.push('幸運推奨');
                if (blockData && blockData.notes) details.push(`備考: ${blockData.notes}`);
                toolDetails = details.length > 0 ? ` (${details.join(', ')})` : '';
                
                console.log(`[収集] ブロック破壊中: (${block.position.x}, ${block.position.y}, ${block.position.z}) - ${block.type}`);
                console.log(`[収集] 使用道具: ${toolInfo}${toolDetails}`);
              } else {
                const levelInfo = requiredLevel ? `（最小レベル: ${requiredLevel}）` : '';
                console.log(`[収集] ブロック破壊中: (${block.position.x}, ${block.position.y}, ${block.position.z}) - ${block.type}`);
                console.log(`[収集] 警告: ${block.type}を破壊するには${requiredTool}${levelInfo}が必要ですが、所持していません。素手で試行します（失敗する可能性があります）`);
                toolInfo = `素手（${requiredTool}${levelInfo}が必要）`;
              }
            } else {
              console.log(`[収集] ブロック破壊中: (${block.position.x}, ${block.position.y}, ${block.position.z}) - ${block.type}`);
              console.log(`[収集] 使用道具: ${toolInfo}（道具不要）`);
            }
          } else {
            console.log(`[収集] ブロック破壊中: (${block.position.x}, ${block.position.y}, ${block.position.z}) - ${block.type}`);
            console.log(`[収集] 使用道具: ${toolInfo}（ToolManager未設定）`);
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
          console.error(`[収集] ブロック破壊エラー (${block.position.x}, ${block.position.y}, ${block.position.z}):`, errorMsg);
          console.error(`[収集] エラー詳細: ブロックタイプ=${block.type}, 使用道具=${toolInfo}, 距離=${distance.toFixed(2)}`);
          
          if (errorMsg.includes('timeout') || errorMsg.includes('タイムアウト') || errorMsg.includes('Took to long')) {
            console.log(`[収集] ブロック到達タイムアウト。スキップします。`);
          } else if (errorMsg.includes('goal was changed') || errorMsg.includes('Goal was changed')) {
            console.log(`[収集] パスファインディングの目標が変更されました（他のタスクが優先された可能性があります）。スキップします。`);
          } else if (errorMsg.includes('cannot break') || errorMsg.includes('Cannot break')) {
            console.log(`[収集] ブロックを破壊できません（道具が不足している可能性があります）。`);
          } else {
            console.log(`[収集] その他のエラー。スキップします。`);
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

