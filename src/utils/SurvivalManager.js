/**
 * ボットの生存管理
 * モブからの攻撃を回避・反撃し、基本的な生存機能を提供
 */

const Vec3 = require('vec3');
const pathfinder = require('mineflayer-pathfinder').pathfinder;
const { GoalNear } = require('mineflayer-pathfinder').goals;

class SurvivalManager {
  constructor(bot) {
    this.bot = bot;
    this.isFighting = false;
    this.lastHealth = 20;
    this.lastDeathPosition = null; // 最後に死んだ位置
    this.isEating = false;
    this.currentTarget = null; // 現在攻撃中のモブ
    this.setupEventListeners();
  }

  setupEventListeners() {
    // パスファインディングプラグインをロード
    if (!this.bot.pathfinder) {
      this.bot.loadPlugin(pathfinder);
    }

    // エンティティが近づいてきたら反応
    this.bot.on('entityHurt', (entity) => {
      if (entity === this.bot.entity) {
        console.log(`[生存] ボットがダメージを受けました。HP: ${this.bot.health}/${this.bot.maxHealth}`);
        this.lastHealth = this.bot.health;
        
        // HPが低い場合は食料を食べる
        if (this.bot.health < 10 && this.bot.food > 0) {
          this.eatFood();
        }
      }
    });

    // 敵対的なモブが近づいてきたら反応
    this.bot.on('entitySpawn', (entity) => {
      if (this.isHostileMob(entity)) {
        const distance = this.bot.entity.position.distanceTo(entity.position);
        if (distance < 8) {
          console.log(`[生存] 敵対的なモブが近づいています: ${entity.name} (距離: ${distance.toFixed(2)})`);
          this.attackMob(entity);
        }
      }
    });

    // ボットが死んだときの処理
    this.bot.on('death', () => {
      console.log(`[生存] ボットが死亡しました`);
      if (this.bot.entity && this.bot.entity.position) {
        this.lastDeathPosition = {
          x: this.bot.entity.position.x,
          y: this.bot.entity.position.y,
          z: this.bot.entity.position.z
        };
        console.log(`[生存] 死亡位置を記録: (${this.lastDeathPosition.x.toFixed(2)}, ${this.lastDeathPosition.y.toFixed(2)}, ${this.lastDeathPosition.z.toFixed(2)})`);
      }
    });

    // ボットがスポーンしたときの処理
    this.bot.on('spawn', () => {
      console.log(`[生存] ボットがスポーンしました`);
      if (this.lastDeathPosition) {
        console.log(`[生存] 死亡位置に戻ります: (${this.lastDeathPosition.x.toFixed(2)}, ${this.lastDeathPosition.y.toFixed(2)}, ${this.lastDeathPosition.z.toFixed(2)})`);
        // 少し待ってから移動
        setTimeout(() => {
          this.returnToDeathPosition();
        }, 2000);
      }
    });

    // 定期的に周囲のモブをチェック
    setInterval(() => {
      this.checkNearbyMobs();
    }, 2000); // 2秒ごと

    // HPと食料を定期的にチェック
    setInterval(() => {
      if (this.bot.health < 10 && this.bot.food > 0) {
        this.eatFood();
      }
      this.lastHealth = this.bot.health;
    }, 1000);
  }

  /**
   * 敵対的なモブかどうかを判定
   */
  isHostileMob(entity) {
    if (!entity || !entity.name) return false;
    
    const hostileMobs = [
      'zombie', 'skeleton', 'spider', 'creeper', 'enderman',
      'witch', 'slime', 'magma_cube', 'phantom', 'drowned',
      'husk', 'stray', 'zombie_villager', 'pillager', 'vindicator',
      'evoker', 'vex', 'zoglin', 'piglin_brute', 'warden'
    ];

    return hostileMobs.includes(entity.name.toLowerCase());
  }

  /**
   * 最適な武器を装備
   */
  async equipBestWeapon() {
    try {
      // 武器の優先順位（強い順）
      const weaponPriority = [
        'netherite_sword', 'diamond_sword', 'iron_sword', 'golden_sword', 'stone_sword', 'wooden_sword',
        'netherite_axe', 'diamond_axe', 'iron_axe', 'golden_axe', 'stone_axe', 'wooden_axe'
      ];

      // インベントリから武器を検索
      const inventory = this.bot.inventory.items();
      let bestWeapon = null;
      let bestPriority = Infinity;

      for (const item of inventory) {
        const itemName = item.name;
        const priority = weaponPriority.indexOf(itemName);
        
        if (priority !== -1 && priority < bestPriority) {
          bestWeapon = item;
          bestPriority = priority;
        }
      }

      // 武器が見つかった場合は装備
      if (bestWeapon) {
        // 既に装備している場合はスキップ
        const currentItem = this.bot.inventory.slots[this.bot.getEquipmentDestSlot('hand')];
        if (currentItem && currentItem.name === bestWeapon.name) {
          return true; // 既に装備済み
        }

        console.log(`[生存] 武器を装備します: ${bestWeapon.name}`);
        await this.bot.equip(bestWeapon, 'hand');
        return true;
      } else {
        // 武器がない場合は石の剣を作成
        console.log(`[生存] 武器が見つかりません。石の剣を作成します。`);
        const crafted = await this.craftStoneSword();
        if (crafted) {
          // 作成した武器を装備
          const sword = this.bot.inventory.items().find(item => item.name === 'stone_sword');
          if (sword) {
            await this.bot.equip(sword, 'hand');
            return true;
          }
        }
        console.log(`[生存] 武器を作成できませんでした。逃げます。`);
        return false; // 武器が作れなかった場合はfalseを返す
      }
    } catch (error) {
      console.error('[生存] 武器装備エラー:', error.message);
      return false;
    }
  }

  /**
   * 石の剣を作成
   */
  async craftStoneSword() {
    try {
      console.log(`[クラフト] 石の剣を作成開始...`);

      // 必要な材料を確認
      const cobblestone = this.bot.inventory.items().find(item => item.name === 'cobblestone');
      const stick = this.bot.inventory.items().find(item => item.name === 'stick');

      // 材料が不足している場合は収集
      if (!cobblestone || cobblestone.count < 1) {
        console.log(`[クラフト] 丸石を収集します...`);
        const collected = await this.collectMaterial('cobblestone', 1);
        if (!collected) {
          console.log(`[クラフト] 丸石の収集に失敗しました`);
          return false;
        }
      }

      if (!stick || stick.count < 1) {
        console.log(`[クラフト] 棒を作成または収集します...`);
        const stickCrafted = await this.craftStick();
        if (!stickCrafted) {
          console.log(`[クラフト] 棒の作成に失敗しました`);
          return false;
        }
      }

      // クラフトテーブルを探すまたは作成
      const craftingTable = await this.findOrCreateCraftingTable();
      if (!craftingTable) {
        console.log(`[クラフト] クラフトテーブルが見つかりません`);
        return false;
      }

      // クラフトテーブルを開く
      let table = null;
      try {
        table = await this.bot.openChest(craftingTable);
      } catch (error) {
        // openChestが失敗した場合は、直接クラフトテーブルを使用
        console.log(`[クラフト] クラフトテーブルを直接使用します`);
      }

      // 石の剣のレシピ
      // クラフトグリッド:
      // [空][空][空]
      // [空][丸石][空]
      // [空][棒][空]
      
      const recipe = this.bot.recipesFor(this.bot.mcData.itemsByName.stone_sword.id, null, 1, table)[0];
      if (!recipe) {
        console.log(`[クラフト] 石の剣のレシピが見つかりません`);
        if (table) await this.bot.closeChest(table);
        return false;
      }

      // クラフト実行
      await this.bot.craft(recipe, table, 1);
      if (table) await this.bot.closeChest(table);

      console.log(`[クラフト] 石の剣を作成しました`);
      return true;

    } catch (error) {
      console.error('[クラフト] 石の剣作成エラー:', error.message);
      return false;
    }
  }

  /**
   * 棒を作成
   */
  async craftStick() {
    try {
      // 木の板を確認
      let planks = this.bot.inventory.items().find(item => 
        item.name.includes('planks')
      );

      if (!planks || planks.count < 2) {
        // 木の板がない場合は木を収集して作成
        console.log(`[クラフト] 木の板を作成するために木を収集します...`);
        const logCollected = await this.collectMaterial('oak_log', 1);
        if (!logCollected) {
          return false;
        }

        // 木の板を作成（作業台不要）
        const log = this.bot.inventory.items().find(item => item.name.includes('log'));
        if (log) {
          const planksRecipe = this.bot.recipesFor(this.bot.mcData.itemsByName.oak_planks.id, null, 4)[0];
          if (planksRecipe) {
            await this.bot.craft(planksRecipe, null, 4);
            console.log(`[クラフト] 木の板を作成しました`);
            planks = this.bot.inventory.items().find(item => item.name.includes('planks'));
          }
        }
      }

      if (!planks || planks.count < 2) {
        console.log(`[クラフト] 木の板が不足しています`);
        return false;
      }

      // 棒のレシピ: 木の板2個を縦に並べる
      // 作業台不要でクラフト可能
      const recipe = this.bot.recipesFor(this.bot.mcData.itemsByName.stick.id, null, 1)[0];
      if (recipe) {
        await this.bot.craft(recipe, null, 1);
        console.log(`[クラフト] 棒を作成しました`);
        return true;
      }

      return false;
    } catch (error) {
      console.error('[クラフト] 棒作成エラー:', error.message);
      return false;
    }
  }

  /**
   * 材料を収集
   */
  async collectMaterial(materialName, quantity) {
    try {
      const BlockFinder = require('./BlockFinder');
      const ItemCollector = require('./ItemCollector');
      const ToolManager = require('./ToolManager');
      
      const finder = new BlockFinder(this.bot);
      const toolManager = new ToolManager(this.bot);
      const collector = new ItemCollector(this.bot, toolManager);

      // ブロックタイプを取得
      const blockTypes = finder.getBlockTypesForItem(materialName);
      if (blockTypes.length === 0) {
        blockTypes.push(materialName);
      }

      // ブロックを検索
      const blocks = finder.findBlocks(blockTypes, 32, quantity * 2);
      if (blocks.length === 0) {
        console.log(`[クラフト] ${materialName}が見つかりません`);
        return false;
      }

      // ブロックを収集
      const collected = await collector.collectBlocks(blocks, quantity, materialName);
      return collected >= quantity;

    } catch (error) {
      console.error(`[クラフト] 材料収集エラー (${materialName}):`, error.message);
      return false;
    }
  }

  /**
   * クラフトテーブルを探すまたは作成
   */
  async findOrCreateCraftingTable() {
    try {
      // インベントリにクラフトテーブルがあるか確認
      const tableItem = this.bot.inventory.items().find(item => item.name === 'crafting_table');
      if (tableItem) {
        // 既にクラフトテーブルを持っている場合は、近くに設置
        const BlockFinder = require('./BlockFinder');
        const finder = new BlockFinder(this.bot);
        
        // 周辺の空きスペースを探す
        const botPos = this.bot.entity.position;
        const targetPos = new Vec3(
          Math.floor(botPos.x) + 1,
          Math.floor(botPos.y),
          Math.floor(botPos.z)
        );

        // クラフトテーブルを設置
        await this.bot.equip(tableItem, 'hand');
        const targetBlock = this.bot.blockAt(targetPos);
        if (targetBlock && targetBlock.name === 'air') {
          await this.bot.placeBlock(targetBlock, new Vec3(targetPos.x, targetPos.y, targetPos.z));
          // 設置したブロックを取得
          const placedBlock = this.bot.blockAt(targetPos);
          console.log(`[クラフト] クラフトテーブルを設置しました`);
          return placedBlock;
        }
      }

      // クラフトテーブルがない場合は作成
      console.log(`[クラフト] クラフトテーブルを作成します...`);
      let planks = this.bot.inventory.items().find(item => 
        item.name.includes('planks')
      );

      if (!planks || planks.count < 4) {
        // 木の板を収集して作成
        const logCollected = await this.collectMaterial('oak_log', 1);
        if (!logCollected) {
          return null;
        }

        // 木の板を作成（作業台不要）
        const log = this.bot.inventory.items().find(item => item.name.includes('log'));
        if (log) {
          const planksRecipe = this.bot.recipesFor(this.bot.mcData.itemsByName.oak_planks.id, null, 4)[0];
          if (planksRecipe) {
            await this.bot.craft(planksRecipe, null, 4);
            console.log(`[クラフト] 木の板を作成しました`);
            planks = this.bot.inventory.items().find(item => item.name.includes('planks'));
          }
        }
      }

      if (!planks || planks.count < 4) {
        console.log(`[クラフト] 木の板が不足しています`);
        return null;
      }

      // クラフトテーブルのレシピ（作業台不要）
      const recipe = this.bot.recipesFor(this.bot.mcData.itemsByName.crafting_table.id, null, 1)[0];
      if (recipe) {
        await this.bot.craft(recipe, null, 1);
        console.log(`[クラフト] クラフトテーブルを作成しました`);
        
        // 作成したクラフトテーブルを設置
        const newTable = this.bot.inventory.items().find(item => item.name === 'crafting_table');
        if (newTable) {
          await this.bot.equip(newTable, 'hand');
          const botPos = this.bot.entity.position;
          const targetPos = new Vec3(
            Math.floor(botPos.x) + 1,
            Math.floor(botPos.y),
            Math.floor(botPos.z)
          );
          const targetBlock = this.bot.blockAt(targetPos);
          if (targetBlock && targetBlock.name === 'air') {
            await this.bot.placeBlock(targetBlock, new Vec3(targetPos.x, targetPos.y, targetPos.z));
            // 設置したブロックを取得
            const placedBlock = this.bot.blockAt(targetPos);
            return placedBlock;
          }
        }
      }

      return null;
    } catch (error) {
      console.error('[クラフト] クラフトテーブル作成エラー:', error.message);
      return null;
    }
  }

  /**
   * モブから逃げる
   */
  async fleeFromMob(entity) {
    try {
      const botPos = this.bot.entity.position;
      const mobPos = entity.position;
      const distance = botPos.distanceTo(mobPos);
      
      if (distance < 8) {
        console.log(`[生存] モブから逃げます: ${entity.name} (距離: ${distance.toFixed(2)})`);
        this.isFighting = true;

        // モブから離れる方向を計算
        const direction = {
          x: botPos.x - mobPos.x,
          z: botPos.z - mobPos.z
        };
        
        // 正規化
        const length = Math.sqrt(direction.x * direction.x + direction.z * direction.z);
        if (length > 0) {
          direction.x /= length;
          direction.z /= length;
        }

        // 逃げる方向の座標（20ブロック先）
        const targetX = botPos.x + direction.x * 20;
        const targetZ = botPos.z + direction.z * 20;
        const targetY = botPos.y;

        console.log(`[移動] 現在位置: X=${botPos.x.toFixed(2)}, Y=${botPos.y.toFixed(2)}, Z=${botPos.z.toFixed(2)}`);
        console.log(`[移動] 目標位置: X=${targetX.toFixed(2)}, Y=${targetY.toFixed(2)}, Z=${targetZ.toFixed(2)}`);

        // パスファインディングで逃げる
        const goal = new GoalNear(targetX, targetY, targetZ, 2);
        this.bot.pathfinder.setGoal(goal);

        // 移動状況を監視
        const moveInterval = setInterval(() => {
          if (this.bot.entity && this.bot.entity.position) {
            const currentPos = this.bot.entity.position;
            console.log(`[移動] 現在位置: X=${currentPos.x.toFixed(2)}, Y=${currentPos.y.toFixed(2)}, Z=${currentPos.z.toFixed(2)}`);
          }
        }, 1000); // 1秒ごとに座標を出力

        // 10秒後に停止
        setTimeout(() => {
          clearInterval(moveInterval);
          this.isFighting = false;
        }, 10000);
      }
    } catch (error) {
      console.error('[生存] モブ回避エラー:', error.message);
      this.isFighting = false;
    }
  }

  /**
   * モブを攻撃
   */
  async attackMob(entity) {
    if (this.isFighting && this.currentTarget === entity) return;

    try {
      const distance = this.bot.entity.position.distanceTo(entity.position);
      
      if (distance < 8) {
        console.log(`[生存] モブを攻撃します: ${entity.name} (距離: ${distance.toFixed(2)})`);
        this.isFighting = true;
        this.currentTarget = entity;

        // 武器を装備（失敗した場合は逃げる）
        const weaponEquipped = await this.equipBestWeapon();
        if (!weaponEquipped) {
          console.log(`[生存] 武器が装備できませんでした。モブから逃げます。`);
          await this.fleeFromMob(entity);
          return;
        }

        const botPos = this.bot.entity.position;
        console.log(`[移動] 現在位置: X=${botPos.x.toFixed(2)}, Y=${botPos.y.toFixed(2)}, Z=${botPos.z.toFixed(2)}`);

        // モブに向かって移動
        if (distance > 3) {
          const goal = new GoalNear(entity.position.x, entity.position.y, entity.position.z, 2);
          this.bot.pathfinder.setGoal(goal);
          console.log(`[移動] モブに接近中: 目標位置 X=${entity.position.x.toFixed(2)}, Y=${entity.position.y.toFixed(2)}, Z=${entity.position.z.toFixed(2)}`);
        }

        // モブを見る
        const lookAtPos = entity.position.offset ? 
          entity.position.offset(0, entity.height || 1, 0) : 
          new Vec3(entity.position.x, entity.position.y + (entity.height || 1), entity.position.z);
        await this.bot.lookAt(lookAtPos, true).catch(() => {});

        // 移動状況を監視
        const moveInterval = setInterval(() => {
          if (this.bot.entity && this.bot.entity.position) {
            const currentPos = this.bot.entity.position;
            console.log(`[移動] 現在位置: X=${currentPos.x.toFixed(2)}, Y=${currentPos.y.toFixed(2)}, Z=${currentPos.z.toFixed(2)}`);
          }
        }, 1000); // 1秒ごとに座標を出力

        // 攻撃を繰り返す
        const attackInterval = setInterval(() => {
          // エンティティが有効かどうかを確認
          const entityValid = entity && entity.position && 
            Object.values(this.bot.entities).includes(entity);
          
          if (!entityValid || !this.bot.entity) {
            clearInterval(attackInterval);
            clearInterval(moveInterval);
            this.isFighting = false;
            this.currentTarget = null;
            return;
          }

          const currentDistance = this.bot.entity.position.distanceTo(entity.position);
          
          if (currentDistance < 4) {
            // モブを見る
            const lookAtPos = entity.position.offset ? 
              entity.position.offset(0, entity.height || 1, 0) : 
              new Vec3(entity.position.x, entity.position.y + (entity.height || 1), entity.position.z);
            this.bot.lookAt(lookAtPos, true).catch(() => {});
            // 攻撃
            this.bot.attack(entity);
          } else if (currentDistance > 8) {
            // 遠すぎる場合は停止
            clearInterval(attackInterval);
            clearInterval(moveInterval);
            this.isFighting = false;
            this.currentTarget = null;
          }
        }, 500);

        // 10秒後にタイムアウト
        setTimeout(() => {
          clearInterval(attackInterval);
          clearInterval(moveInterval);
          this.isFighting = false;
          this.currentTarget = null;
        }, 10000);
      }
    } catch (error) {
      console.error('[生存] モブ攻撃エラー:', error.message);
      this.isFighting = false;
      this.currentTarget = null;
    }
  }

  /**
   * 食料を食べる
   */
  async eatFood() {
    if (this.isEating) return;
    if (this.bot.food >= 20) return; // 満腹の場合は不要

    try {
      // 食べられるアイテムを探す
      const foodItems = this.bot.inventory.items().filter(item => {
        const foodTypes = [
          'apple', 'bread', 'cooked_beef', 'cooked_porkchop', 'cooked_chicken',
          'cooked_mutton', 'cooked_rabbit', 'golden_apple', 'enchanted_golden_apple',
          'carrot', 'potato', 'baked_potato', 'beetroot', 'melon_slice',
          'pumpkin_pie', 'cookie', 'mushroom_stew', 'rabbit_stew', 'beetroot_soup'
        ];
        return foodTypes.some(type => item.name.includes(type));
      });

      if (foodItems.length === 0) {
        console.log(`[生存] 食べられるアイテムが見つかりません`);
        return;
      }

      const food = foodItems[0];
      console.log(`[生存] 食料を食べます: ${food.name} (HP: ${this.bot.health}/${this.bot.maxHealth})`);
      
      this.isEating = true;
      await this.bot.equip(food, 'hand');
      await this.bot.consume();
      this.isEating = false;
      
      console.log(`[生存] 食料を食べました (HP: ${this.bot.health}/${this.bot.maxHealth})`);
    } catch (error) {
      console.error('[生存] 食料摂取エラー:', error.message);
      this.isEating = false;
    }
  }

  /**
   * 死亡位置に戻る
   */
  async returnToDeathPosition() {
    if (!this.lastDeathPosition) return;

    try {
      const botPos = this.bot.entity.position;
      console.log(`[生存] 死亡位置に移動します`);
      console.log(`[移動] 現在位置: X=${botPos.x.toFixed(2)}, Y=${botPos.y.toFixed(2)}, Z=${botPos.z.toFixed(2)}`);
      console.log(`[移動] 目標位置: X=${this.lastDeathPosition.x.toFixed(2)}, Y=${this.lastDeathPosition.y.toFixed(2)}, Z=${this.lastDeathPosition.z.toFixed(2)}`);
      
      const goal = new GoalNear(
        this.lastDeathPosition.x,
        this.lastDeathPosition.y,
        this.lastDeathPosition.z,
        2
      );
      this.bot.pathfinder.setGoal(goal);

      // 移動状況を監視
      const moveInterval = setInterval(() => {
        if (this.bot.entity && this.bot.entity.position) {
          const currentPos = this.bot.entity.position;
          const distance = currentPos.distanceTo(new Vec3(
            this.lastDeathPosition.x,
            this.lastDeathPosition.y,
            this.lastDeathPosition.z
          ));
          console.log(`[移動] 現在位置: X=${currentPos.x.toFixed(2)}, Y=${currentPos.y.toFixed(2)}, Z=${currentPos.z.toFixed(2)} (目標まで: ${distance.toFixed(2)})`);
          
          if (distance < 3) {
            clearInterval(moveInterval);
            console.log(`[移動] 目標位置に到達しました`);
          }
        }
      }, 1000); // 1秒ごとに座標を出力

      // 30秒後にタイムアウト
      setTimeout(() => {
        clearInterval(moveInterval);
      }, 30000);
    } catch (error) {
      console.error('[生存] 死亡位置への移動エラー:', error.message);
    }
  }

  /**
   * 周囲のモブをチェック
   */
  checkNearbyMobs() {
    if (!this.bot.entity) return;

    const botPos = this.bot.entity.position;
    const nearbyMobs = Object.values(this.bot.entities)
      .filter(entity => {
        if (!this.isHostileMob(entity)) return false;
        if (!entity.position) return false;
        const distance = botPos.distanceTo(entity.position);
        return distance < 10;
      });

    if (nearbyMobs.length > 0) {
      const closest = nearbyMobs.reduce((prev, curr) => {
        const prevDist = botPos.distanceTo(prev.position);
        const currDist = botPos.distanceTo(curr.position);
        return currDist < prevDist ? curr : prev;
      });

      this.attackMob(closest);
    }
  }

  /**
   * 生存管理を停止
   */
  stop() {
    // イベントリスナーは自動的にクリーンアップされる
    this.isFighting = false;
  }
}

module.exports = SurvivalManager;

