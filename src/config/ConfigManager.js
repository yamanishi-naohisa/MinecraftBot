const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
require('dotenv').config();

class ConfigManager {
  constructor() {
    this.config = null;
    this.configPath = path.join(__dirname, '../../config.yaml');
  }

  /**
   * 設定ファイルを読み込む
   */
  load() {
    try {
      if (!fs.existsSync(this.configPath)) {
        throw new Error(`設定ファイルが見つかりません: ${this.configPath}`);
      }

      const fileContents = fs.readFileSync(this.configPath, 'utf8');
      this.config = yaml.load(fileContents);

      // 環境変数の展開
      this.expandEnvironmentVariables(this.config);

      // デフォルト値の設定
      this.setDefaults();

      return this.config;
    } catch (error) {
      console.error('設定ファイルの読み込みエラー:', error.message);
      throw error;
    }
  }

  /**
   * 環境変数を展開する
   */
  expandEnvironmentVariables(obj) {
    for (const key in obj) {
      if (typeof obj[key] === 'string' && obj[key].startsWith('${') && obj[key].endsWith('}')) {
        const envVar = obj[key].slice(2, -1);
        obj[key] = process.env[envVar] || obj[key];
      } else if (typeof obj[key] === 'object' && obj[key] !== null) {
        this.expandEnvironmentVariables(obj[key]);
      }
    }
  }

  /**
   * デフォルト値を設定
   */
  setDefaults() {
    // サーバー設定のデフォルト
    this.config.server = this.config.server || {};
    this.config.server.port = this.config.server.port || 25565;
    this.config.server.version = this.config.server.version || '1.21.4';

    // ボット設定のデフォルト
    this.config.bot = this.config.bot || {};
    this.config.bot.viewDistance = this.config.bot.viewDistance || 8;

    // AI設定のデフォルト
    this.config.ai = this.config.ai || {};
    this.config.ai.provider = this.config.ai.provider || 'openai';
    this.config.ai.model = this.config.ai.model || 'gpt-4';
    this.config.ai.temperature = this.config.ai.temperature || 0.7;
    this.config.ai.maxTokens = this.config.ai.maxTokens || 2000;

    // 建築設定のデフォルト
    this.config.building = this.config.building || {};
    this.config.building.maxSize = this.config.building.maxSize || 100;
    this.config.building.allowedAreas = this.config.building.allowedAreas || [];
    this.config.building.defaultMaterials = this.config.building.defaultMaterials || [
      'oak_planks',
      'stone',
      'glass'
    ];

    // チャット設定のデフォルト
    this.config.chat = this.config.chat || {};
    this.config.chat.mentionKeywords = this.config.chat.mentionKeywords || ['@bot', 'bot'];
    this.config.chat.responseEnabled = this.config.chat.responseEnabled !== false;
  }

  /**
   * 設定を取得
   */
  get() {
    if (!this.config) {
      this.load();
    }
    return this.config;
  }

  /**
   * 特定の設定セクションを取得
   */
  getSection(section) {
    const config = this.get();
    return config[section] || {};
  }
}

module.exports = ConfigManager;

