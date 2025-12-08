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
   * @param {Object} options - オプション {direction: 'forward'|'all', forwardAngle: number}
   * @returns {Array} 見つかったブロックのリスト [{position: {x, y, z}, type: string}, ...]
   */
  findBlocks(blockTypes, maxDistance = 16, maxCount = 50, options = {}) {
    const types = Array.isArray(blockTypes) ? blockTypes : [blockTypes];
    const foundBlocks = [];
    const botPos = this.bot.entity.position;

    // 検索範囲を制限（メモリ使用量を削減）
    const searchDistance = Math.min(maxDistance, 32); // 最大32ブロック
    const heightRange = 8; // 高さ方向の検索範囲を制限

    // 方向性のある検索（botが向いている方向のみ）
    let startX, endX, startZ, endZ;
    
    if (options.direction === 'forward' && this.bot.entity) {
      // botが向いている方向を基準に検索
      const yaw = this.bot.entity.yaw;
      const forwardAngle = options.forwardAngle || 60; // デフォルト60度の扇形
      
      // 前方方向を計算
      const forwardX = -Math.sin(yaw);
      const forwardZ = Math.cos(yaw);
      
      // 扇形の範囲を計算（メモリ効率を考慮）
      const halfAngle = (forwardAngle * Math.PI) / 360;
      const cosHalfAngle = Math.cos(halfAngle);
      
      // 検索範囲を前方に限定
      const centerX = botPos.x + forwardX * searchDistance * 0.5;
      const centerZ = botPos.z + forwardZ * searchDistance * 0.5;
      const sideRange = searchDistance * Math.sin(halfAngle);
      
      startX = Math.floor(centerX - sideRange);
      endX = Math.floor(centerX + sideRange);
      startZ = Math.floor(centerZ - sideRange);
      endZ = Math.floor(centerZ + sideRange);
    } else {
      // 全周検索（メモリ効率を考慮して距離を制限）
      const limitedDistance = Math.min(searchDistance, 16);
      startX = Math.floor(botPos.x - limitedDistance);
      endX = Math.floor(botPos.x + limitedDistance);
      startZ = Math.floor(botPos.z - limitedDistance);
      endZ = Math.floor(botPos.z + limitedDistance);
    }
    
    const startY = Math.max(0, Math.floor(botPos.y - heightRange));
    const endY = Math.min(320, Math.floor(botPos.y + heightRange));

    // 距離順にソートするための一時配列
    const candidates = [];

    // まず候補を収集（メモリ効率を考慮してバッチ処理）
    for (let x = startX; x <= endX && candidates.length < maxCount * 2; x++) {
      for (let z = startZ; z <= endZ && candidates.length < maxCount * 2; z++) {
        for (let y = startY; y <= endY && candidates.length < maxCount * 2; y++) {
          const pos = new Vec3(x, y, z);
          const distance = botPos.distanceTo(pos);
          
          // 距離チェック
          if (distance > searchDistance) continue;
          
          // 方向性チェック（前方検索の場合）
          if (options.direction === 'forward' && this.bot.entity) {
            const yaw = this.bot.entity.yaw;
            const forwardX = -Math.sin(yaw);
            const forwardZ = Math.cos(yaw);
            const forwardAngle = options.forwardAngle || 60;
            
            const dx = x - botPos.x;
            const dz = z - botPos.z;
            const dist2D = Math.sqrt(dx * dx + dz * dz);
            
            if (dist2D > 0) {
              const dot = (dx * forwardX + dz * forwardZ) / dist2D;
              const angle = Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI;
              
              if (angle > forwardAngle / 2) {
                continue; // 範囲外
              }
            }
          }
          
          candidates.push({ x, y, z, distance });
        }
      }
    }

    // 距離でソート
    candidates.sort((a, b) => a.distance - b.distance);

    // ソート済みの候補からブロックを確認
    for (const candidate of candidates) {
      if (foundBlocks.length >= maxCount) break;

      try {
        const pos = new Vec3(candidate.x, candidate.y, candidate.z);
        const block = this.bot.blockAt(pos);
        
        if (block) {
          const blockName = block.name;
          // 完全一致または部分一致でチェック（代替材料に対応）
          const matches = types.some(type => {
            return blockName === type || 
                   blockName.includes(type) || 
                   type.includes(blockName);
          });
          
          if (matches) {
            foundBlocks.push({
              position: { x: candidate.x, y: candidate.y, z: candidate.z },
              type: blockName,
              distance: candidate.distance
            });
          }
        }
      } catch (error) {
        // ブロック取得エラーは無視して続行
        continue;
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

