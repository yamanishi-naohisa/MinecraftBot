/**
 * アイテム受け渡し機能
 * プレイヤーにアイテムを渡す
 */

class ItemDelivery {
  constructor(bot) {
    this.bot = bot;
  }

  /**
   * プレイヤーにアイテムを渡す（ドロップ）
   * @param {string} playerName - プレイヤー名
   * @param {string} itemName - アイテム名
   * @param {number} quantity - 数量
   * @returns {Promise<boolean>} 成功したかどうか
   */
  async deliverItems(playerName, itemName, quantity) {
    try {
      console.log(`[受け渡し] ${playerName}に${itemName}を${quantity}個渡します`);

      // プレイヤーを検索（大文字小文字を区別しない）
      let player = null;
      const lowerPlayerName = playerName.toLowerCase();
      
      for (const [name, p] of Object.entries(this.bot.players)) {
        if (name.toLowerCase() === lowerPlayerName) {
          player = p;
          break;
        }
      }

      // プレイヤーが見つからない場合、エンティティから検索
      if (!player || !player.entity) {
        for (const [entityId, entity] of Object.entries(this.bot.entities)) {
          if (entity && entity.username && entity.username.toLowerCase() === lowerPlayerName) {
            // プレイヤーオブジェクトを作成
            player = { entity: entity };
            break;
          }
        }
      }

      if (!player || !player.entity || !player.entity.position) {
        console.log(`[受け渡し] プレイヤー "${playerName}" が見つかりません`);
        return false;
      }

      const playerPos = player.entity.position;
      const botPos = this.bot.entity.position;
      const distance = botPos.distanceTo(playerPos);

      // プレイヤーが遠い場合は近づく
      if (distance > 5) {
        console.log(`[受け渡し] プレイヤーに近づきます（距離: ${distance.toFixed(2)}）`);
        const pathfinder = require('mineflayer-pathfinder').pathfinder;
        const { GoalNear } = require('mineflayer-pathfinder').goals;
        
        if (!this.bot.pathfinder) {
          this.bot.loadPlugin(pathfinder);
        }

        const goal = new GoalNear(playerPos.x, playerPos.y, playerPos.z, 2);
        this.bot.pathfinder.setGoal(goal);

        // 近づくまで待機（最大10秒）
        await new Promise((resolve) => {
          const timeout = setTimeout(() => {
            resolve();
          }, 10000);

          const checkDistance = setInterval(() => {
            const currentDistance = this.bot.entity.position.distanceTo(playerPos);
            if (currentDistance < 3) {
              clearInterval(checkDistance);
              clearTimeout(timeout);
              resolve();
            }
          }, 500);
        });
      }

      // アイテムを取得
      const ItemCollector = require('./ItemCollector');
      const collector = new ItemCollector(this.bot);
      const items = collector.getItems(itemName, quantity);

      if (items.length === 0) {
        console.log(`[受け渡し] ${itemName}が見つかりません`);
        return false;
      }

      // アイテムをドロップ
      let droppedCount = 0;
      for (const { item, count } of items) {
        try {
          // アイテムを手に持つ
          await this.bot.equip(item, 'hand');
          
          // アイテムをドロップ
          for (let i = 0; i < count; i++) {
            await this.bot.toss(item.type, null, 1);
            droppedCount++;
            await new Promise(resolve => setTimeout(resolve, 200)); // 少し待機
          }
        } catch (error) {
          console.error(`[受け渡し] アイテムドロップエラー:`, error.message);
        }
      }

      console.log(`[受け渡し] ${droppedCount}個のアイテムをドロップしました`);
      return droppedCount > 0;

    } catch (error) {
      console.error('[受け渡し] エラー:', error.message);
      return false;
    }
  }

  /**
   * インベントリ内のアイテムをすべてドロップ
   * @param {string} itemName - アイテム名
   * @param {number} quantity - 数量（指定しない場合はすべて）
   */
  async dropItems(itemName, quantity = null) {
    try {
      const ItemCollector = require('./ItemCollector');
      const collector = new ItemCollector(this.bot);
      
      const targetQuantity = quantity || collector.getItemCount(itemName);
      const items = collector.getItems(itemName, targetQuantity);

      let droppedCount = 0;
      for (const { item, count } of items) {
        try {
          await this.bot.equip(item, 'hand');
          for (let i = 0; i < count; i++) {
            await this.bot.toss(item.type, null, 1);
            droppedCount++;
            await new Promise(resolve => setTimeout(resolve, 200));
          }
        } catch (error) {
          console.error(`[受け渡し] ドロップエラー:`, error.message);
        }
      }

      return droppedCount;
    } catch (error) {
      console.error('[受け渡し] ドロップエラー:', error.message);
      return 0;
    }
  }
}

module.exports = ItemDelivery;

