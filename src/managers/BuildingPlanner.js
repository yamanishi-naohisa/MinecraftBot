/**
 * 建築計画モジュール
 * AIからのレスポンスを建築計画に変換・最適化
 */

class BuildingPlanner {
  constructor(configManager) {
    this.configManager = configManager;
    this.buildingConfig = configManager.getSection('building');
  }

  /**
   * AIからのレスポンスを建築計画に変換
   * @param {Object} aiResponse - AIからのレスポンス
   * @param {Object} context - AIコンテキスト
   * @returns {Object} 建築計画
   */
  plan(aiResponse, context) {
    try {
      console.log(`[建築計画] AIレスポンスを建築計画に変換中...`);

      const plan = {
        id: this.generatePlanId(),
        instruction: aiResponse.instruction || '',
        buildingType: aiResponse.buildingType || 'other',
        dimensions: aiResponse.dimensions || { width: 5, height: 5, depth: 5 },
        materialTypes: aiResponse.materials || ['oak_planks'], // 使用する材料の種類
        style: aiResponse.style || 'simple',
        blocks: [],
        materials: [], // 材料要件（後で計算）
        estimatedTime: aiResponse.estimatedTime || 60,
        priority: 1,
        status: 'pending',
        createdAt: Date.now()
      };

      // ブロック配置リストを生成
      if (aiResponse.blocks && Array.isArray(aiResponse.blocks)) {
        plan.blocks = aiResponse.blocks.map((block, index) => ({
          x: block.x || 0,
          y: block.y || 0,
          z: block.z || 0,
          blockType: block.block || block.blockType || 'oak_planks',
          metadata: block.metadata || 0,
          order: index + 1
        }));
      } else {
        // blocksが提供されていない場合、dimensionsから生成
        plan.blocks = this.generateBlocksFromDimensions(
          plan.dimensions,
          plan.materialTypes[0],
          context.botPosition
        );
      }

      // 材料要件を計算
      plan.materials = this.estimateMaterials(plan.blocks);

      // 計画の妥当性をチェック
      const validation = this.validate(plan);
      if (!validation.valid) {
        console.warn(`[建築計画] 妥当性チェックで警告: ${validation.message}`);
      }

      // 計画を最適化
      const optimizedPlan = this.optimize(plan);

      console.log(`[建築計画] 建築計画を生成しました（ブロック数: ${optimizedPlan.blocks.length}）`);
      return optimizedPlan;
    } catch (error) {
      console.error('[建築計画] 計画生成エラー:', error.message);
      throw error;
    }
  }

  /**
   * 建築計画を最適化
   * @param {Object} plan - 建築計画
   * @returns {Object} 最適化された計画
   */
  optimize(plan) {
    // ブロックを配置順序でソート（下から上、前から後ろ）
    plan.blocks.sort((a, b) => {
      if (a.y !== b.y) return a.y - b.y; // Y座標（高さ）でソート
      if (a.z !== b.z) return a.z - b.z; // Z座標でソート
      return a.x - b.x; // X座標でソート
    });

    // 順序を再設定
    plan.blocks.forEach((block, index) => {
      block.order = index + 1;
    });

    return plan;
  }

  /**
   * 計画の妥当性をチェック
   * @param {Object} plan - 建築計画
   * @returns {Object} 検証結果
   */
  validate(plan) {
    const maxSize = this.buildingConfig.maxSize || 100;

    // ブロック数のチェック
    if (plan.blocks.length > maxSize) {
      return {
        valid: false,
        message: `ブロック数が上限を超えています（${plan.blocks.length} > ${maxSize}）`
      };
    }

    // ブロックの妥当性チェック
    for (const block of plan.blocks) {
      if (typeof block.x !== 'number' || typeof block.y !== 'number' || typeof block.z !== 'number') {
        return {
          valid: false,
          message: '無効な座標が含まれています'
        };
      }

      if (!block.blockType) {
        return {
          valid: false,
          message: 'ブロックタイプが指定されていません'
        };
      }
    }

    return { valid: true };
  }

  /**
   * 必要材料を見積もり
   * @param {Array} blocks - ブロック配置リスト
   * @returns {Array} 材料要件リスト
   */
  estimateMaterials(blocks) {
    const materialCounts = {};

    for (const block of blocks) {
      const blockType = block.blockType;
      if (!materialCounts[blockType]) {
        materialCounts[blockType] = 0;
      }
      materialCounts[blockType]++;
    }

    return Object.entries(materialCounts).map(([blockType, quantity]) => ({
      blockType: blockType,
      quantity: quantity,
      available: 0 // 後でインベントリから取得
    }));
  }

  /**
   * 寸法からブロック配置を生成（フォールバック用）
   * @param {Object} dimensions - 寸法
   * @param {string} material - 材料
   * @param {Object} basePosition - 基準位置
   * @returns {Array} ブロック配置リスト
   */
  generateBlocksFromDimensions(dimensions, material, basePosition) {
    const blocks = [];
    const width = dimensions.width || 5;
    const height = dimensions.height || 5;
    const depth = dimensions.depth || 5;

    // シンプルな箱型の建築を生成
    for (let x = 0; x < width; x++) {
      for (let z = 0; z < depth; z++) {
        for (let y = 0; y < height; y++) {
          // 壁と床のみ（中身は空）
          if (x === 0 || x === width - 1 || z === 0 || z === depth - 1 || y === 0 || y === height - 1) {
            blocks.push({
              x: basePosition.x + x,
              y: basePosition.y + y,
              z: basePosition.z + z,
              blockType: material,
              metadata: 0,
              order: blocks.length + 1
            });
          }
        }
      }
    }

    return blocks;
  }

  /**
   * 計画IDを生成
   * @returns {string} 計画ID
   */
  generatePlanId() {
    return `plan_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}

module.exports = BuildingPlanner;

