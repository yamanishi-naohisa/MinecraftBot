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
    this.toolManager = new ToolManager(bot);
    this.itemCollector = new ItemCollector(bot, this.toolManager); // ToolManagerを渡す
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
   * 材料を再帰的に収集
   * @param {string} materialName - 材料名
   * @param {number} needed - 必要数量
   * @param {string} username - ユーザー名
   * @param {Set} processingMaterials - 処理中の材料（循環参照回避用）
   * @returns {Promise<boolean>} 成功したかどうか
   */
  async collectMaterialRecursive(materialName, needed, username = null, processingMaterials = new Set()) {
    const log = (msg, ...args) => {
      if (this.logger) {
        this.logger.info(`[材料収集] ${msg}`, ...args);
      } else {
        console.log(`[材料収集] ${msg}`, ...args);
      }
    };
    const logError = (msg, ...args) => {
      if (this.logger) {
        this.logger.error(`[材料収集] ${msg}`, ...args);
      } else {
        console.error(`[材料収集] ${msg}`, ...args);
      }
    };

    // 循環参照をチェック
    const materialKey = `${materialName}_${needed}`;
    if (processingMaterials.has(materialKey)) {
      logError(`${materialName}の収集が循環参照を検出しました`);
      return false;
    }

    processingMaterials.add(materialKey);

    try {
      // 既に持っているか確認
      const currentCount = this.getItemCount(materialName);
      if (currentCount >= needed) {
        return true;
      }

      const stillNeeded = needed - currentCount;
      log(`${materialName}を${stillNeeded}個収集します（現在: ${currentCount}個）`);

      // 材料の種類に応じて処理を分岐
      // 基本的な材料（道具不要）から優先
      if (this.isBasicMaterial(materialName)) {
        // 基本的な材料は直接収集
        return await this.collectBasicMaterial(materialName, stillNeeded, username);
      } else {
        // 加工が必要な材料は作成
        return await this.craftMaterial(materialName, stillNeeded, username, processingMaterials);
      }
    } finally {
      processingMaterials.delete(materialKey);
    }
  }

  /**
   * 基本的な材料かどうかを判定
   * @param {string} materialName - 材料名
   * @returns {boolean} 基本的な材料かどうか
   */
  isBasicMaterial(materialName) {
    const basicMaterials = [
      'log', 'oak_log', 'spruce_log', 'birch_log', 'jungle_log',
      'dirt', 'grass_block', 'sand', 'gravel', 'clay',
      'stone', 'cobblestone', 'granite', 'diorite', 'andesite'
    ];
    
    return basicMaterials.some(basic => materialName.includes(basic) || basic.includes(materialName));
  }

  /**
   * 基本的な材料を収集
   * @param {string} materialName - 材料名
   * @param {number} needed - 必要数量
   * @param {string} username - ユーザー名
   * @returns {Promise<boolean>} 成功したかどうか
   */
  async collectBasicMaterial(materialName, needed, username) {
    const log = (msg, ...args) => {
      if (this.logger) {
        this.logger.info(`[基本材料] ${msg}`, ...args);
      } else {
        console.log(`[基本材料] ${msg}`, ...args);
      }
    };

    // ブロックタイプを取得
    const blockTypes = this.blockFinder.getBlockTypesForItem(materialName);
    if (blockTypes.length === 0) {
      blockTypes.push(materialName);
    }

    // ブロックを検索（方向性のある検索、32ブロック）
    let blocks = this.blockFinder.findBlocks(blockTypes, 32, needed * 2, {
      direction: 'forward',
      forwardAngle: 60
    });
    
    if (blocks.length === 0) {
      // 見つからない場合、ユーザーに確認
      if (this.userConfirmation && username) {
        const question = `${materialName}が近くに見つかりません。周辺を移動しながら探してもいいですか？`;
        const shouldSearch = await this.userConfirmation.ask(username, question, 30000);
        
        if (shouldSearch) {
          // 移動しながら検索
          blocks = await this.searchWhileMoving(blockTypes, needed * 2, 32);
        } else {
          return false;
        }
      } else {
        return false;
      }
    }

    if (blocks.length === 0) {
      return false;
    }

    // 必要な道具を確認
    const requiredTool = this.toolManager.getRequiredTool(materialName);
    if (requiredTool) {
      const hasTool = this.toolManager.hasTool(requiredTool);
      if (!hasTool) {
        // 道具がない場合、ユーザーに確認
        if (this.userConfirmation && username) {
          const toolName = this.getToolDisplayName(requiredTool);
          const question = `${materialName}を収集するには${toolName}が必要です。${toolName}を作成しますか？`;
          const shouldCreate = await this.userConfirmation.ask(username, question, 30000);
          
          if (shouldCreate) {
            const created = await this.toolManager.craftTool(requiredTool, {
              inventoryManager: this,
              username: username,
              processingMaterials: new Set(),
              logger: this.logger
            });
            if (!created) {
              return false;
            }
          } else {
            return false;
          }
        } else {
          // 確認機能がない場合は自動で作成を試みる
          const created = await this.toolManager.craftTool(requiredTool, {
            inventoryManager: this,
            username: username,
            processingMaterials: new Set(),
            logger: this.logger
          });
          if (!created) {
            return false;
          }
        }
        
        // 道具を装備
        await this.toolManager.equipTool(requiredTool);
      } else {
        // 道具を装備
        await this.toolManager.equipTool(requiredTool);
      }
    }

    // アイテムを収集
    const collected = await this.itemCollector.collectBlocks(blocks, needed, materialName);
    log(`${materialName}を${collected}個収集しました`);

    return collected >= needed;
  }

  /**
   * 加工が必要な材料を作成
   * @param {string} materialName - 材料名
   * @param {number} needed - 必要数量
   * @param {string} username - ユーザー名
   * @param {Set} processingMaterials - 処理中の材料
   * @returns {Promise<boolean>} 成功したかどうか
   */
  async craftMaterial(materialName, needed, username, processingMaterials) {
    const log = (msg, ...args) => {
      if (this.logger) {
        this.logger.info(`[材料作成] ${msg}`, ...args);
      } else {
        console.log(`[材料作成] ${msg}`, ...args);
      }
    };

    // 木の板を作成
    if (materialName.includes('planks')) {
      const logNeeded = Math.ceil(needed / 4); // 木1個で木の板4個
      log(`木の板を作成するために木を${logNeeded}個収集します...`);
      
      // 代替可能な木の種類をすべて試す
      const logTypes = ['oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log', 'dark_oak_log', 'mangrove_log', 'cherry_log'];
      let logCollected = false;
      let collectedLogType = null;
      
      for (const logType of logTypes) {
        logCollected = await this.collectMaterialRecursive(logType, logNeeded, username, processingMaterials);
        if (logCollected) {
          collectedLogType = logType;
          break;
        }
      }
      
      if (!logCollected) {
        return false;
      }

      // 木の板を作成（収集した木の種類に応じて）
      const logItem = this.bot.inventory.items().find(item => {
        return item.name.includes('log');
      });
      if (logItem) {
        // 木の種類に応じた木の板のレシピを取得
        const planksItemName = collectedLogType.replace('_log', '_planks');
        const planksItem = this.bot.mcData.itemsByName[planksItemName] || this.bot.mcData.itemsByName.oak_planks;
        const planksRecipe = this.bot.recipesFor(planksItem.id, null, 4)[0];
        if (planksRecipe) {
          const craftCount = Math.ceil(needed / 4);
          for (let i = 0; i < craftCount; i++) {
            await this.bot.craft(planksRecipe, null, 4);
          }
          log(`木の板を${needed}個作成しました`);
          return true;
        }
      }
    }

    // その他の材料は直接収集を試みる
    return await this.collectBasicMaterial(materialName, needed, username);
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
      const processingMaterials = new Set();
      
      for (const material of missingMaterials) {
        const needed = material.needed;
        const blockType = material.blockType;

        log(`${blockType}を${needed}個収集します...`);

        // 再帰的に材料を収集
        const collected = await this.collectMaterialRecursive(blockType, needed, username, processingMaterials);
        
        if (!collected) {
          logError(`${blockType}の収集に失敗しました`);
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
    const searchSteps = 8; // 8方向に移動して検索（より積極的に）

    // 8方向（北、北東、東、南東、南、南西、西、北西）に移動しながら検索
    const directions = [
      { x: 0, z: -1 },   // 北
      { x: 1, z: -1 },   // 北東
      { x: 1, z: 0 },    // 東
      { x: 1, z: 1 },    // 南東
      { x: 0, z: 1 },    // 南
      { x: -1, z: 1 },   // 南西
      { x: -1, z: 0 },   // 西
      { x: -1, z: -1 }   // 北西
    ];

    // より広範囲を探すため、複数の距離で検索
    const searchDistances = [searchRadius * 0.5, searchRadius, searchRadius * 1.5];

    for (const distance of searchDistances) {
      for (let i = 0; i < searchSteps && foundBlocks.length < maxCount; i++) {
        const dir = directions[i % directions.length];
        const searchPos = {
          x: Math.floor(botPos.x + dir.x * distance),
          y: Math.floor(botPos.y),
          z: Math.floor(botPos.z + dir.z * distance)
        };

        log(`位置 (${searchPos.x}, ${searchPos.y}, ${searchPos.z}) 付近を検索中...（距離: ${distance.toFixed(1)}）`);

        // 検索位置に移動
        const goal = new GoalBlock(searchPos.x, searchPos.y, searchPos.z);
        this.bot.pathfinder.setGoal(goal);
        
        // 移動完了を待つ（最大15秒、より長く待つ）
        const reached = await this.waitForGoal(15000);
        if (!reached) {
          log(`位置 (${searchPos.x}, ${searchPos.y}, ${searchPos.z}) への移動がタイムアウトしましたが、検索を続行します`);
        }

        // 現在位置から検索（方向性のある検索、より広い角度）
        const blocks = this.blockFinder.findBlocks(blockTypes, maxDistance, maxCount - foundBlocks.length, {
          direction: 'forward',
          forwardAngle: 90 // 60度から90度に拡大
        });

        foundBlocks.push(...blocks);
        log(`${blocks.length}個のブロックを見つけました（合計: ${foundBlocks.length}個）`);

        if (foundBlocks.length >= maxCount) {
          break;
        }
      }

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

