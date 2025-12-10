// 環境変数を最初に読み込む
require('dotenv').config();

const mineflayer = require('mineflayer');
const collectBlock = require('mineflayer-collectblock').plugin;
const pathfinder = require('mineflayer-pathfinder').pathfinder;
const { GoalNear } = require('mineflayer-pathfinder').goals;
const Vec3 = require('vec3');
const Logger = require('./src/utils/Logger');
const ConfigManager = require('./src/config/ConfigManager');

/**
 * フェーズA：シンプル安全枠＋木〜石ツール自動化
 * - サバイバル簡易（回避優先、夜はベッドがあれば就寝）
 * - すべての処理にタイムアウトを設定してフリーズ防止
 * - 木→板→棒→木ツルハシ→石ツールまでを自動化
 * - 作業台は必ず明示的なブロックを指定（nullは渡さない）
 * - 作業台がインベントリに無ければユーザーから受領するまで待機
 */
class MinecraftBuildingBot {
  constructor() {
    this.logger = new Logger();
    this.configManager = new ConfigManager();
    this.bot = null;
    this.botConfig = null;
    this.httpServer = null;
    this.isIdle = true;
    this.currentTask = null;
    this.waitingForCraftingTableInterval = null;
    this.mcData = null;
    this.reconnectInProgress = false;
    this.userCommandQueue = [];
    this.resumeTask = null;
  }

  async initialize() {
    const config = this.configManager.load();
    this.botConfig = {
      host: config.server?.host || process.env.MC_HOST || 'localhost',
      port: config.server?.port || parseInt(process.env.MC_PORT || '25565', 10),
      username: config.server?.username || process.env.MC_USERNAME || 'BuildingBot',
      password: config.server?.password || process.env.MC_PASSWORD
    };

    // グローバルエラーハンドラ（落ちないようにする）
    process.on('unhandledRejection', (reason) => {
      this.logger.error(`[unhandledRejection] ${reason}`);
    });
    process.on('uncaughtException', (err) => {
      this.logger.error(`[uncaughtException] ${err.message || err}`);
    });

    this.setupManualReconnectInput();
    this.startHttpServer();
    await this.connectBot();
  }

  setupSafety() {
    // ダメージ時は距離を取る
    this.bot.on('entityHurt', (entity) => {
      if (entity === this.bot.entity) {
        this.logger.warn(`[安全] ダメージ検知 HP=${this.bot.health}`);
        this.simpleFlee(6);
      }
    });

    // 夜はベッドがあれば寝る（簡易）
    this.bot.on('time', async () => {
      try {
        if (!this.bot.isSleeping && this.bot.time?.isNight) {
          const bedPos = this.findBed(16);
          if (bedPos) {
            this.logger.info('[安全] 夜なので就寝を試行します');
            await this.safeGoto(bedPos, 1, 5000);
            const bedBlock = this.bot.blockAt(bedPos);
            if (bedBlock) {
              await this.bot.sleep(bedBlock);
              this.logger.info('[安全] 就寝しました');
            }
          }
        }
      } catch (e) {
        // 寝れなくても続行
      }
    });
  }

  setupEvents() {
    this.bot.once('spawn', async () => {
      this.logger.success('スポーン完了');
      // mcDataのロード
      try {
        this.mcData = require('minecraft-data')(this.bot.version);
        this.bot.mcData = this.mcData;
      } catch (e) {
        this.logger.error(`[初期化] mcDataのロードに失敗: ${e.message}`);
      }
      try {
        await this.bootstrapTools();
      } catch (e) {
        this.logger.error(`[初期化] ツール準備に失敗: ${e.message}`);
      }
    });

    this.bot.on('error', (err) => {
      this.logger.error(`Botエラー: ${err.message || err}`);
    });

    // 手動再接続用に、接続終了をログ
    this.bot.on('end', (reason) => {
      this.logger.warn(`[接続] 切断されました: ${reason}`);
      this.logger.warn('手動再接続するにはコンソールで「reconnect」または「r」を入力してください。');
    });

    this.bot.on('kicked', (reason) => {
      this.logger.warn(`[接続] キックされました: ${reason}`);
      this.logger.warn('手動再接続するにはコンソールで「reconnect」または「r」を入力してください。');
    });
  }

  async bootstrapTools() {
    // 作業台確認
    if (!this.hasItem('crafting_table')) {
      this.logger.warn('[初期化] 作業台がありません。ユーザーからの受領を待機します。');
      this.waitCraftingTable();
      return;
    }

    // 木ツルハシが無ければ作成（木材・棒が無ければ木を収集）
    await this.ensureWoodPickaxe();
    // 石ツールを揃える（石・棒が無ければ収集）
    await this.ensureStoneTools();

    this.logger.success('[初期化] 基本ツールの準備が完了しました');
  }

  waitCraftingTable() {
    if (this.waitingForCraftingTableInterval) return;
    this.waitingForCraftingTableInterval = setInterval(async () => {
      if (this.hasItem('crafting_table')) {
        clearInterval(this.waitingForCraftingTableInterval);
        this.waitingForCraftingTableInterval = null;
        this.logger.success('[初期化] 作業台を受け取りました。ツール準備を再開します。');
        await this.bootstrapTools();
      }
    }, 3000);
  }

  hasItem(name) {
    return this.bot.inventory.items().some(i => i.name === name);
  }

  countItem(name) {
    return this.bot.inventory.items().filter(i => i.name === name).reduce((a, b) => a + b.count, 0);
  }

  findBed(radius) {
    const pos = this.bot.findBlocks({
      matching: b => b && b.name && b.name.endsWith('_bed'),
      maxDistance: radius,
      count: 1
    })[0];
    return pos ? new Vec3(pos.x, pos.y, pos.z) : null;
  }

  async simpleFlee(distance = 6) {
    try {
      const botPos = this.bot.entity.position;
      const target = botPos.offset((Math.random() - 0.5) * distance, 0, (Math.random() - 0.5) * distance);
      await this.safeGoto(target, 2, 4000);
    } catch (e) {
      // 失敗しても無視
    }
  }

  async safeGoto(pos, range = 1, timeout = 8000) {
    const goal = new GoalNear(pos.x, pos.y, pos.z, range);
    return this.withTimeout(
      () => this.bot.pathfinder.goto(goal),
      timeout,
      '移動タイムアウト'
    );
  }

  async collectBlockAt(pos, timeout = 10000) {
    const block = this.bot.blockAt(pos);
    if (!block) throw new Error('ブロック未検出');
    return this.withTimeout(
      () => this.bot.collectBlock.collect(block),
      timeout,
      '収集タイムアウト'
    );
  }

  async withTimeout(fn, timeoutMs, timeoutMsg = 'タイムアウト') {
    let timer;
    return Promise.race([
      fn(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(timeoutMsg)), timeoutMs);
      })
    ]).finally(() => clearTimeout(timer));
  }

  async ensureWoodPickaxe() {
    if (this.hasItem('wooden_pickaxe')) return;
    this.logger.info('[初期化] 木のツルハシを用意します');

    // 作業台がなければ先に作る（ログからプランク→作業台はテーブル不要）
    if (!this.hasItem('crafting_table')) {
      this.logger.info('[初期化] 作業台がないため作成します');
      await this.ensureLogs(1);
      await this.ensurePlanks(4); // ログ→プランク（テーブル不要）
      await this.craftWithTable('crafting_table', 1); // テーブル不要でクラフト可
    }

    // 木材と棒を確保（プランク・棒はテーブル不要でクラフト可）
    await this.ensureLogs(2);
    await this.ensurePlanks(4);
    await this.ensureSticks(2);

    await this.craftWithTable('wooden_pickaxe', 1);
  }

  async ensureStoneTools() {
    const stoneTools = ['stone_pickaxe', 'stone_axe', 'stone_shovel'];
    const missing = stoneTools.filter(t => !this.hasItem(t));
    if (missing.length === 0) return;

    this.logger.info(`[初期化] 石ツールを用意します: ${missing.join(', ')}`);

    // 丸石を確保（最低 3+3+1 = 7個）
    await this.ensureCobblestone(7);
    // 棒を追加で確保
    await this.ensureSticks(6);

    for (const tool of stoneTools) {
      if (!this.hasItem(tool)) {
        await this.craftWithTable(tool, 1);
      }
    }
  }

  async ensureLogs(count) {
    // ログ残し: 手持ちログ数
    const logCount = this.bot.inventory.items().filter(i => i.name.endsWith('_log')).reduce((a, b) => a + b.count, 0);
    const need = Math.max(0, count - logCount);
    this.logger.info(`[収集] 手持ちログ数=${logCount}, 目標=${count}, 追加必要=${need}`);
    if (need <= 0) return;
    this.logger.info(`[収集] 木を${need}個収集します`);
    const logTypes = ['oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log', 'dark_oak_log'];
    const pos = this.bot.findBlocks({ matching: b => b && logTypes.includes(b.name), maxDistance: 32, count: need });
    this.logger.info(`[収集] 木の探索: 種類=${logTypes.join(',')}, ヒット数=${pos.length}`);
    if (!pos.length) throw new Error('木が見つかりません');
    for (let i = 0; i < need; i++) {
      const p = new Vec3(pos[i].x, pos[i].y, pos[i].z);
      this.logger.info(`[収集] 木へ移動: (${p.x}, ${p.y}, ${p.z}) [${i + 1}/${need}]`);
      await this.safeGoto(p, 2, 8000);
      await this.collectBlockAt(p, 12000);
    }
  }

  async ensurePlanks(count) {
    const have = this.countItem('oak_planks') + this.countItem('spruce_planks') + this.countItem('birch_planks');
    const need = Math.max(0, count - have);
    if (need <= 0) return;
    // 1ログ→4プランクなのでログ1つで十分
    const log = this.bot.inventory.items().find(i => i.name.endsWith('_log'));
    if (!log) {
      this.logger.error('[クラフト] プランク作成用の丸太がありません');
      throw new Error('ログが不足しています');
    }
    await this.craftWithTable(log.name.replace('_log', '_planks'), Math.ceil(need / 4));
  }

  async ensureSticks(count) {
    const have = this.countItem('stick');
    const need = Math.max(0, count - have);
    if (need <= 0) return;
    // プランクを作成済み前提
    const planks = this.bot.inventory.items().find(i => i.name.endsWith('_planks'));
    if (!planks) {
      this.logger.error('[クラフト] 棒作成用の木の板がありません');
      throw new Error('木の板が不足しています');
    }
    await this.craftWithTable('stick', Math.ceil(need / 4));
  }

  async ensureCobblestone(count) {
    const have = this.countItem('cobblestone');
    const need = Math.max(0, count - have);
    if (need <= 0) return;
    this.logger.info(`[収集] 丸石を${need}個収集します`);
    const stoneTypes = ['stone', 'cobblestone'];
    const pos = this.bot.findBlocks({ matching: b => b && stoneTypes.includes(b.name), maxDistance: 32, count: need });
    if (!pos.length) throw new Error('石が見つかりません');
    for (let i = 0; i < Math.min(need, pos.length); i++) {
      const p = new Vec3(pos[i].x, pos[i].y, pos[i].z);
      await this.safeGoto(p, 2, 8000);
      await this.collectBlockAt(p, 12000);
    }
  }

  async craftWithTable(itemName, times) {
    // テーブル不要のアイテム（2x2クラフト可）
    const tableOptionalItems = ['stick', 'crafting_table'];
    const isPlanks = itemName.endsWith('_planks');
    const allowWithoutTable = tableOptionalItems.includes(itemName) || isPlanks;

    // 作業台ブロックを明示取得（必要な場合のみ）
    let table = null;
    if (!allowWithoutTable) {
      table = await this.getOrPlaceCraftingTable();
      if (!table) {
        this.logger.warn(`作業台が見つからないため ${itemName} のクラフトをスキップします`);
        return;
      }
    }

    const registry = this.bot.registry || this.bot.mcData || this.mcData;
    const item = registry?.itemsByName?.[itemName];
    if (!item) {
      this.logger.warn(`${itemName} のアイテムデータが見つかりません。スキップします。`);
      return;
    }

    const recipe = this.bot.recipesFor(item.id, null, times, table)[0];
    if (!recipe) {
      this.logger.warn(`${itemName} のレシピが見つかりません。スキップします。`);
      return;
    }

    try {
      // 作業台ブロックのpositionを確認
      if (table && !table.position) {
        this.logger.error(`[クラフト] 作業台ブロックにpositionがありません: ${itemName}`);
        return;
      }
      
      this.logger.info(`[クラフト] ${itemName} をクラフト中... (作業台: ${table ? '使用' : '不要'})`);
      await this.withTimeout(
        () => this.bot.craft(recipe, table, times),
        12000,
        'クラフトタイムアウト'
      );
      this.logger.success(`[クラフト] ${itemName} のクラフト完了`);
    } catch (e) {
      this.logger.error(`クラフト失敗 (${itemName}): ${e.message || e}`);
      if (e.stack) this.logger.error(`[クラフト] スタック: ${e.stack}`);
    }
  }

  async getOrPlaceCraftingTable() {
    const botPos = this.bot.entity.position;
    this.logger.info(`[作業台] Bot位置: (${botPos.x.toFixed(1)}, ${botPos.y.toFixed(1)}, ${botPos.z.toFixed(1)})`);
    
    // 設置済みの作業台を探す（探索範囲を広げる: 16ブロック）
    this.logger.info('[作業台] 設置済みの作業台を探索中（範囲: 16ブロック）...');
    const tablePos = this.bot.findBlocks({
      matching: b => b && b.name === 'crafting_table',
      maxDistance: 16,
      count: 1
    })[0];
    
    if (tablePos) {
      const pos = new Vec3(tablePos.x, tablePos.y, tablePos.z);
      const block = this.bot.blockAt(pos);
      if (!block) {
        this.logger.error(`[作業台] ブロック取得失敗: (${tablePos.x}, ${tablePos.y}, ${tablePos.z})`);
        return null;
      }
      // positionプロパティを明示的に設定
      if (!block.position) {
        block.position = pos;
      }
      const dist = botPos.distanceTo(pos);
      this.logger.success(`[作業台] 設置済みの作業台を発見: (${tablePos.x}, ${tablePos.y}, ${tablePos.z}), 距離=${dist.toFixed(1)}`);
      return block;
    }
    
    this.logger.warn('[作業台] 設置済みの作業台が見つかりませんでした');

    // インベントリにあるなら周囲に設置
    const tableItem = this.bot.inventory.items().find(i => i.name === 'crafting_table');
    if (!tableItem) {
      this.logger.warn('[作業台] インベントリにも作業台がありません');
      return null;
    }
    
    this.logger.info('[作業台] インベントリの作業台を周囲に設置します');
    const base = this.bot.entity.position.floored();
    const candidates = [
      base.offset(1, 0, 0),
      base.offset(-1, 0, 0),
      base.offset(0, 0, 1),
      base.offset(0, 0, -1)
    ];
    await this.bot.equip(tableItem, 'hand').catch(() => {});
    for (const c of candidates) {
      const below = this.bot.blockAt(c);
      if (below && below.name !== 'air') {
        try {
          // 参照ブロック: below、設置方向: 上 (+Y)
          await this.bot.placeBlock(below, new Vec3(0, 1, 0));
          this.logger.success(`[作業台] 作業台を設置しました: (${c.x}, ${c.y + 1}, ${c.z})`);
          break;
        } catch (e) {
          this.logger.warn(`[作業台] 設置失敗: (${c.x}, ${c.y + 1}, ${c.z}), エラー=${e.message}`);
          continue;
        }
      }
    }

    // 設置後に再度探索
    this.logger.info('[作業台] 設置後の作業台を探索中...');
    const placed = this.bot.findBlocks({
      matching: b => b && b.name === 'crafting_table',
      maxDistance: 16,
      count: 1
    })[0];
    
    if (placed) {
      const pos = new Vec3(placed.x, placed.y, placed.z);
      const block = this.bot.blockAt(pos);
      if (!block) {
        this.logger.error(`[作業台] 設置後のブロック取得失敗: (${placed.x}, ${placed.y}, ${placed.z})`);
        return null;
      }
      // positionプロパティを明示的に設定
      if (!block.position) {
        block.position = pos;
      }
      this.logger.success(`[作業台] 設置した作業台を確認: (${placed.x}, ${placed.y}, ${placed.z})`);
      return block;
    }
    
    this.logger.error('[作業台] 作業台を設置しましたが、検出できませんでした');
    return null;
  }

  async connectBot() {
    if (this.reconnectInProgress) return;
    this.reconnectInProgress = true;
    try {
      if (!this.botConfig) throw new Error('接続設定が初期化されていません');
      this.logger.info(`サーバーに接続中: ${this.botConfig.host}:${this.botConfig.port}`);
      this.bot = mineflayer.createBot(this.botConfig);
      this.bot.loadPlugin(pathfinder);
      this.bot.loadPlugin(collectBlock);
      this.setupSafety();
      this.setupEvents();
    } catch (e) {
      this.logger.error(`接続失敗: ${e.message || e}`);
    } finally {
      this.reconnectInProgress = false;
    }
  }

  setupManualReconnectInput() {
    try {
      const readline = require('readline');
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.on('line', async (line) => {
        const cmd = line.trim().toLowerCase();
        if (cmd === 'r' || cmd === 'reconnect') {
          this.logger.info('[接続] 手動再接続を開始します');
          await this.connectBot();
        }
      });
    } catch (e) {
      // readlineが使えない環境では無視
    }
  }

  startHttpServer() {
    if (this.httpServer) return;
    const http = require('http');
    const port = parseInt(process.env.HTTP_PORT || '3000', 10);

    this.httpServer = http.createServer(async (req, res) => {
      // CORS簡易許可
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const url = req.url || '';
      if (url === '/status' && req.method === 'GET') {
        const status = this.bot ? 'connected' : 'disconnected';
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          status,
          bot: this.bot ? this.bot.username : 'not connected'
        }));
        return;
      }

      if (url === '/command' && req.method === 'POST') {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', async () => {
          try {
            const data = JSON.parse(body || '{}');
            const cmd = (data.command || '').trim().toLowerCase();
            if (cmd === 'r' || cmd === 'reconnect') {
              this.logger.info('[HTTP] 再接続リクエストを受信しました');
              await this.connectBot();
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ ok: true, message: 'reconnecting' }));
            } else {
              // ユーザー指示を優先キューに追加
              this.logger.info(`[HTTP] ユーザー指示を受信: ${data.command}`);
              await this.enqueueUserCommand(data.command || '', data.username || null);
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ ok: true, message: 'command accepted' }));
            }
          } catch (e) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, message: 'invalid json' }));
          }
        });
        return;
      }

      res.writeHead(404);
      res.end();
    });

    this.httpServer.listen(port, () => {
      this.logger.info(`[HTTP] コマンドサーバーを起動しました: http://localhost:${port}`);
    });
  }

  async enqueueUserCommand(commandText, username = null) {
    // 現在のタスクを退避し、ユーザー指示を最優先で処理
    const prevTask = this.currentTask;
    const prevIdle = this.isIdle;
    this.resumeTask = prevTask;
    this.isIdle = false;
    this.currentTask = 'user_command';

    this.logger.info('[指示] ユーザー指示を最優先で処理します');
    this.logger.info(`[指示] 受信内容: "${commandText}"`);

    // ユーザーの位置を取得し、近くにいない場合は移動
    const userPos = await this.findUserPosition(username);
    if (userPos) {
      const botPos = this.bot.entity.position;
      const distance = botPos.distanceTo(userPos);
      this.logger.info(`[指示] ユーザー位置: (${userPos.x.toFixed(1)}, ${userPos.y.toFixed(1)}, ${userPos.z.toFixed(1)}), 距離: ${distance.toFixed(1)}ブロック`);
      
      if (distance > 10) {
        this.logger.info(`[指示] ユーザーから${distance.toFixed(1)}ブロック離れています。近くに移動します。`);
        try {
          await this.safeGoto(userPos, 3, 15000);
          this.logger.success(`[指示] ユーザーの近くに移動しました`);
        } catch (e) {
          this.logger.warn(`[指示] 移動に失敗しました: ${e.message}`);
        }
      } else {
        this.logger.info(`[指示] ユーザーの近くにいます（距離: ${distance.toFixed(1)}ブロック）`);
      }
    } else {
      this.logger.warn(`[指示] ユーザーの位置を取得できませんでした`);
    }

    // 簡易プラン生成（キーワードベース）
    const plan = this.buildUserPlan(commandText);
    this.logger.info(`[指示] 行動プラン: ${plan.summary}`);
    plan.steps.forEach((s, idx) => this.logger.info(`[指示] ステップ${idx + 1}: ${s}`));

    // ここでは実行を伴わずログのみ（行動原理優先を示すため）
    // 将来、実行タスクをここで差し込む場合はこの位置で行う

    // 完了後に元のタスクへ復帰
    this.logger.info('[指示] ユーザー指示の処理を完了しました。元のタスクに復帰します。');
    this.currentTask = this.resumeTask;
    this.isIdle = prevIdle;
    this.resumeTask = null;
  }

  async findUserPosition(username = null) {
    // 指定されたユーザー名があればそのユーザーを探す
    if (username) {
      const player = this.bot.players[username];
      if (player && player.entity && player.entity.position) {
        return player.entity.position;
      }
      
      // bot.entitiesからも検索
      for (const entity of Object.values(this.bot.entities)) {
        if (entity && entity.username && entity.username.toLowerCase() === username.toLowerCase()) {
          if (entity.position) return entity.position;
        }
      }
    }

    // ユーザー名が指定されていない、または見つからない場合は最も近いプレイヤーを探す
    const botPos = this.bot.entity.position;
    let closestPlayer = null;
    let closestDist = Infinity;

    for (const player of Object.values(this.bot.players)) {
      if (player && player.entity && player.entity.position) {
        const dist = botPos.distanceTo(player.entity.position);
        if (dist < closestDist && player.username !== this.bot.username) {
          closestDist = dist;
          closestPlayer = player.entity.position;
        }
      }
    }

    // bot.entitiesからも検索
    for (const entity of Object.values(this.bot.entities)) {
      if (entity && entity.username && entity.username !== this.bot.username) {
        if (entity.position) {
          const dist = botPos.distanceTo(entity.position);
          if (dist < closestDist) {
            closestDist = dist;
            closestPlayer = entity.position;
          }
        }
      }
    }

    return closestPlayer;
  }

  buildUserPlan(commandText) {
    const text = (commandText || '').toLowerCase();
    const steps = [];
    let summary = '一般指示: 状況確認';

    const needs = [];
    if (text.includes('木')) needs.push('木材収集');
    if (text.includes('石') || text.includes('丸石')) needs.push('石収集');
    if (text.includes('作業台')) needs.push('作業台使用');
    if (text.includes('ベッド') || text.includes('寝')) needs.push('ベッド確認');

    if (needs.length === 0) {
      summary = '一般指示: 内容を解析できないため待機';
      steps.push('周囲安全確認');
      steps.push('指示の再確認をログに残す');
    } else {
      summary = `優先指示: ${needs.join(' / ')}`;
      if (needs.includes('木材収集')) {
        steps.push('手持ちログ数を確認');
        steps.push('近くの木を探索（16〜32）');
        steps.push('移動→破壊→回収（タイムアウト付き）');
      }
      if (needs.includes('石収集')) {
        steps.push('手持ち丸石数を確認');
        steps.push('近くの石を探索（16〜32）');
        steps.push('移動→破壊→回収（タイムアウト付き）');
      }
      if (needs.includes('作業台使用')) {
        steps.push('作業台を探索（16ブロック）');
        steps.push('見つからない場合はインベントリから設置');
        steps.push('クラフト手順へ進む');
      }
      if (needs.includes('ベッド確認')) {
        steps.push('近くのベッドを探索（16ブロック）');
        steps.push('夜間なら就寝を試行');
      }
    }

    return { summary, steps };
  }
}

// メイン実行
if (require.main === module) {
  const bot = new MinecraftBuildingBot();
  bot.initialize().catch(error => {
    console.error('致命的なエラー:', error);
    process.exit(1);
  });
}

module.exports = MinecraftBuildingBot;

