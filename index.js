// 環境変数を最初に読み込む
require('dotenv').config();

const ConfigManager = require('./src/config/ConfigManager');
const ConnectionManager = require('./src/managers/ConnectionManager');
const ChatHandler = require('./src/handlers/ChatHandler');
const AIIntegration = require('./src/managers/AIIntegration');
const BuildingPlanner = require('./src/managers/BuildingPlanner');
const InventoryManager = require('./src/managers/InventoryManager');
const BuildingExecutor = require('./src/managers/BuildingExecutor');
const Logger = require('./src/utils/Logger');
const SurvivalManager = require('./src/utils/SurvivalManager');
const TeleportManager = require('./src/utils/TeleportManager');
const ItemCollectionManager = require('./src/utils/ItemCollectionManager');
const UserConfirmation = require('./src/utils/UserConfirmation');
const CommandHandler = require('./src/handlers/CommandHandler');
const InteractiveCommandHandler = require('./src/handlers/InteractiveCommandHandler');

class MinecraftBuildingBot {
  constructor() {
    this.configManager = new ConfigManager();
    this.connectionManager = null;
    this.chatHandler = null;
    this.survivalManager = null;
    this.teleportManager = null;
    this.itemCollectionManager = null;
    this.aiIntegration = null;
    this.buildingPlanner = null;
    this.inventoryManager = null;
    this.buildingExecutor = null;
    this.userConfirmation = null;
    this.commandHandler = null;
    this.interactiveCommandHandler = null;
    this.bot = null;
    this.logger = new Logger();
    // ボットの状態管理
    this.isIdle = true; // アイドル状態かどうか
    this.currentTask = null; // 現在実行中のタスク
    this.followInterval = null; // 自動追従のインターバル
  }

  /**
   * ボットを初期化
   */
  async initialize() {
    try {
      this.logger.info('=== マインクラフトAI建築ボット 初期化中 ===');
      
      // 設定を読み込み
      const config = this.configManager.load();
      this.logger.success('設定ファイルを読み込みました');

      // 接続管理を初期化
      this.connectionManager = new ConnectionManager(this.configManager);
      
      // サーバーに接続
      this.bot = await this.connectionManager.connect();
      
      // チャットハンドラーを初期化
      this.chatHandler = new ChatHandler(this.bot, this.configManager, this.logger);
      
      // 生存管理を初期化
      this.survivalManager = new SurvivalManager(this.bot);
      
      // テレポート管理を初期化
      this.teleportManager = new TeleportManager(this.bot);
      
      // アイテム収集管理を初期化
      this.itemCollectionManager = new ItemCollectionManager(this.bot);
      
      // AI統合を初期化
      this.aiIntegration = new AIIntegration(this.configManager, this.logger);
      
      // 建築計画モジュールを初期化
      this.buildingPlanner = new BuildingPlanner(this.configManager);
      
      // ユーザー確認機能を初期化
      this.userConfirmation = new UserConfirmation(this.bot, this.chatHandler, this.logger);
      
      // インベントリ管理を初期化
      this.inventoryManager = new InventoryManager(this.bot, this.userConfirmation, this.logger);
      
      // 建築実行モジュールを初期化
      this.buildingExecutor = new BuildingExecutor(this.bot, this.logger);
      
      // イベントリスナーの設定
      this.setupEventListeners();
      
      // コマンドハンドラを初期化
      this.commandHandler = new CommandHandler(this.bot, this.logger);
      this.interactiveCommandHandler = new InteractiveCommandHandler(this.bot, this.logger);
      
      // コマンドイベントをリッスン
      this.bot.on('command', async (data) => {
        await this.handleBuildingInstruction(data);
      });
      
      // コマンド入力モードを開始（設定に応じて）
      const commandMode = process.env.COMMAND_MODE || 'none'; // 'console', 'interactive', 'file', 'http', 'none'
      if (commandMode === 'console') {
        this.commandHandler.startCommandLineMode();
      } else if (commandMode === 'interactive') {
        // 対話型モードを開始
        this.interactiveCommandHandler.startInteractiveMode();
      } else if (commandMode === 'file') {
        this.commandHandler.startFileWatchMode();
      } else if (commandMode === 'http') {
        const port = parseInt(process.env.HTTP_PORT || '3000');
        this.commandHandler.startHttpServerMode(port);
      }
      
      // 自動追従機能を開始
      this.startAutoFollow();
      
      this.logger.success('=== 初期化完了 ===');
      this.logger.info(`ボット名: ${this.bot.username}`);
      this.logger.info(`サーバー: ${config.server.host}:${config.server.port}`);
      if (commandMode !== 'none') {
        this.logger.info(`コマンドモード: ${commandMode}`);
      }
      
    } catch (error) {
      this.logger.error('初期化エラー:', error);
      process.exit(1);
    }
  }

  /**
   * イベントリスナーの設定
   */
  setupEventListeners() {
    // プレイヤーが参加したときのイベント
    this.bot.on('playerJoined', (player) => {
      console.log(`[プレイヤー] ${player.username} が参加しました`);
      console.log(`[デバッグ] 現在のプレイヤーリスト: ${Object.keys(this.bot.players).join(', ')}`);
    });

    // プレイヤーが退出したときのイベント
    this.bot.on('playerLeft', (player) => {
      console.log(`[プレイヤー] ${player.username} が退出しました`);
    });
    
    // エンティティがスポーンしたときのイベント（プレイヤー検出の改善）
    this.bot.on('entitySpawn', (entity) => {
      if (entity.type === 'player' && entity.username) {
        console.log(`[プレイヤー] エンティティとして ${entity.username} がスポーンしました`);
      }
    });

    // チャットイベント
    this.bot.on('chat', async (username, message) => {
      try {
        // チャットを送信したプレイヤーの位置を記録（即座に、すべてのチャットに対して）
        if (this.teleportManager) {
          console.log(`[位置記録] チャット送信者 "${username}" の位置を記録試行中...`);
          
          let positionRecorded = false;
          
          // 方法1: bot.playersから取得
          if (this.bot.players[username]) {
            const player = this.bot.players[username];
            console.log(`[位置記録] bot.players["${username}"] が見つかりました`);
            
            if (player.entity && player.entity.position) {
              this.teleportManager.playerPositions.set(username.toLowerCase(), {
                x: player.entity.position.x,
                y: player.entity.position.y,
                z: player.entity.position.z,
                timestamp: Date.now()
              });
              console.log(`[位置記録] player.entityから記録: X=${player.entity.position.x.toFixed(2)}, Y=${player.entity.position.y.toFixed(2)}, Z=${player.entity.position.z.toFixed(2)}`);
              positionRecorded = true;
            } else {
              console.log(`[位置記録] player.entityがnullまたは位置情報なし`);
            }
          } else {
            console.log(`[位置記録] bot.players["${username}"] が見つかりません`);
          }
          
          // 方法2: bot.entitiesから検索（方法1が失敗した場合、または追加で確認）
          if (!positionRecorded) {
            console.log(`[位置記録] bot.entitiesから検索中... (総数: ${Object.keys(this.bot.entities).length})`);
            for (const [entityId, entity] of Object.entries(this.bot.entities)) {
              if (entity) {
                // usernameで検索
                if (entity.username && entity.username.toLowerCase() === username.toLowerCase()) {
                  if (entity.position) {
                    this.teleportManager.playerPositions.set(username.toLowerCase(), {
                      x: entity.position.x,
                      y: entity.position.y,
                      z: entity.position.z,
                      timestamp: Date.now()
                    });
                    console.log(`[位置記録] bot.entities[${entityId}]から記録: X=${entity.position.x.toFixed(2)}, Y=${entity.position.y.toFixed(2)}, Z=${entity.position.z.toFixed(2)}`);
                    positionRecorded = true;
                    break;
                  } else {
                    console.log(`[位置記録] エンティティ ${entityId} の位置情報なし`);
                  }
                }
              }
            }
            
            if (!positionRecorded) {
              console.log(`[位置記録] "${username}" の位置を記録できませんでした`);
            }
          }
        } else {
          console.log(`[位置記録] teleportManagerが初期化されていません`);
        }
        
        const result = this.chatHandler.onChat(username, message);
        
        // resultがundefinedまたは無視されたメッセージの場合は処理しない
        if (!result || result.ignored) {
          return;
        }
        
        if (result.isMentioned) {
          // 非同期処理なので、エラーが発生してもボットを切断しない
          this.handleBuildingInstruction(result).catch(error => {
            this.logger.error('建築指示処理エラー:', error.message);
          });
        }
      } catch (error) {
        this.logger.error('チャットイベント処理エラー:', error.message);
        this.logger.error('エラースタック:', error.stack);
        // エラーが発生してもボットを切断しない
      }
    });

    // エラーイベント
    this.bot.on('error', (err) => {
      this.logger.error('ボットエラー:', err.message || err);
      // エラーが発生しても自動再接続を試行しない（手動で再接続）
    });

    // 終了イベント
    process.on('SIGINT', () => {
      this.logger.info('\n終了シグナルを受信しました。ボットを切断します...');
      this.shutdown();
    });

    process.on('SIGTERM', () => {
      this.logger.info('\n終了シグナルを受信しました。ボットを切断します...');
      this.shutdown();
    });
  }

  /**
   * 建築指示の処理（Phase 2で実装予定）
   */
  async handleBuildingInstruction(result) {
    try {
      console.log(`[デバッグ] handleBuildingInstruction 呼び出し: ${JSON.stringify(result)}`);
      
      const { username, instruction } = result;
      
      // ボット自身のメッセージは処理しない（無限ループ防止）
      if (username === this.bot.username) {
        console.log(`[デバッグ] ボット自身のメッセージのため処理をスキップ`);
        return;
      }
      
      console.log(`[建築指示] ${username}: ${instruction}`);
      
      // チャットを送信したプレイヤーの位置を記録（来てコマンドの場合）
      const lowerInstruction = instruction.toLowerCase().trim();
      if (lowerInstruction.includes('来て') || 
          lowerInstruction.includes('ここに') ||
          lowerInstruction === 'come' ||
          lowerInstruction.includes('come here')) {
        // プレイヤーの位置を記録
        if (this.bot.players[username]) {
          const player = this.bot.players[username];
          // エンティティを再確認
          if (player.entity && player.entity.position) {
            this.teleportManager.playerPositions.set(username.toLowerCase(), {
              x: player.entity.position.x,
              y: player.entity.position.y,
              z: player.entity.position.z,
              timestamp: Date.now()
            });
            console.log(`[テレポート] チャット送信時の位置を記録: X=${player.entity.position.x.toFixed(2)}, Y=${player.entity.position.y.toFixed(2)}, Z=${player.entity.position.z.toFixed(2)}`);
          } else {
            // エンティティが見つからない場合、bot.entitiesから検索
            for (const [entityId, entity] of Object.entries(this.bot.entities)) {
              if (entity && entity.username && entity.username.toLowerCase() === username.toLowerCase()) {
                if (entity.position) {
                  this.teleportManager.playerPositions.set(username.toLowerCase(), {
                    x: entity.position.x,
                    y: entity.position.y,
                    z: entity.position.z,
                    timestamp: Date.now()
                  });
                  console.log(`[テレポート] エンティティから位置を記録: X=${entity.position.x.toFixed(2)}, Y=${entity.position.y.toFixed(2)}, Z=${entity.position.z.toFixed(2)}`);
                  break;
                }
              }
            }
          }
        }
      }
      
      // 特別なコマンドを処理
      // "来て" または "ここに来て" コマンド
      if (lowerInstruction.includes('来て') || 
          lowerInstruction.includes('ここに') ||
          lowerInstruction === 'come' ||
          lowerInstruction.includes('come here')) {
        // 少し待ってからテレポート（プレイヤー情報の更新を待つ）
        await new Promise(resolve => setTimeout(resolve, 500));
        
        this.isIdle = false;
        this.currentTask = 'teleport';
        try {
          const success = await this.teleportManager.teleportToPlayer(username);
          if (success) {
            this.chatHandler.sendResponse(`${username}の近くに移動しました！`);
          } else {
            // 代替方法: 座標を聞く
            const botPos = this.teleportManager.getCurrentPosition();
            if (botPos) {
              this.chatHandler.sendResponse(`申し訳ありません。${username}を見つけることができませんでした。`);
              this.chatHandler.sendResponse(`私の現在位置: X=${botPos.x}, Y=${botPos.y}, Z=${botPos.z}`);
              this.chatHandler.sendResponse(`座標を教えていただければ、そこに移動します。例: "座標 100 64 200"`);
            } else {
              this.chatHandler.sendResponse(`申し訳ありません。${username}を見つけることができませんでした。`);
            }
          }
        } finally {
          this.isIdle = true;
          this.currentTask = null;
        }
        return;
      }
      
      // アイテム収集の指示を処理（例: "木を10個取ってきて"）
      const collectionKeywords = ['取って', '集めて', '持って', 'get', 'collect', 'gather'];
      const hasCollectionKeyword = collectionKeywords.some(keyword => lowerInstruction.includes(keyword));
      
      if (hasCollectionKeyword) {
        console.log(`[収集] アイテム収集の指示を検出: "${instruction}"`);
        this.isIdle = false;
        this.currentTask = 'item_collection';
        this.chatHandler.sendResponse(`了解しました！「${instruction}」を実行します。`);
        
        try {
          const success = await this.itemCollectionManager.processCollectionRequest(instruction, username);
          if (success) {
            this.chatHandler.sendResponse(`完了しました！`);
          } else {
            this.chatHandler.sendResponse(`申し訳ありません。アイテムの収集に失敗しました。`);
          }
        } finally {
          this.isIdle = true;
          this.currentTask = null;
        }
        return;
      }
      
      // 座標指定でのテレポート（複数の形式に対応）
      // 形式1: "座標 100 64 200" または "coordinate 100 64 200"
      // 形式2: "100 64 200" (3つの数字が連続)
      // 形式3: "-128 69 -100" (負の数も含む)
      let coordMatch = instruction.match(/(?:座標|coordinate|tp|teleport)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)/i);
      
      // 形式2: キーワードなしで3つの数字が連続している場合
      if (!coordMatch) {
        coordMatch = instruction.match(/^(-?\d+)\s+(-?\d+)\s+(-?\d+)$/);
      }
      
      if (coordMatch) {
        const x = parseInt(coordMatch[1]);
        const y = parseInt(coordMatch[2]);
        const z = parseInt(coordMatch[3]);
        console.log(`[座標移動] 座標 (${x}, ${y}, ${z}) への移動を開始します`);
        this.isIdle = false;
        this.currentTask = 'teleport';
        try {
          const success = await this.teleportManager.teleportToPosition(x, y, z);
          if (success) {
            this.chatHandler.sendResponse(`座標 (${x}, ${y}, ${z}) に移動しました！`);
          } else {
            this.chatHandler.sendResponse(`座標 (${x}, ${y}, ${z}) への移動に失敗しました。`);
          }
        } finally {
          this.isIdle = true;
          this.currentTask = null;
        }
        return;
      }
      
      // 建築指示の処理
      this.isIdle = false;
      this.currentTask = 'building';
      
      try {
        const responseMessage = `了解しました！「${instruction}」を建築計画を作成します。`;
        this.logger.debugLog(`返信メッセージを送信: "${responseMessage}"`);
        this.chatHandler.sendResponse(responseMessage);
        
        // AIコンテキストを構築
        this.logger.building('AIコンテキストを構築中...');
        const context = this.aiIntegration.getContext(this.bot);
        this.logger.building(`コンテキスト構築完了: 位置(${context.botPosition.x}, ${context.botPosition.y}, ${context.botPosition.z})`);
        
        // AI APIを呼び出して建築計画を生成
        this.logger.building('AIに建築計画を依頼中...');
        const aiResponse = await this.aiIntegration.generateBuildingPlan(instruction, context);
        this.logger.building('AIからの応答を受信しました');
        
        // 建築計画を生成
        this.logger.building('建築計画を生成中...');
        aiResponse.instruction = instruction; // 元の指示を保存
        const buildingPlan = this.buildingPlanner.plan(aiResponse, context);
        this.logger.building(`建築計画を生成しました: ID=${buildingPlan.id}, ブロック数=${buildingPlan.blocks.length}`);
        
        // 建築計画をログに出力（デバッグ用）
        this.logger.info(`[建築計画] タイプ: ${buildingPlan.buildingType}`);
        this.logger.info(`[建築計画] 寸法: ${buildingPlan.dimensions.width}x${buildingPlan.dimensions.height}x${buildingPlan.dimensions.depth}`);
        this.logger.info(`[建築計画] 使用材料タイプ: ${buildingPlan.materialTypes.join(', ')}`);
        this.logger.info(`[建築計画] 必要材料:`);
        buildingPlan.materials.forEach(req => {
          this.logger.info(`  - ${req.blockType}: ${req.quantity}個`);
        });
        
        // Phase 3: 建築実行
        this.chatHandler.sendResponse(`建築計画を作成しました！`);
        this.chatHandler.sendResponse(`タイプ: ${buildingPlan.buildingType}, ブロック数: ${buildingPlan.blocks.length}個`);
        this.chatHandler.sendResponse(`必要材料: ${buildingPlan.materials.map(m => `${m.blockType} x${m.quantity}`).join(', ')}`);
        
        // 材料を確認
        this.logger.building('材料を確認中...');
        const materialCheck = this.inventoryManager.checkMaterials(buildingPlan.materials);
        
        if (!materialCheck.hasAll) {
          this.logger.building('材料が不足しています。収集を開始します...');
          this.chatHandler.sendResponse(`材料が不足しています。収集を開始します...`);
          
          const collected = await this.inventoryManager.collectMissingMaterials(materialCheck.missing, username);
          if (!collected) {
            this.chatHandler.sendResponse(`申し訳ありません。必要な材料を収集できませんでした。`);
            this.isIdle = true;
            this.currentTask = null;
            return;
          }
          
          this.chatHandler.sendResponse(`材料の収集が完了しました！`);
        }
        
        // 建築を実行
        this.logger.building('建築を開始します...');
        this.chatHandler.sendResponse(`建築を開始します...`);
        
        const basePosition = {
          x: Math.floor(context.botPosition.x),
          y: Math.floor(context.botPosition.y),
          z: Math.floor(context.botPosition.z)
        };
        
        // 進捗コールバック
        const progressCallback = (placed, total) => {
          if (placed % 10 === 0 || placed === total) {
            const percentage = ((placed / total) * 100).toFixed(1);
            this.logger.building(`建築進捗: ${placed}/${total} (${percentage}%)`);
          }
        };
        
        const result = await this.buildingExecutor.execute(buildingPlan, basePosition, progressCallback);
        
        if (result.success) {
          this.chatHandler.sendResponse(`建築が完了しました！ ${result.placed}個のブロックを配置しました。`);
          this.logger.building(`建築完了: ${result.placed}個のブロックを配置しました`);
        } else {
          this.chatHandler.sendResponse(`建築が完了しましたが、${result.failed}個のブロック配置に失敗しました。`);
          this.logger.building(`建築完了: ${result.placed}個成功、${result.failed}個失敗`);
        }
        
        this.isIdle = true;
        this.currentTask = null;
      } catch (error) {
        this.logger.error('建築指示処理エラー:', error.message);
        this.logger.error('エラースタック:', error.stack);
        this.chatHandler.sendResponse(`申し訳ありません。建築計画の生成に失敗しました: ${error.message}`);
        this.isIdle = true;
        this.currentTask = null;
      }
    } catch (error) {
      this.logger.error('建築指示処理エラー:', error.message);
      this.logger.error('エラースタック:', error.stack);
      // エラーが発生してもボットを切断しない
    }
  }

  /**
   * 自動追従機能を開始
   */
  startAutoFollow() {
    // ボットがアイドル状態かどうかを返すコールバック
    const isIdleCallback = () => {
      return this.isIdle && !this.currentTask;
    };

    // 自動追従を開始（2秒ごとにチェック、10ブロック以上離れたら追従）
    setTimeout(() => {
      this.teleportManager.startAutoFollow(isIdleCallback, null, 10, 2000);
      this.logger.info('[自動追従] 自動追従機能を有効化しました');
    }, 5000); // 初期化後5秒待ってから開始
  }

  /**
   * ボットをシャットダウン
   */
  shutdown() {
    // コマンドハンドラを停止
    if (this.commandHandler) {
      this.commandHandler.stop();
    }
    if (this.interactiveCommandHandler) {
      this.interactiveCommandHandler.stop();
    }
    
    // 自動追従を停止
    if (this.teleportManager) {
      this.teleportManager.stopAutoFollow();
    }
    
    if (this.connectionManager) {
      this.connectionManager.disconnect();
    }
    this.logger.info('ボットを終了しました');
    process.exit(0);
  }
}

// メイン実行
if (require.main === module) {
  const bot = new MinecraftBuildingBot();
  bot.initialize().catch(error => {
    // loggerは初期化前なのでconsole.errorを使用
    console.error('致命的なエラー:', error);
    process.exit(1);
  });
}

module.exports = MinecraftBuildingBot;

