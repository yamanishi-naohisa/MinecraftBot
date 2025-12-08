/**
 * 建築実行モジュール
 * 建築計画に基づいて実際にブロックを配置する
 */

const Vec3 = require('vec3');
const pathfinder = require('mineflayer-pathfinder').pathfinder;
const { GoalBlock, GoalNear } = require('mineflayer-pathfinder').goals;

class BuildingExecutor {
  constructor(bot, logger = null) {
    this.bot = bot;
    this.logger = logger;
    this.isBuilding = false;
    this.currentPlan = null;
    this.buildProgress = {
      total: 0,
      placed: 0,
      failed: 0
    };

    // パスファインディングプラグインをロード
    this.bot.loadPlugin(pathfinder);
  }

  /**
   * 建築を実行
   * @param {Object} buildingPlan - 建築計画
   * @param {Object} basePosition - 基準位置（ボットの現在位置）
   * @param {Function} progressCallback - 進捗コールバック (placed, total) => {}
   * @returns {Promise<Object>} 実行結果
   */
  async execute(buildingPlan, basePosition, progressCallback = null) {
    if (this.isBuilding) {
      throw new Error('既に建築が実行中です');
    }

    this.isBuilding = true;
    this.currentPlan = buildingPlan;
    this.buildProgress = {
      total: buildingPlan.blocks.length,
      placed: 0,
      failed: 0
    };

    const log = (msg, ...args) => {
      if (this.logger) {
        this.logger.building(msg, ...args);
      } else {
        console.log(`[建築実行] ${msg}`, ...args);
      }
    };
    const logError = (msg, ...args) => {
      if (this.logger) {
        this.logger.error(`[建築実行] ${msg}`, ...args);
      } else {
        console.error(`[建築実行] ${msg}`, ...args);
      }
    };

    try {
      log(`建築を開始します（ブロック数: ${buildingPlan.blocks.length}）`);

      // ブロックを配置順にソート（下から上へ、近い順）
      const sortedBlocks = this.sortBlocks(buildingPlan.blocks, basePosition);
      log(`ブロックを${sortedBlocks.length}個配置します`);

      // 各ブロックを配置
      for (let i = 0; i < sortedBlocks.length; i++) {
        const block = sortedBlocks[i];
        const absolutePos = new Vec3(
          basePosition.x + block.x,
          basePosition.y + block.y,
          basePosition.z + block.z
        );

        try {
          // ブロックを配置
          const success = await this.placeBlock(absolutePos, block.blockType);
          
          if (success) {
            this.buildProgress.placed++;
            log(`進捗: ${this.buildProgress.placed}/${this.buildProgress.total} (${((this.buildProgress.placed / this.buildProgress.total) * 100).toFixed(1)}%)`);
            
            if (progressCallback) {
              progressCallback(this.buildProgress.placed, this.buildProgress.total);
            }
          } else {
            this.buildProgress.failed++;
            logError(`ブロック配置に失敗: (${absolutePos.x}, ${absolutePos.y}, ${absolutePos.z})`);
          }

          // 少し待機（サーバー負荷を軽減）
          await new Promise(resolve => setTimeout(resolve, 100));
        } catch (error) {
          this.buildProgress.failed++;
          logError(`ブロック配置エラー:`, error.message);
        }
      }

      const result = {
        success: this.buildProgress.failed === 0,
        placed: this.buildProgress.placed,
        failed: this.buildProgress.failed,
        total: this.buildProgress.total
      };

      log(`建築完了: ${result.placed}/${result.total}ブロック配置成功`);
      if (result.failed > 0) {
        logError(`${result.failed}個のブロック配置に失敗しました`);
      }

      return result;
    } catch (error) {
      logError('建築実行エラー:', error.message);
      throw error;
    } finally {
      this.isBuilding = false;
      this.currentPlan = null;
    }
  }

  /**
   * ブロックを配置
   * @param {Vec3} position - 配置位置（絶対座標）
   * @param {string} blockType - ブロックタイプ
   * @returns {Promise<boolean>} 成功したかどうか
   */
  async placeBlock(position, blockType) {
    try {
      // ブロックを装備
      const items = this.bot.inventory.items();
      const item = items.find(i => {
        // 完全一致または部分一致
        return i.name === blockType || i.name.includes(blockType) || blockType.includes(i.name);
      });

      if (!item) {
        if (this.logger) {
          this.logger.error(`[建築実行] ${blockType}がインベントリに見つかりません`);
        } else {
          console.error(`[建築実行] ${blockType}がインベントリに見つかりません`);
        }
        return false;
      }

      // ブロックを装備
      await this.bot.equip(item, 'hand');

      // 配置位置のブロックを取得
      const targetBlock = this.bot.blockAt(position);
      if (!targetBlock) {
        return false;
      }

      // 既に同じブロックが配置されている場合はスキップ
      if (targetBlock.name === blockType || targetBlock.name !== 'air') {
        // 同じブロックの場合は成功として扱う
        if (targetBlock.name === blockType) {
          return true;
        }
        // 異なるブロックの場合は失敗
        return false;
      }

      // 配置位置に移動（必要に応じて）
      const distance = this.bot.entity.position.distanceTo(position);
      if (distance > 4) {
        // 配置位置の近くに移動
        const goal = new GoalNear(position.x, position.y, position.z, 3);
        this.bot.pathfinder.setGoal(goal);
        
        // 移動完了を待つ（最大5秒）
        await this.waitForGoal(5000);
      }

      // ブロックを配置
      // 配置するブロックの隣接ブロックを探す（配置可能な面を探す）
      const referenceBlock = this.findReferenceBlock(position);
      if (!referenceBlock) {
        return false;
      }

      // 参照ブロックの位置を取得
      const refPos = referenceBlock.position;
      
      // 配置位置が参照ブロックの隣接位置であることを確認
      const dx = position.x - refPos.x;
      const dy = position.y - refPos.y;
      const dz = position.z - refPos.z;
      
      // 配置方向を計算（参照ブロックから配置位置への方向）
      const faceVector = new Vec3(
        Math.sign(dx) || 0,
        Math.sign(dy) || 0,
        Math.sign(dz) || 0
      );
      
      // ブロックを配置
      try {
        await this.bot.placeBlock(referenceBlock, faceVector);
      } catch (error) {
        if (this.logger) {
          this.logger.error(`[建築実行] placeBlock呼び出しエラー:`, error.message);
        }
        return false;
      }
      
      // 配置確認（少し待ってから確認）
      await new Promise(resolve => setTimeout(resolve, 300));
      const placedBlock = this.bot.blockAt(position);
      
      return placedBlock && (placedBlock.name === blockType || placedBlock.name.includes(blockType));
    } catch (error) {
      if (this.logger) {
        this.logger.error(`[建築実行] ブロック配置エラー:`, error.message);
      } else {
        console.error(`[建築実行] ブロック配置エラー:`, error.message);
      }
      return false;
    }
  }

  /**
   * 配置可能な参照ブロックを探す
   * @param {Vec3} position - 配置位置
   * @returns {Object|null} 参照ブロック
   */
  findReferenceBlock(position) {
    // 配置位置の周囲6方向をチェック
    const directions = [
      new Vec3(0, -1, 0),  // 下
      new Vec3(0, 1, 0),   // 上
      new Vec3(-1, 0, 0),  // 西
      new Vec3(1, 0, 0),   // 東
      new Vec3(0, 0, -1),  // 北
      new Vec3(0, 0, 1)    // 南
    ];

    for (const dir of directions) {
      const refPos = position.plus(dir);
      const refBlock = this.bot.blockAt(refPos);
      
      if (refBlock && refBlock.name !== 'air') {
        return refBlock;
      }
    }

    // 参照ブロックが見つからない場合は、下のブロックを使用
    const bottomPos = position.plus(new Vec3(0, -1, 0));
    const bottomBlock = this.bot.blockAt(bottomPos);
    return bottomBlock;
  }

  /**
   * ブロックを配置順にソート
   * @param {Array} blocks - ブロック配列
   * @param {Object} basePosition - 基準位置
   * @returns {Array} ソートされたブロック配列
   */
  sortBlocks(blocks, basePosition) {
    return [...blocks].sort((a, b) => {
      // まずY座標でソート（下から上へ）
      if (a.y !== b.y) {
        return a.y - b.y;
      }
      
      // Y座標が同じ場合は、基準位置からの距離でソート（近い順）
      const distA = Math.sqrt(
        Math.pow(a.x, 2) + Math.pow(a.y, 2) + Math.pow(a.z, 2)
      );
      const distB = Math.sqrt(
        Math.pow(b.x, 2) + Math.pow(b.y, 2) + Math.pow(b.z, 2)
      );
      
      return distA - distB;
    });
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
   * 建築をキャンセル
   */
  cancel() {
    if (this.isBuilding) {
      this.bot.pathfinder.setGoal(null);
      this.isBuilding = false;
      this.currentPlan = null;
    }
  }
}

module.exports = BuildingExecutor;

