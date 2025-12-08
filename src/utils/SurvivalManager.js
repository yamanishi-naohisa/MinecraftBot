/**
 * ボットの生存管理
 * モブからの攻撃を回避し、基本的な生存機能を提供
 */

class SurvivalManager {
  constructor(bot) {
    this.bot = bot;
    this.isFighting = false;
    this.lastHealth = 20;
    this.setupEventListeners();
  }

  setupEventListeners() {
    // エンティティが近づいてきたら反応
    this.bot.on('entityHurt', (entity) => {
      if (entity === this.bot.entity) {
        console.log(`[生存] ボットがダメージを受けました。HP: ${this.bot.health}/${this.bot.maxHealth}`);
        this.lastHealth = this.bot.health;
      }
    });

    // 敵対的なモブが近づいてきたら反応
    this.bot.on('entitySpawn', (entity) => {
      if (this.isHostileMob(entity)) {
        const distance = this.bot.entity.position.distanceTo(entity.position);
        if (distance < 8) {
          console.log(`[生存] 敵対的なモブが近づいています: ${entity.name} (距離: ${distance.toFixed(2)})`);
          this.avoidMob(entity);
        }
      }
    });

    // 定期的に周囲のモブをチェック
    setInterval(() => {
      this.checkNearbyMobs();
    }, 2000); // 2秒ごと

    // HPが低い場合の警告
    setInterval(() => {
      if (this.bot.health < 10 && this.bot.health < this.lastHealth) {
        console.log(`[生存警告] HPが低いです: ${this.bot.health}/${this.bot.maxHealth}`);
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
   * モブを回避
   */
  avoidMob(entity) {
    if (this.isFighting) return;

    try {
      const distance = this.bot.entity.position.distanceTo(entity.position);
      
      if (distance < 5) {
        console.log(`[生存] モブから逃げます: ${entity.name}`);
        this.isFighting = true;

        // モブから離れる方向に移動
        const botPos = this.bot.entity.position;
        const mobPos = entity.position;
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

        // 逃げる方向の座標
        const targetX = botPos.x + direction.x * 10;
        const targetZ = botPos.z + direction.z * 10;

        // 移動（パスファインディングがない場合は単純な移動）
        this.bot.lookAt(mobPos, true).then(() => {
          // 反対方向を見る
          this.bot.lookAt({
            x: targetX,
            y: botPos.y,
            z: targetZ
          }, true);
        });

        // 3秒後に戦闘状態を解除
        setTimeout(() => {
          this.isFighting = false;
        }, 3000);
      }
    } catch (error) {
      console.error('[生存] モブ回避エラー:', error.message);
      this.isFighting = false;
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

      this.avoidMob(closest);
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

