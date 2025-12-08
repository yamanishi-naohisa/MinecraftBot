/**
 * 道具管理モジュール
 * ブロック破壊に必要な道具の確認と作成
 */

const fs = require('fs');
const path = require('path');

class ToolManager {
  constructor(bot) {
    this.bot = bot;
    
    // ブロックツールデータベースを読み込み
    this.blockDatabase = this.loadBlockDatabase();
    
    // ツールレベルの順序
    this.toolLevelOrder = ['none', 'wooden', 'stone', 'iron', 'diamond', 'netherite'];
  }

  /**
   * ブロックツールデータベースを読み込み
   * @returns {Object} ブロックデータベース
   */
  loadBlockDatabase() {
    try {
      const dbPath = path.join(__dirname, '../data/blockToolDatabase.json');
      const dbContent = fs.readFileSync(dbPath, 'utf8');
      return JSON.parse(dbContent);
    } catch (error) {
      console.error('[道具管理] データベース読み込みエラー:', error.message);
      return { blocks: {}, toolLevels: {}, enchantments: {} };
    }
  }

  /**
   * ブロックタイプに必要な道具を取得
   * @param {string} blockType - ブロックタイプ
   * @returns {string|null} 必要な道具タイプ（'pickaxe', 'axe', 'shovel'など）またはnull
   */
  getRequiredTool(blockType) {
    // データベースから検索
    const blockData = this.getBlockData(blockType);
    if (blockData && blockData.requiredTool && blockData.requiredTool !== 'none') {
      return blockData.requiredTool;
    }
    
    return null;
  }

  /**
   * ブロックデータを取得
   * @param {string} blockType - ブロックタイプ
   * @returns {Object|null} ブロックデータまたはnull
   */
  getBlockData(blockType) {
    // 完全一致
    if (this.blockDatabase.blocks[blockType]) {
      return this.blockDatabase.blocks[blockType];
    }
    
    // 部分一致（例: oak_log → oak_log）
    for (const [key, data] of Object.entries(this.blockDatabase.blocks)) {
      if (blockType.includes(key) || key.includes(blockType)) {
        return data;
      }
    }
    
    return null;
  }

  /**
   * ブロックに必要な最小ツールレベルを取得
   * @param {string} blockType - ブロックタイプ
   * @returns {string|null} 最小ツールレベル（'wooden', 'stone', 'iron', 'diamond', 'netherite'）またはnull
   */
  getRequiredToolLevel(blockType) {
    const blockData = this.getBlockData(blockType);
    if (blockData && blockData.minToolLevel && blockData.minToolLevel !== 'none') {
      return blockData.minToolLevel;
    }
    return null;
  }

  /**
   * ブロックにシルクタッチが必要かどうか
   * @param {string} blockType - ブロックタイプ
   * @returns {boolean} シルクタッチが必要かどうか
   */
  isSilkTouchRequired(blockType) {
    const blockData = this.getBlockData(blockType);
    return blockData ? blockData.silkTouchRequired === true : false;
  }

  /**
   * ブロックにシルクタッチが有効かどうか
   * @param {string} blockType - ブロックタイプ
   * @returns {boolean} シルクタッチが有効かどうか
   */
  isSilkTouchBeneficial(blockType) {
    const blockData = this.getBlockData(blockType);
    return blockData ? blockData.silkTouchBeneficial === true : false;
  }

  /**
   * ブロックに幸運が有効かどうか
   * @param {string} blockType - ブロックタイプ
   * @returns {boolean} 幸運が有効かどうか
   */
  isFortuneBeneficial(blockType) {
    const blockData = this.getBlockData(blockType);
    return blockData ? blockData.fortuneBeneficial === true : false;
  }

  /**
   * 道具を持っているか確認
   * @param {string} toolType - 道具タイプ（'pickaxe', 'axe', 'shovel'など）
   * @returns {Object|null} 道具アイテムまたはnull
   */
  hasTool(toolType) {
    const items = this.bot.inventory.items();
    const tool = items.find(item => {
      return item.name.includes(toolType);
    });
    return tool || null;
  }

  /**
   * 道具を作成
   * @param {string} toolType - 道具タイプ（'pickaxe', 'axe', 'shovel'など）
   * @param {Object} options - オプション {inventoryManager: InventoryManager, username: string, processingMaterials: Set}
   * @returns {Promise<boolean>} 成功したかどうか
   */
  async craftTool(toolType, options = {}) {
    const { inventoryManager = null, username = null, processingMaterials = new Set() } = options;
    const log = (msg, ...args) => {
      if (options.logger) {
        options.logger.info(`[道具管理] ${msg}`, ...args);
      } else {
        console.log(`[道具管理] ${msg}`, ...args);
      }
    };
    const logError = (msg, ...args) => {
      if (options.logger) {
        options.logger.error(`[道具管理] ${msg}`, ...args);
      } else {
        console.error(`[道具管理] ${msg}`, ...args);
      }
    };

    try {
      log(`${toolType}を作成します...`);
      
      // 必要な材料を確認
      const materials = this.getToolMaterials(toolType);
      if (!materials) {
        logError(`${toolType}の材料情報が見つかりません`);
        return false;
      }

      // 材料を確認
      const hasMaterials = this.checkMaterials(materials);
      if (!hasMaterials) {
        log(`材料が不足しています。材料を収集します...`);
        
        // 不足している材料を収集（再帰的）
        const collected = await this.collectToolMaterials(materials, inventoryManager, username, processingMaterials);
        if (!collected) {
          logError(`${toolType}を作成するための材料を収集できませんでした`);
          return false;
        }
        
        // 再度材料を確認
        const hasMaterialsAfter = this.checkMaterials(materials);
        if (!hasMaterialsAfter) {
          logError(`${toolType}を作成するための材料が不足しています`);
          return false;
        }
      }

      // クラフトテーブルが必要か確認
      const needsCraftingTable = this.needsCraftingTable(toolType);
      let craftingTable = null;
      
      if (needsCraftingTable) {
        // クラフトテーブルを探すまたは作成
        const SurvivalManager = require('./SurvivalManager');
        const survivalManager = new SurvivalManager(this.bot);
        craftingTable = await survivalManager.findOrCreateCraftingTable();
        if (!craftingTable) {
          logError(`クラフトテーブルが見つかりません`);
          return false;
        }
      }

      // 道具のレシピを取得
      const toolItemName = this.getToolItemName(toolType);
      if (!toolItemName) {
        logError(`${toolType}のアイテム名が見つかりません`);
        return false;
      }

      const toolItem = this.bot.mcData.itemsByName[toolItemName];
      if (!toolItem) {
        logError(`${toolItemName}のアイテムデータが見つかりません`);
        return false;
      }

      // レシピを取得
      let recipe = null;
      if (craftingTable) {
        const table = await this.bot.openChest(craftingTable);
        recipe = this.bot.recipesFor(toolItem.id, null, 1, table)[0];
        await this.bot.closeChest(table);
      } else {
        recipe = this.bot.recipesFor(toolItem.id, null, 1)[0];
      }

      if (!recipe) {
        logError(`${toolType}のレシピが見つかりません`);
        return false;
      }

      // クラフト実行
      if (craftingTable) {
        const table = await this.bot.openChest(craftingTable);
        await this.bot.craft(recipe, table, 1);
        await this.bot.closeChest(table);
      } else {
        await this.bot.craft(recipe, null, 1);
      }

      log(`${toolType}を作成しました`);
      return true;
    } catch (error) {
      logError(`${toolType}作成エラー:`, error.message);
      return false;
    }
  }

  /**
   * 道具の材料を収集（再帰的）
   * @param {Object} materials - 材料情報
   * @param {InventoryManager} inventoryManager - インベントリ管理
   * @param {string} username - ユーザー名
   * @param {Set} processingMaterials - 処理中の材料（循環参照回避用）
   * @returns {Promise<boolean>} 成功したかどうか
   */
  async collectToolMaterials(materials, inventoryManager, username, processingMaterials = new Set()) {
    const log = (msg, ...args) => {
      if (inventoryManager && inventoryManager.logger) {
        inventoryManager.logger.info(`[道具材料] ${msg}`, ...args);
      } else {
        console.log(`[道具材料] ${msg}`, ...args);
      }
    };
    const logError = (msg, ...args) => {
      if (inventoryManager && inventoryManager.logger) {
        inventoryManager.logger.error(`[道具材料] ${msg}`, ...args);
      } else {
        console.error(`[道具材料] ${msg}`, ...args);
      }
    };

    if (!inventoryManager) {
      logError('InventoryManagerが設定されていません');
      return false;
    }

    try {
      // 棒を確認
      const stickCount = this.getItemCount('stick');
      if (stickCount < materials.stick) {
        const needed = materials.stick - stickCount;
        log(`棒が${needed}本不足しています。棒を作成します...`);
        
        // 棒を作成（再帰的）
        const stickCreated = await this.craftStick(inventoryManager, username, processingMaterials);
        if (!stickCreated) {
          logError('棒の作成に失敗しました');
          return false;
        }
      }

      // 材料を確認（代替材料も含めて）
      const alternatives = materials.material.alternatives || [materials.material.name];
      let materialCount = 0;
      let foundMaterialName = null;
      
      // 代替材料を含めて確認
      for (const altName of alternatives) {
        const materialItems = this.bot.inventory.items().find(item => {
          return item.name === altName || item.name.includes(altName) || altName.includes(item.name);
        });
        if (materialItems) {
          materialCount += materialItems.count;
          if (!foundMaterialName) {
            foundMaterialName = altName;
          }
        }
      }
      
      if (materialCount < materials.material.count) {
        const needed = materials.material.count - materialCount;
        
        // 代替材料を順番に試す
        let collected = false;
        for (const altName of alternatives) {
          // 循環参照をチェック
          const materialKey = `${altName}_${needed}`;
          if (processingMaterials.has(materialKey)) {
            continue; // スキップ
          }
          
          processingMaterials.add(materialKey);
          
          try {
            log(`${altName}が${needed}個不足しています。収集します...`);
            
            // 材料を収集（再帰的）
            collected = await inventoryManager.collectMaterialRecursive(
              altName,
              needed,
              username,
              processingMaterials
            );
            
            if (collected) {
              foundMaterialName = altName;
              break; // 成功したら終了
            }
          } catch (error) {
            logError(`${altName}の収集エラー:`, error.message);
          } finally {
            processingMaterials.delete(materialKey);
          }
        }
        
        if (!collected) {
          logError(`材料の収集に失敗しました（試した材料: ${alternatives.join(', ')}）`);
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
   * 棒を作成
   * @param {InventoryManager} inventoryManager - インベントリ管理
   * @param {string} username - ユーザー名
   * @param {Set} processingMaterials - 処理中の材料
   * @returns {Promise<boolean>} 成功したかどうか
   */
  async craftStick(inventoryManager, username, processingMaterials = new Set()) {
    const log = (msg, ...args) => {
      if (inventoryManager && inventoryManager.logger) {
        inventoryManager.logger.info(`[棒作成] ${msg}`, ...args);
      } else {
        console.log(`[棒作成] ${msg}`, ...args);
      }
    };

    try {
      // 木の板を確認
      const planks = this.bot.inventory.items().find(item => item.name.includes('planks'));
      const planksCount = planks ? planks.count : 0;
      
      if (planksCount < 2) {
        // 木の板が不足している場合、木を収集して作成
        const needed = 2 - planksCount;
        log(`木の板が不足しています。木を収集して木の板を作成します...`);
        
        // 木を収集（道具不要）
        const logCollected = await inventoryManager.collectMaterialRecursive(
          'oak_log',
          1, // 木1個で木の板4個作成可能
          username,
          processingMaterials
        );
        
        if (!logCollected) {
          log('木の収集に失敗しました');
          return false;
        }
        
        // 木の板を作成
        const logItem = this.bot.inventory.items().find(item => item.name.includes('log'));
        if (logItem) {
          const planksRecipe = this.bot.recipesFor(this.bot.mcData.itemsByName.oak_planks.id, null, 4)[0];
          if (planksRecipe) {
            await this.bot.craft(planksRecipe, null, 4);
            log('木の板を作成しました');
          }
        }
      }

      // 棒を作成
      const stickRecipe = this.bot.recipesFor(this.bot.mcData.itemsByName.stick.id, null, 1)[0];
      if (stickRecipe) {
        await this.bot.craft(stickRecipe, null, 1);
        log('棒を作成しました');
        return true;
      }

      return false;
    } catch (error) {
      console.error('[棒作成] エラー:', error.message);
      return false;
    }
  }

  /**
   * アイテム数を取得
   * @param {string} itemName - アイテム名
   * @returns {number} 所持数
   */
  getItemCount(itemName) {
    const items = this.bot.inventory.items();
    const item = items.find(i => {
      return i.name === itemName || i.name.includes(itemName) || itemName.includes(i.name);
    });
    return item ? item.count : 0;
  }

  /**
   * 道具に必要な材料を取得
   * @param {string} toolType - 道具タイプ
   * @returns {Object|null} 材料情報 {stick: 1, material: {name: 'cobblestone', count: 3, alternatives: [...]}}
   */
  getToolMaterials(toolType) {
    const materials = {
      'pickaxe': {
        stick: 2,
        material: { 
          name: 'cobblestone', 
          count: 3,
          alternatives: ['cobblestone', 'stone', 'granite', 'diorite', 'andesite'] // 代替可能な材料
        }
      },
      'axe': {
        stick: 2,
        material: { 
          name: 'planks', 
          count: 3,
          alternatives: ['oak_planks', 'spruce_planks', 'birch_planks', 'jungle_planks', 'acacia_planks', 'dark_oak_planks', 'mangrove_planks', 'cherry_planks']
        }
      },
      'shovel': {
        stick: 2,
        material: { 
          name: 'cobblestone', 
          count: 1,
          alternatives: ['cobblestone', 'stone', 'granite', 'diorite', 'andesite']
        }
      }
    };

    return materials[toolType] || null;
  }

  /**
   * 材料を持っているか確認
   * @param {Object} materials - 材料情報
   * @returns {boolean} 材料が揃っているかどうか
   */
  checkMaterials(materials) {
    // 棒を確認
    const sticks = this.bot.inventory.items().find(item => item.name === 'stick');
    if (!sticks || sticks.count < materials.stick) {
      return false;
    }

    // 材料を確認
    const materialItems = this.bot.inventory.items().find(item => {
      return item.name.includes(materials.material.name);
    });
    if (!materialItems || materialItems.count < materials.material.count) {
      return false;
    }

    return true;
  }

  /**
   * クラフトテーブルが必要かどうか
   * @param {string} toolType - 道具タイプ
   * @returns {boolean} クラフトテーブルが必要かどうか
   */
  needsCraftingTable(toolType) {
    // すべての道具はクラフトテーブルが必要
    return true;
  }

  /**
   * 道具のアイテム名を取得
   * @param {string} toolType - 道具タイプ
   * @returns {string|null} アイテム名
   */
  getToolItemName(toolType) {
    const toolNames = {
      'pickaxe': 'stone_pickaxe',
      'axe': 'stone_axe',
      'shovel': 'stone_shovel'
    };

    return toolNames[toolType] || null;
  }

  /**
   * 道具を装備
   * @param {string} toolType - 道具タイプ
   * @param {string} blockType - ブロックタイプ（最適な道具を選択するため）
   * @returns {Promise<boolean>} 成功したかどうか
   */
  async equipTool(toolType, blockType = null) {
    let tool = null;
    let preferredEnchantment = null;

    // ブロックタイプが指定されている場合、最適な道具を選択
    if (blockType) {
      const blockData = this.getBlockData(blockType);
      if (blockData) {
        const minLevel = blockData.minToolLevel;
        
        // シルクタッチが必要または有効な場合
        if (blockData.silkTouchRequired || blockData.silkTouchBeneficial) {
          preferredEnchantment = 'silk_touch';
        }
        // 幸運が有効な場合（シルクタッチが不要な場合のみ）
        else if (blockData.fortuneBeneficial) {
          preferredEnchantment = 'fortune';
        }

        tool = this.hasTool(toolType, minLevel, preferredEnchantment);
      }
    }

    // ブロックタイプが指定されていない場合、または最適な道具が見つからない場合
    if (!tool) {
      tool = this.hasTool(toolType);
    }

    if (!tool) {
      return false;
    }

    try {
      await this.bot.equip(tool, 'hand');
      const enchantmentInfo = preferredEnchantment ? `（推奨: ${preferredEnchantment}）` : '';
      console.log(`[道具管理] ${toolType}を装備しました${enchantmentInfo}`);
      return true;
    } catch (error) {
      console.error(`[道具管理] 道具装備エラー:`, error.message);
      return false;
    }
  }
}

module.exports = ToolManager;


