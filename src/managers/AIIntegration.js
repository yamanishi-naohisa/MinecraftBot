/**
 * AI統合モジュール
 * Gemini APIとの通信を管理
 */

const { GoogleGenerativeAI } = require('@google/generative-ai');

class AIIntegration {
  constructor(configManager) {
    this.configManager = configManager;
    this.config = configManager.getSection('ai');
    this.genAI = null;
    this.model = null;
    this.initialize();
  }

  /**
   * AI APIを初期化
   */
  initialize() {
    try {
      const apiKey = this.config.apiKey;
      console.log(`[AI] APIキーの確認: ${apiKey ? '設定済み（長さ: ' + apiKey.length + '文字）' : '未設定'}`);
      
      if (!apiKey) {
        throw new Error('AI APIキーが設定されていません。.envファイルを確認してください。');
      }

      // APIキーが環境変数の展開形式のままの場合、直接環境変数から取得を試みる
      let finalApiKey = apiKey;
      if (apiKey.startsWith('${') && apiKey.endsWith('}')) {
        const envVar = apiKey.slice(2, -1);
        finalApiKey = process.env[envVar];
        console.log(`[AI] 環境変数から直接取得: ${envVar} = ${finalApiKey ? '設定済み' : '未設定'}`);
      }

      if (!finalApiKey) {
        throw new Error('AI APIキーが取得できませんでした。.envファイルにGEMINI_API_KEYが設定されているか確認してください。');
      }

      this.genAI = new GoogleGenerativeAI(finalApiKey);
      const modelName = this.config.model || 'gemini-pro';
      this.model = this.genAI.getGenerativeModel({ 
        model: modelName,
        generationConfig: {
          temperature: this.config.temperature || 0.7,
          maxOutputTokens: this.config.maxTokens || 2000,
        }
      });

      console.log(`[AI] Gemini APIを初期化しました (モデル: ${modelName})`);
    } catch (error) {
      console.error('[AI] 初期化エラー:', error.message);
      throw error;
    }
  }

  /**
   * 建築計画を生成
   * @param {string} instruction - ユーザーの指示
   * @param {Object} context - AIコンテキスト
   * @returns {Promise<Object>} 建築計画（JSON形式）
   */
  async generateBuildingPlan(instruction, context) {
    try {
      console.log(`[AI] 建築計画を生成中: "${instruction}"`);

      const prompt = this.buildPrompt(instruction, context);
      console.log(`[AI] プロンプトを構築しました（長さ: ${prompt.length}文字）`);

      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();

      console.log(`[AI] AIからの応答を受信しました（長さ: ${text.length}文字）`);

      // JSON形式の応答を解析
      const plan = this.parseResponse(text);
      console.log(`[AI] 建築計画を解析しました`);

      return plan;
    } catch (error) {
      console.error('[AI] 建築計画生成エラー:', error.message);
      throw error;
    }
  }

  /**
   * 指示を理解
   * @param {string} message - ユーザーのメッセージ
   * @returns {Promise<Object>} 理解した内容
   */
  async understandInstruction(message) {
    try {
      const prompt = `以下のマインクラフトの建築指示を分析してください。

指示: "${message}"

以下のJSON形式で返答してください：
{
  "intent": "build|collect|move|other",
  "buildingType": "house|tower|bridge|wall|other",
  "size": {"width": number, "height": number, "depth": number},
  "materials": ["block_type"],
  "location": {"relative": true/false, "x": number, "y": number, "z": number},
  "style": "modern|medieval|japanese|other"
}`;

      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      const text = response.text();

      return this.parseResponse(text);
    } catch (error) {
      console.error('[AI] 指示理解エラー:', error.message);
      throw error;
    }
  }

  /**
   * プロンプトを構築
   * @param {string} instruction - ユーザーの指示
   * @param {Object} context - AIコンテキスト
   * @returns {string} プロンプト
   */
  buildPrompt(instruction, context) {
    const systemPrompt = `あなたはマインクラフトの建築アシスタントです。
ユーザーからの指示を理解し、建築計画をJSON形式で出力してください。

出力形式（必須）:
{
  "buildingType": "house|tower|bridge|wall|other",
  "dimensions": {
    "width": number,
    "height": number,
    "depth": number
  },
  "materials": ["block_type", ...],
  "style": "modern|medieval|japanese|simple|other",
  "blocks": [
    {
      "x": number,
      "y": number,
      "z": number,
      "block": "block_type"
    }
  ],
  "estimatedTime": number,
  "materialRequirements": [
    {
      "blockType": "block_type",
      "quantity": number
    }
  ]
}

重要なルール:
1. 座標は相対座標で指定してください（ボットの現在位置を基準点(0,0,0)とします）
2. ブロックタイプはMinecraftの標準的な名前を使用してください（例: "oak_planks", "stone", "glass"）
3. blocks配列には、配置するすべてのブロックを含めてください
4. 建築は現実的で実装可能なサイズにしてください（最大100ブロック程度）
5. 建築の構造は安定している必要があります（浮遊ブロックは避ける）

現在のコンテキスト:
- ボットの位置: X=${context.botPosition.x.toFixed(2)}, Y=${context.botPosition.y.toFixed(2)}, Z=${context.botPosition.z.toFixed(2)}
- 利用可能な材料: ${context.availableMaterials.join(', ') || '制限なし'}
- 最大建築サイズ: ${context.maxSize || 100}ブロック

ユーザーの指示: "${instruction}"

上記の指示に基づいて、建築計画をJSON形式で出力してください。JSON以外のテキストは含めないでください。`;

    return systemPrompt;
  }

  /**
   * AIの応答を解析
   * @param {string} text - AIからの応答テキスト
   * @returns {Object} 解析された建築計画
   */
  parseResponse(text) {
    try {
      // JSON部分を抽出（コードブロックやマークダウンを除去）
      let jsonText = text.trim();
      
      // コードブロックを除去
      jsonText = jsonText.replace(/```json\n?/g, '');
      jsonText = jsonText.replace(/```\n?/g, '');
      
      // JSON部分のみを抽出（最初の{から最後の}まで）
      const jsonStart = jsonText.indexOf('{');
      const jsonEnd = jsonText.lastIndexOf('}');
      
      if (jsonStart === -1 || jsonEnd === -1) {
        throw new Error('JSON形式が見つかりません');
      }
      
      jsonText = jsonText.substring(jsonStart, jsonEnd + 1);
      
      // JSONをパース
      const plan = JSON.parse(jsonText);
      
      // 必須フィールドの検証
      if (!plan.blocks || !Array.isArray(plan.blocks)) {
        throw new Error('blocks配列が見つかりません');
      }
      
      return plan;
    } catch (error) {
      console.error('[AI] 応答解析エラー:', error.message);
      console.error('[AI] 元の応答:', text);
      throw new Error(`AI応答の解析に失敗しました: ${error.message}`);
    }
  }

  /**
   * 現在のコンテキストを取得
   * @param {Object} bot - Mineflayerボットインスタンス
   * @returns {Object} AIコンテキスト
   */
  getContext(bot) {
    const position = bot.entity ? bot.entity.position : { x: 0, y: 64, z: 0 };
    const rotation = bot.entity ? { yaw: bot.entity.yaw, pitch: bot.entity.pitch } : { yaw: 0, pitch: 0 };
    
    // インベントリ情報
    const inventory = bot.inventory ? bot.inventory.items().map(item => ({
      name: item.name,
      count: item.count
    })) : [];

    // 利用可能な材料（インベントリから）
    const availableMaterials = inventory
      .filter(item => this.isBuildingMaterial(item.name))
      .map(item => item.name);

    // 建築設定
    const buildingConfig = this.configManager.getSection('building');
    const maxSize = buildingConfig.maxSize || 100;
    const defaultMaterials = buildingConfig.defaultMaterials || ['oak_planks', 'stone', 'glass'];

    return {
      botPosition: {
        x: Math.floor(position.x),
        y: Math.floor(position.y),
        z: Math.floor(position.z)
      },
      botRotation: rotation,
      inventory: inventory,
      availableMaterials: availableMaterials.length > 0 ? availableMaterials : defaultMaterials,
      maxSize: maxSize,
      worldInfo: {
        dimension: 'overworld',
        time: bot.time.timeOfDay || 0
      }
    };
  }

  /**
   * 建築材料かどうかを判定
   * @param {string} itemName - アイテム名
   * @returns {boolean}
   */
  isBuildingMaterial(itemName) {
    const buildingMaterials = [
      'planks', 'log', 'wood', 'stone', 'cobblestone', 'brick', 'glass',
      'sand', 'gravel', 'dirt', 'grass', 'wool', 'concrete', 'terracotta',
      'slab', 'stairs', 'fence', 'wall', 'door', 'trapdoor', 'window'
    ];
    
    return buildingMaterials.some(material => itemName.includes(material));
  }
}

module.exports = AIIntegration;

