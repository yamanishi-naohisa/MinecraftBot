/**
 * 道具管理モジュール
 * ブロック破壊に必要な道具の確認と作成
 */

class ToolManager {
  constructor(bot) {
    this.bot = bot;
    
    // ブロックタイプと必要な道具のマッピング
    this.blockToolMap = {
      // 石系（ツルハシが必要）
      'stone': 'pickaxe',
      'cobblestone': 'pickaxe',
      'granite': 'pickaxe',
      'diorite': 'pickaxe',
      'andesite': 'pickaxe',
      'iron_ore': 'pickaxe',
      'gold_ore': 'pickaxe',
      'diamond_ore': 'pickaxe',
      'coal_ore': 'pickaxe',
      'deepslate': 'pickaxe',
      'deepslate_iron_ore': 'pickaxe',
      'deepslate_gold_ore': 'pickaxe',
      'deepslate_diamond_ore': 'pickaxe',
      'deepslate_coal_ore': 'pickaxe',
      
      // 木系（斧が必要）
      'oak_log': 'axe',
      'spruce_log': 'axe',
      'birch_log': 'axe',
      'jungle_log': 'axe',
      'acacia_log': 'axe',
      'dark_oak_log': 'axe',
      'mangrove_log': 'axe',
      'cherry_log': 'axe',
      'oak_planks': 'axe',
      'spruce_planks': 'axe',
      'birch_planks': 'axe',
      'jungle_planks': 'axe',
      'acacia_planks': 'axe',
      'dark_oak_planks': 'axe',
      
      // 土系（シャベルが必要、ただし道具なしでも可能）
      'dirt': 'shovel',
      'grass_block': 'shovel',
      'sand': 'shovel',
      'gravel': 'shovel',
      'clay': 'shovel',
    };
  }

  /**
   * ブロックタイプに必要な道具を取得
   * @param {string} blockType - ブロックタイプ
   * @returns {string|null} 必要な道具タイプ（'pickaxe', 'axe', 'shovel'など）またはnull
   */
  getRequiredTool(blockType) {
    // 完全一致
    if (this.blockToolMap[blockType]) {
      return this.blockToolMap[blockType];
    }
    
    // 部分一致
    for (const [key, tool] of Object.entries(this.blockToolMap)) {
      if (blockType.includes(key) || key.includes(blockType)) {
        return tool;
      }
    }
    
    return null;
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
   * @returns {Promise<boolean>} 成功したかどうか
   */
  async craftTool(toolType) {
    try {
      console.log(`[道具管理] ${toolType}を作成します...`);
      
      // 必要な材料を確認
      const materials = this.getToolMaterials(toolType);
      if (!materials) {
        console.log(`[道具管理] ${toolType}の材料情報が見つかりません`);
        return false;
      }

      // 材料を確認
      const hasMaterials = this.checkMaterials(materials);
      if (!hasMaterials) {
        console.log(`[道具管理] ${toolType}を作成するための材料が不足しています`);
        return false;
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
          console.log(`[道具管理] クラフトテーブルが見つかりません`);
          return false;
        }
      }

      // 道具のレシピを取得
      const toolItemName = this.getToolItemName(toolType);
      if (!toolItemName) {
        console.log(`[道具管理] ${toolType}のアイテム名が見つかりません`);
        return false;
      }

      const toolItem = this.bot.mcData.itemsByName[toolItemName];
      if (!toolItem) {
        console.log(`[道具管理] ${toolItemName}のアイテムデータが見つかりません`);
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
        console.log(`[道具管理] ${toolType}のレシピが見つかりません`);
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

      console.log(`[道具管理] ${toolType}を作成しました`);
      return true;
    } catch (error) {
      console.error(`[道具管理] ${toolType}作成エラー:`, error.message);
      return false;
    }
  }

  /**
   * 道具に必要な材料を取得
   * @param {string} toolType - 道具タイプ
   * @returns {Object|null} 材料情報 {stick: 1, material: {name: 'cobblestone', count: 3}}
   */
  getToolMaterials(toolType) {
    const materials = {
      'pickaxe': {
        stick: 2,
        material: { name: 'cobblestone', count: 3 }
      },
      'axe': {
        stick: 2,
        material: { name: 'planks', count: 3 }
      },
      'shovel': {
        stick: 2,
        material: { name: 'cobblestone', count: 1 }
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
   * @returns {Promise<boolean>} 成功したかどうか
   */
  async equipTool(toolType) {
    const tool = this.hasTool(toolType);
    if (!tool) {
      return false;
    }

    try {
      await this.bot.equip(tool, 'hand');
      console.log(`[道具管理] ${toolType}を装備しました`);
      return true;
    } catch (error) {
      console.error(`[道具管理] 道具装備エラー:`, error.message);
      return false;
    }
  }
}

module.exports = ToolManager;

