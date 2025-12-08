/**
 * インベントリ管理モジュール
 * 材料の確認、収集、管理を行う
 */

const BlockFinder = require('../utils/BlockFinder');
const ItemCollector = require('../utils/ItemCollector');
const ToolManager = require('../utils/ToolManager');
const pathfinder = require('mineflayer-pathfinder').pathfinder;
const { GoalBlock } = require('mineflayer-pathfinder').goals;

class InventoryManager {
  constructor(bot, userConfirmation = null, logger = null) {
    this.bot = bot;
    this.blockFinder = new BlockFinder(bot);
    this.itemCollector = new ItemCollector(bot);
    this.toolManager = new ToolManager(bot);
    this.userConfirmation = userConfirmation;
    this.logger = logger;
    
    // パスファインディングプラグインをロード
    this.bot.loadPlugin(pathfinder);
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
   * @param {string} username - ユーザー名（確認用）
   * @returns {Promise<boolean>} 成功したかどうか
   */
  async collectMissingMaterials(missingMaterials, username = null) {
    const log = (msg, ...args) => {
      if (this.logger) {
        this.logger.info(`[インベントリ] ${msg}`, ...args);
      } else {
        console.log(`[インベントリ] ${msg}`, ...args);
      }
    };
    const logError = (msg, ...args) => {
      if (this.logger) {
        this.logger.error(`[インベントリ] ${msg}`, ...args);
      } else {
        console.error(`[インベントリ] ${msg}`, ...args);
      }
    };

    try {
      for (const material of missingMaterials) {
        const needed = material.needed;
        const blockType = material.blockType;

        log(`${blockType}を${needed}個収集します...`);

        // 必要な道具を確認
        const requiredTool = this.toolManager.getRequiredTool(blockType);
        if (requiredTool) {
          const hasTool = this.toolManager.hasTool(requiredTool);
          if (!hasTool) {
            // 道具がない場合、ユーザーに確認
            if (this.userConfirmation && username) {
              const toolName = this.getToolDisplayName(requiredTool);
              const question = `${blockType}を収集するには${toolName}が必要です。${toolName}を作成しますか？`;
              const shouldCreate = await this.userConfirmation.ask(username, question, 30000);
              
              if (shouldCreate) {
                const created = await this.toolManager.craftTool(requiredTool);
                if (!created) {
                  logError(`${toolName}の作成に失敗しました`);
                  return false;
                }
                log(`${toolName}を作成しました`);
              } else {
                logError(`${toolName}がないため、${blockType}の収集をスキップします`);
                return false;
              }
            } else {
              // 確認機能がない場合は自動で作成を試みる
              const created = await this.toolManager.craftTool(requiredTool);
              if (!created) {
                logError(`道具の作成に失敗しました`);
                return false;
              }
            }
          }
          
          // 道具を装備
          await this.toolManager.equipTool(requiredTool);
        }

        // ブロックタイプを取得
        const blockTypes = this.blockFinder.getBlockTypesForItem(blockType);
        if (blockTypes.length === 0) {
          logError(`${blockType}のブロックタイプが見つかりません`);
          continue;
        }

        // ブロックを検索（方向性のある検索、32ブロック）
        let blocks = this.blockFinder.findBlocks(blockTypes, 32, needed * 2, {
          direction: 'forward',
          forwardAngle: 60
        });
        
        if (blocks.length === 0) {
          // 見つからない場合、ユーザーに確認
          if (this.userConfirmation && username) {
            const question = `${blockType}が近くに見つかりません。周辺を移動しながら探してもいいですか？`;
            const shouldSearch = await this.userConfirmation.ask(username, question, 30000);
            
            if (shouldSearch) {
              // 移動しながら検索
              blocks = await this.searchWhileMoving(blockTypes, needed * 2, 32);
            } else {
              logError(`${blockType}が見つかりませんでした`);
              return false;
            }
          } else {
            logError(`${blockType}が見つかりませんでした`);
            return false;
          }
        }

        if (blocks.length === 0) {
          logError(`${blockType}が見つかりませんでした`);
          return false;
        }

        // アイテムを収集
        const collected = await this.itemCollector.collectBlocks(blocks, needed, blockType);
        log(`${blockType}を${collected}個収集しました`);

        if (collected < needed) {
          logError(`${blockType}が不足しています（${collected}/${needed}）`);
          return false;
        }
      }

      return true;
    } catch (error) {
      logError(`材料収集エラー:`, error.message);
      return false;
    }
  }

  /**
   * 移動しながら材料を探す
   * @param {Array} blockTypes - ブロックタイプ
   * @param {number} maxCount - 最大検索数
   * @param {number} maxDistance - 最大検索距離
   * @returns {Promise<Array>} 見つかったブロックのリスト
   */
  async searchWhileMoving(blockTypes, maxCount, maxDistance) {
    const log = (msg, ...args) => {
      if (this.logger) {
        this.logger.info(`[材料検索] ${msg}`, ...args);
      } else {
        console.log(`[材料検索] ${msg}`, ...args);
      }
    };

    const foundBlocks = [];
    const botPos = this.bot.entity.position;
    const searchRadius = 32;
    const searchSteps = 4; // 4方向に移動して検索

    // 4方向（北、東、南、西）に移動しながら検索
    const directions = [
      { x: 0, z: -1 }, // 北
      { x: 1, z: 0 },  // 東
      { x: 0, z: 1 },  // 南
      { x: -1, z: 0 }  // 西
    ];

    for (let i = 0; i < searchSteps && foundBlocks.length < maxCount; i++) {
      const dir = directions[i % directions.length];
      const searchPos = {
        x: Math.floor(botPos.x + dir.x * searchRadius * 0.5),
        y: Math.floor(botPos.y),
        z: Math.floor(botPos.z + dir.z * searchRadius * 0.5)
      };

      log(`位置 (${searchPos.x}, ${searchPos.y}, ${searchPos.z}) 付近を検索中...`);

      // 検索位置に移動
      const goal = new GoalBlock(searchPos.x, searchPos.y, searchPos.z);
      this.bot.pathfinder.setGoal(goal);
      
      // 移動完了を待つ（最大10秒）
      await this.waitForGoal(10000);

      // 現在位置から検索（方向性のある検索）
      const blocks = this.blockFinder.findBlocks(blockTypes, maxDistance, maxCount - foundBlocks.length, {
        direction: 'forward',
        forwardAngle: 60
      });

      foundBlocks.push(...blocks);
      log(`${blocks.length}個のブロックを見つけました（合計: ${foundBlocks.length}個）`);

      if (foundBlocks.length >= maxCount) {
        break;
      }
    }

    return foundBlocks.slice(0, maxCount);
  }

  /**
   * ゴール到達を待つ
   * @param {number} timeout - タイムアウト（ミリ秒）
   * @returns {Promise<boolean>} 到達したかどうか
   */
  async waitForGoal(timeout = 5000) {
    return new Promise((resolve) => {
      const startTime = Date.now();
      
      const checkInterval = setInterval(() => {
        if (!this.bot.pathfinder.isMoving()) {
          clearInterval(checkInterval);
          resolve(true);
        } else if (Date.now() - startTime > timeout) {
          clearInterval(checkInterval);
          resolve(false);
        }
      }, 100);
    });
  }

  /**
   * 道具の表示名を取得
   * @param {string} toolType - 道具タイプ
   * @returns {string} 表示名
   */
  getToolDisplayName(toolType) {
    const names = {
      'pickaxe': 'ツルハシ',
      'axe': '斧',
      'shovel': 'シャベル'
    };
    return names[toolType] || toolType;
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

