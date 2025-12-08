/**
 * ブロック検索機能
 * 周辺のブロックを検索して、指定されたブロックタイプを見つける
 */

const Vec3 = require('vec3');

class BlockFinder {
  constructor(bot) {
    this.bot = bot;
  }

  /**
   * 指定されたブロックタイプを検索
   * @param {string|string[]} blockTypes - 検索するブロックタイプ（例: "oak_log" または ["oak_log", "birch_log"]）
   * @param {number} maxDistance - 最大検索距離（デフォルト: 32ブロック）
   * @param {number} maxCount - 最大検索数（デフォルト: 100）
   * @returns {Array} 見つかったブロックのリスト [{position: {x, y, z}, type: string}, ...]
   */
  findBlocks(blockTypes, maxDistance = 32, maxCount = 100) {
    const types = Array.isArray(blockTypes) ? blockTypes : [blockTypes];
    const foundBlocks = [];
    const botPos = this.bot.entity.position;

    // 周辺のブロックをスキャン
    const startX = Math.floor(botPos.x - maxDistance);
    const endX = Math.floor(botPos.x + maxDistance);
    const startY = Math.max(0, Math.floor(botPos.y - maxDistance));
    const endY = Math.min(320, Math.floor(botPos.y + maxDistance));
    const startZ = Math.floor(botPos.z - maxDistance);
    const endZ = Math.floor(botPos.z + maxDistance);

    for (let x = startX; x <= endX && foundBlocks.length < maxCount; x++) {
      for (let y = startY; y <= endY && foundBlocks.length < maxCount; y++) {
        for (let z = startZ; z <= endZ && foundBlocks.length < maxCount; z++) {
          const pos = new Vec3(x, y, z);
          const block = this.bot.blockAt(pos);
          
          if (block) {
            const blockName = block.name;
            if (types.includes(blockName)) {
              const distance = botPos.distanceTo(pos);
              foundBlocks.push({
                position: { x, y, z },
                type: blockName,
                distance: distance
              });
            }
          }
        }
      }
    }

    // 距離でソート（近い順）
    foundBlocks.sort((a, b) => a.distance - b.distance);

    return foundBlocks;
  }

  /**
   * 木のブロックを検索（複数の木の種類に対応）
   * @param {number} maxDistance - 最大検索距離
   * @param {number} maxCount - 最大検索数
   * @returns {Array} 見つかった木のブロックのリスト
   */
  findTrees(maxDistance = 32, maxCount = 100) {
    const treeTypes = [
      'oak_log', 'spruce_log', 'birch_log', 'jungle_log',
      'acacia_log', 'dark_oak_log', 'mangrove_log', 'cherry_log',
      'oak_wood', 'spruce_wood', 'birch_wood', 'jungle_wood',
      'acacia_wood', 'dark_oak_wood', 'mangrove_wood', 'cherry_wood'
    ];

    return this.findBlocks(treeTypes, maxDistance, maxCount);
  }

  /**
   * 指定されたアイテム名に対応するブロックタイプを取得
   * @param {string} itemName - アイテム名（例: "木", "石", "鉄"）
   * @returns {string[]} 対応するブロックタイプのリスト
   */
  getBlockTypesForItem(itemName) {
    const itemMap = {
      '木': ['oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log', 'dark_oak_log', 'mangrove_log', 'cherry_log'],
      'オークの木': ['oak_log', 'oak_wood'],
      'シラカバの木': ['birch_log', 'birch_wood'],
      'マツの木': ['spruce_log', 'spruce_wood'],
      '石': ['stone', 'cobblestone', 'granite', 'diorite', 'andesite'],
      '鉄': ['iron_ore', 'deepslate_iron_ore'],
      '金': ['gold_ore', 'deepslate_gold_ore'],
      'ダイヤモンド': ['diamond_ore', 'deepslate_diamond_ore'],
      'コール': ['coal_ore', 'deepslate_coal_ore']
    };

    const lowerName = itemName.toLowerCase();
    for (const [key, types] of Object.entries(itemMap)) {
      if (lowerName.includes(key.toLowerCase()) || key.toLowerCase().includes(lowerName)) {
        return types;
      }
    }

    // デフォルト: アイテム名をそのままブロックタイプとして使用
    return [itemName];
  }
}

module.exports = BlockFinder;

