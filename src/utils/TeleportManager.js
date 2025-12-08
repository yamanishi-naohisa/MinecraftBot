/**
 * ボットのテレポート管理
 * プレイヤーの近くにテレポートする機能
 */

const pathfinder = require('mineflayer-pathfinder').pathfinder;
const { GoalBlock, GoalNear } = require('mineflayer-pathfinder').goals;

class TeleportManager {
  constructor(bot) {
    this.bot = bot;
    // パスファインディングプラグインをロード
    this.bot.loadPlugin(pathfinder);
    // プレイヤーの位置を記録するマップ
    this.playerPositions = new Map();
    
    // エンティティの位置更新を監視
    this.setupEntityTracking();
  }
  
  /**
   * エンティティの位置を追跡
   */
  setupEntityTracking() {
    // エンティティが移動したときに位置を記録
    this.bot.on('entityMoved', (entity) => {
      if (entity && entity.type === 'player' && entity.username) {
        if (entity.position) {
          this.playerPositions.set(entity.username.toLowerCase(), {
            x: entity.position.x,
            y: entity.position.y,
            z: entity.position.z,
            timestamp: Date.now()
          });
        }
      }
    });
    
    // エンティティがスポーンしたときに位置を記録
    this.bot.on('entitySpawn', (entity) => {
      if (entity && entity.type === 'player' && entity.username) {
        if (entity.position) {
          this.playerPositions.set(entity.username.toLowerCase(), {
            x: entity.position.x,
            y: entity.position.y,
            z: entity.position.z,
            timestamp: Date.now()
          });
        }
      }
    });
  }

  /**
   * プレイヤーの近くにテレポート
   */
  async teleportToPlayer(playerName) {
    try {
      console.log(`[テレポート] プレイヤー "${playerName}" を検索中...`);
      console.log(`[テレポート] bot.players のキー: ${Object.keys(this.bot.players).join(', ')}`);
      console.log(`[テレポート] bot.entities の数: ${Object.keys(this.bot.entities).length}`);
      
      // 方法1: bot.playersから検索
      let player = null;
      let playerEntity = null;
      
      for (const [key, value] of Object.entries(this.bot.players)) {
        if (key.toLowerCase() === playerName.toLowerCase()) {
          player = value;
          console.log(`[テレポート] bot.players でプレイヤー "${key}" を見つけました`);
          break;
        }
      }
      
      // 方法2: bot.entitiesから直接検索（プレイヤーエンティティ）
      if (!player || !player.entity) {
        console.log(`[テレポート] bot.entities から検索中...`);
        for (const [entityId, entity] of Object.entries(this.bot.entities)) {
          if (entity && entity.type === 'player' && entity.username) {
            if (entity.username.toLowerCase() === playerName.toLowerCase()) {
              playerEntity = entity;
              console.log(`[テレポート] bot.entities でプレイヤー "${entity.username}" (ID: ${entityId}) を見つけました`);
              break;
            }
          }
        }
      } else if (player.entity) {
        playerEntity = player.entity;
      }
      
      // 方法3: すべてのエンティティを再確認（念のため）
      if (!playerEntity) {
        console.log(`[テレポート] 全エンティティを再確認中...`);
        for (const [entityId, entity] of Object.entries(this.bot.entities)) {
          if (entity) {
            // タイプで確認
            if (entity.type === 'player' && entity.username) {
              if (entity.username.toLowerCase() === playerName.toLowerCase()) {
                playerEntity = entity;
                console.log(`[テレポート] 再確認でプレイヤー "${entity.username}" (ID: ${entityId}) を見つけました`);
                break;
              }
            }
            // usernameプロパティで確認（タイプが不明な場合）
            if (entity.username && entity.username.toLowerCase() === playerName.toLowerCase()) {
              playerEntity = entity;
              console.log(`[テレポート] usernameでプレイヤー "${entity.username}" (ID: ${entityId}) を見つけました`);
              break;
            }
          }
        }
      }
      
      // 位置情報を取得
      let playerPos = null;
      
      if (playerEntity && playerEntity.position) {
        playerPos = playerEntity.position;
        console.log(`[テレポート] エンティティの位置を使用: X=${playerPos.x.toFixed(2)}, Y=${playerPos.y.toFixed(2)}, Z=${playerPos.z.toFixed(2)}`);
      } else if (player && player.entity && player.entity.position) {
        playerPos = player.entity.position;
        console.log(`[テレポート] player.entity の位置を使用`);
      } else if (player) {
        // プレイヤーオブジェクトは存在するが、エンティティがない場合
        // チャットで位置を聞く代わりに、少し待ってから再試行
        console.log(`[テレポート] プレイヤーは見つかりましたが、エンティティがまだロードされていません`);
        console.log(`[テレポート] 1秒待ってから再試行します...`);
        
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        // 再試行: player.entityを再確認
        if (player.entity && player.entity.position) {
          playerPos = player.entity.position;
          console.log(`[テレポート] 再試行で player.entity の位置を取得しました`);
        } else {
          // 再試行: bot.entitiesから再検索
          for (const [entityId, entity] of Object.entries(this.bot.entities)) {
            if (entity && entity.username && entity.username.toLowerCase() === playerName.toLowerCase()) {
              if (entity.position) {
                playerPos = entity.position;
                console.log(`[テレポート] 再試行でエンティティの位置を取得しました`);
                break;
              }
            }
          }
        }
        
        if (!playerPos) {
          // 最後の手段: 記録された位置を使用
          const recordedPos = this.playerPositions.get(playerName.toLowerCase());
          if (recordedPos) {
            const age = Date.now() - recordedPos.timestamp;
            if (age < 30000) { // 30秒以内の位置情報のみ使用
              playerPos = {
                x: recordedPos.x,
                y: recordedPos.y,
                z: recordedPos.z
              };
              console.log(`[テレポート] 記録された位置を使用 (${Math.floor(age / 1000)}秒前): X=${playerPos.x.toFixed(2)}, Y=${playerPos.y.toFixed(2)}, Z=${playerPos.z.toFixed(2)}`);
            } else {
              console.log(`[テレポート] 記録された位置が古すぎます (${Math.floor(age / 1000)}秒前)`);
            }
          }
          
          if (!playerPos) {
            console.log(`[テレポート] プレイヤーの位置情報が見つかりません`);
            console.log(`[テレポート] player オブジェクト: ${player ? JSON.stringify(Object.keys(player)) : 'null'}`);
            console.log(`[テレポート] playerEntity: ${playerEntity ? '存在' : 'null'}`);
            console.log(`[テレポート] 記録された位置: ${recordedPos ? JSON.stringify(recordedPos) : 'なし'}`);
            return false;
          }
        }
      } else {
        console.log(`[テレポート] プレイヤーが見つかりません`);
        return false;
      }

      const botPos = this.bot.entity.position;

      // プレイヤーの近く（2ブロック横）にテレポート
      const targetPos = {
        x: playerPos.x + 2,
        y: playerPos.y,
        z: playerPos.z
      };

      console.log(`[テレポート] ${playerName}の近くに移動します`);
      console.log(`[テレポート] 現在位置: X=${botPos.x.toFixed(2)}, Y=${botPos.y.toFixed(2)}, Z=${botPos.z.toFixed(2)}`);
      console.log(`[テレポート] プレイヤー位置: X=${playerPos.x.toFixed(2)}, Y=${playerPos.y.toFixed(2)}, Z=${playerPos.z.toFixed(2)}`);
      console.log(`[テレポート] 目標位置: X=${targetPos.x.toFixed(2)}, Y=${targetPos.y.toFixed(2)}, Z=${targetPos.z.toFixed(2)}`);

      // パスファインディングを使用して移動
      if (this.bot.entity) {
        try {
          const goal = new GoalNear(targetPos.x, targetPos.y, targetPos.z, 1);
          this.bot.pathfinder.setGoal(goal);
          console.log(`[テレポート] パスファインディングで移動を開始します`);
          
          // 移動状況を監視
          const moveInterval = setInterval(() => {
            if (this.bot.entity && this.bot.entity.position) {
              const currentPos = this.bot.entity.position;
              const distance = currentPos.distanceTo(targetPos);
              console.log(`[移動] 現在位置: X=${currentPos.x.toFixed(2)}, Y=${currentPos.y.toFixed(2)}, Z=${currentPos.z.toFixed(2)} (目標まで: ${distance.toFixed(2)})`);
            }
          }, 1000); // 1秒ごとに座標を出力
          
          // 移動完了を待つ（最大15秒）
          return new Promise((resolve) => {
            const timeout = setTimeout(() => {
              clearInterval(moveInterval);
              console.log(`[テレポート] 移動がタイムアウトしましたが、移動は継続中です`);
              resolve(true);
            }, 15000);
            
            // 目標位置に近づいたかチェック
            const checkDistance = setInterval(() => {
              if (this.bot.entity && this.bot.entity.position) {
                const distance = this.bot.entity.position.distanceTo(targetPos);
                if (distance < 2) {
                  clearInterval(checkDistance);
                  clearInterval(moveInterval);
                  clearTimeout(timeout);
                  console.log(`[テレポート] 目標位置に到達しました（距離: ${distance.toFixed(2)}）`);
                  resolve(true);
                }
              }
            }, 500);
          });
        } catch (error) {
          console.error('[テレポート] パスファインディングエラー:', error.message);
          console.error('[テレポート] エラースタック:', error.stack);
          return false;
        }
      } else {
        console.error('[テレポート] ボットエンティティが存在しません');
        return false;
      }
    } catch (error) {
      console.error('[テレポート] エラー:', error.message);
      console.error('[テレポート] エラースタック:', error.stack);
      return false;
    }
  }

  /**
   * 指定座標にテレポート
   */
  async teleportToPosition(x, y, z) {
    try {
      const targetPos = { x, y, z };
      console.log(`[テレポート] 座標 (${x}, ${y}, ${z}) にテレポートします`);
      
      if (!this.bot.entity) {
        console.error('[テレポート] ボットエンティティが存在しません');
        return false;
      }
      
      // パスファインディングを使用して移動
      try {
        const botPos = this.bot.entity.position;
        console.log(`[移動] 現在位置: X=${botPos.x.toFixed(2)}, Y=${botPos.y.toFixed(2)}, Z=${botPos.z.toFixed(2)}`);
        console.log(`[移動] 目標位置: X=${targetPos.x.toFixed(2)}, Y=${targetPos.y.toFixed(2)}, Z=${targetPos.z.toFixed(2)}`);
        
        const goal = new GoalBlock(targetPos.x, targetPos.y, targetPos.z);
        this.bot.pathfinder.setGoal(goal);
        console.log(`[テレポート] パスファインディングで移動を開始します`);
        
        // 移動状況を監視
        const moveInterval = setInterval(() => {
          if (this.bot.entity && this.bot.entity.position) {
            const currentPos = this.bot.entity.position;
            const distance = currentPos.distanceTo(targetPos);
            console.log(`[移動] 現在位置: X=${currentPos.x.toFixed(2)}, Y=${currentPos.y.toFixed(2)}, Z=${currentPos.z.toFixed(2)} (目標まで: ${distance.toFixed(2)})`);
          }
        }, 1000); // 1秒ごとに座標を出力
        
        // 移動完了を待つ（最大15秒）
        return new Promise((resolve) => {
          const timeout = setTimeout(() => {
            clearInterval(moveInterval);
            console.log(`[テレポート] 移動がタイムアウトしましたが、移動は継続中です`);
            resolve(true);
          }, 15000);
          
          // パスファインディングのイベントを監視
          const checkGoal = () => {
            if (this.bot.pathfinder.isMoving()) {
              // まだ移動中
              setTimeout(checkGoal, 500);
            } else {
              // 移動完了
              clearInterval(moveInterval);
              clearTimeout(timeout);
              console.log(`[テレポート] 移動が完了しました`);
              resolve(true);
            }
          };
          
          // 最初のチェックを少し待ってから実行
          setTimeout(checkGoal, 1000);
          
          // 目標位置に近づいたかチェック
          const checkDistance = setInterval(() => {
            if (this.bot.entity && this.bot.entity.position) {
              const distance = this.bot.entity.position.distanceTo(targetPos);
              if (distance < 2) {
                clearInterval(checkDistance);
                clearInterval(moveInterval);
                clearTimeout(timeout);
                console.log(`[テレポート] 目標位置に到達しました（距離: ${distance.toFixed(2)}）`);
                resolve(true);
              }
            }
          }, 500);
        });
      } catch (error) {
        console.error('[テレポート] パスファインディングエラー:', error.message);
        console.error('[テレポート] エラースタック:', error.stack);
        return false;
      }
    } catch (error) {
      console.error('[テレポート] エラー:', error.message);
      console.error('[テレポート] エラースタック:', error.stack);
      return false;
    }
  }

  /**
   * 現在の位置を取得
   */
  getCurrentPosition() {
    if (!this.bot.entity || !this.bot.entity.position) {
      return null;
    }
    const pos = this.bot.entity.position;
    return {
      x: Math.floor(pos.x),
      y: Math.floor(pos.y),
      z: Math.floor(pos.z)
    };
  }

  /**
   * 自動追従機能を開始
   * @param {Function} isIdleCallback - ボットがアイドル状態かどうかを返すコールバック
   * @param {string} targetPlayerName - 追従するプレイヤー名（省略時は最初に見つかったプレイヤー）
   * @param {number} followDistance - 追従を開始する距離（デフォルト: 10ブロック）
   * @param {number} checkInterval - チェック間隔（ミリ秒、デフォルト: 2000）
   */
  startAutoFollow(isIdleCallback, targetPlayerName = null, followDistance = 10, checkInterval = 2000) {
    if (this.followInterval) {
      console.log('[自動追従] 既に追従中です');
      return;
    }

    console.log(`[自動追従] 自動追従を開始します（距離: ${followDistance}ブロック、間隔: ${checkInterval}ms）`);
    
    let lastPlayerPositions = new Map(); // 前回の位置を記録
    
    this.followInterval = setInterval(() => {
      try {
        // ボットがアイドル状態でない場合は追従しない
        if (!isIdleCallback || !isIdleCallback()) {
          return;
        }

        // ボットが移動中の場合も追従しない
        if (this.bot.pathfinder && this.bot.pathfinder.isMoving()) {
          return;
        }

        // 追従対象のプレイヤーを決定
        let playerToFollow = null;
        let playerName = targetPlayerName;

        if (!playerName) {
          // 最初に見つかったプレイヤーを追従対象にする
          for (const [name, player] of Object.entries(this.bot.players)) {
            if (name !== this.bot.username && player && player.entity) {
              playerToFollow = player.entity;
              playerName = name;
              break;
            }
          }

          // bot.playersに見つからない場合、bot.entitiesから検索
          if (!playerToFollow) {
            for (const [entityId, entity] of Object.entries(this.bot.entities)) {
              if (entity && entity.type === 'player' && entity.username && entity.username !== this.bot.username) {
                playerToFollow = entity;
                playerName = entity.username;
                break;
              }
            }
          }
        } else {
          // 指定されたプレイヤーを検索
          const player = this.bot.players[playerName];
          if (player && player.entity) {
            playerToFollow = player.entity;
          } else {
            // bot.entitiesから検索
            for (const [entityId, entity] of Object.entries(this.bot.entities)) {
              if (entity && entity.username && entity.username.toLowerCase() === playerName.toLowerCase()) {
                playerToFollow = entity;
                break;
              }
            }
          }
        }

        if (!playerToFollow || !playerToFollow.position) {
          return; // プレイヤーが見つからない場合は何もしない
        }

        const playerPos = playerToFollow.position;
        const botPos = this.bot.entity.position;
        const distance = botPos.distanceTo(playerPos);

        // 前回の位置を取得
        const lastPos = lastPlayerPositions.get(playerName.toLowerCase());
        
        if (lastPos) {
          // プレイヤーが移動した距離を計算
          const movedDistance = Math.sqrt(
            Math.pow(playerPos.x - lastPos.x, 2) +
            Math.pow(playerPos.y - lastPos.y, 2) +
            Math.pow(playerPos.z - lastPos.z, 2)
          );

          // プレイヤーが一定距離以上移動し、かつボットから離れている場合
          if (movedDistance > 3 && distance > followDistance) {
            console.log(`[自動追従] ${playerName}が移動しました（移動距離: ${movedDistance.toFixed(2)}、ボットとの距離: ${distance.toFixed(2)}）`);
            this.teleportToPlayer(playerName).catch(err => {
              console.error('[自動追従] 追従エラー:', err.message);
            });
          }
        }

        // 現在の位置を記録
        lastPlayerPositions.set(playerName.toLowerCase(), {
          x: playerPos.x,
          y: playerPos.y,
          z: playerPos.z
        });

      } catch (error) {
        console.error('[自動追従] エラー:', error.message);
      }
    }, checkInterval);
  }

  /**
   * 自動追従機能を停止
   */
  stopAutoFollow() {
    if (this.followInterval) {
      clearInterval(this.followInterval);
      this.followInterval = null;
      console.log('[自動追従] 自動追従を停止しました');
    }
  }
}

module.exports = TeleportManager;

