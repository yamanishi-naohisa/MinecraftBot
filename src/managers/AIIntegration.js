/**
 * AI統合モジュール
 * Gemini APIとの通信を管理
 */

const { GoogleGenerativeAI } = require('@google/generative-ai');

class AIIntegration {
  constructor(configManager, logger = null) {
    this.configManager = configManager;
    this.config = configManager.getSection('ai');
    this.logger = logger;
    this.genAI = null;
    this.model = null;
    this.initialize();
  }

  /**
   * AI APIを初期化
   */
  initialize() {
    try {
      // まず環境変数から直接取得を試みる
      let apiKey = process.env.GEMINI_API_KEY;
      
      // 環境変数から取得できない場合、configから取得
      if (!apiKey) {
        apiKey = this.config.apiKey;
        console.log(`[AI] 環境変数から取得できませんでした。configから取得を試みます。`);
      } else {
        console.log(`[AI] 環境変数からAPIキーを取得しました（長さ: ${apiKey.length}文字）`);
      }
      
      // configの値が環境変数展開形式の場合
      if (apiKey && apiKey.startsWith('${') && apiKey.endsWith('}')) {
        const envVar = apiKey.slice(2, -1);
        apiKey = process.env[envVar];
        console.log(`[AI] 環境変数展開形式から取得: ${envVar} = ${apiKey ? '設定済み（長さ: ' + apiKey.length + '文字）' : '未設定'}`);
      }
      
      if (!apiKey) {
        console.error(`[AI] 環境変数の状態: GEMINI_API_KEY = ${process.env.GEMINI_API_KEY ? '設定済み' : '未設定'}`);
        throw new Error('AI APIキーが取得できませんでした。.envファイルにGEMINI_API_KEYが設定されているか確認してください。');
      }

      this.genAI = new GoogleGenerativeAI(apiKey);
      const modelName = this.config.model || 'gemini-2.5-flash';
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
      const log = (msg, ...args) => {
        if (this.logger) {
          this.logger.ai(msg, ...args);
        } else {
          console.log(`[AI] ${msg}`, ...args);
        }
      };
      const logError = (msg, ...args) => {
        if (this.logger) {
          this.logger.error(`[AI] ${msg}`, ...args);
        } else {
          console.error(`[AI] ${msg}`, ...args);
        }
      };

      log(`建築計画を生成中: "${instruction}"`);

      const prompt = this.buildPrompt(instruction, context);
      log(`プロンプトを構築しました（長さ: ${prompt.length}文字）`);

      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      
      // テキストを取得（複数の方法を試す）
      let text = '';
      try {
        text = response.text();
      } catch (error) {
        logError(`response.text()エラー:`, error);
        // 代替方法を試す
        if (response.candidates && response.candidates[0] && response.candidates[0].content) {
          const parts = response.candidates[0].content.parts;
          if (parts && parts[0] && parts[0].text) {
            text = parts[0].text;
          }
        }
      }

      log(`AIからの応答を受信しました（長さ: ${text.length}文字）`);
      if (text.length === 0) {
        logError(`応答が空です。応答オブジェクト全体:`, JSON.stringify(response, null, 2));
        throw new Error('AIからの応答が空です');
      }
      
      log(`応答内容（最初の500文字）:`, text.substring(0, 500));

      // JSON形式の応答を解析
      const plan = this.parseResponse(text);
      log(`建築計画を解析しました`);

      return plan;
    } catch (error) {
      const logError = (msg, ...args) => {
        if (this.logger) {
          this.logger.error(`[AI] ${msg}`, ...args);
        } else {
          console.error(`[AI] ${msg}`, ...args);
        }
      };
      logError('建築計画生成エラー:', error.message);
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

上記の指示に基づいて、建築計画をJSON形式で出力してください。

重要: 
- JSONは完全で有効な形式である必要があります
- blocks配列は完全に含めてください（途中で切れないように）
- JSON以外のテキスト（説明文など）は含めないでください
- コードブロック記号（```）は使用しないでください
- 出力はJSONオブジェクトのみで、開始の{から終了の}まで完全に含めてください

出力形式（例）:
{
  "buildingType": "house",
  "dimensions": { "width": 5, "height": 4, "depth": 5 },
  "materials": ["oak_planks"],
  "style": "simple",
  "blocks": [
    { "x": 0, "y": 0, "z": 0, "block": "oak_planks" },
    ...
  ],
  "estimatedTime": 60,
  "materialRequirements": [
    { "blockType": "oak_planks", "quantity": 50 }
  ]
}`;

    return systemPrompt;
  }

  /**
   * AIの応答を解析
   * @param {string} text - AIからの応答テキスト
   * @returns {Object} 解析された建築計画
   */
  parseResponse(text) {
    const logError = (msg, ...args) => {
      if (this.logger) {
        this.logger.error(`[AI] ${msg}`, ...args);
      } else {
        console.error(`[AI] ${msg}`, ...args);
      }
    };
    const logDebug = (msg, ...args) => {
      if (this.logger) {
        this.logger.debugLog(`[AI] ${msg}`, ...args);
      } else {
        console.log(`[AI] ${msg}`, ...args);
      }
    };

    try {
      // JSON部分を抽出（コードブロックやマークダウンを除去）
      let jsonText = text.trim();
      
      logDebug(`元のテキスト長: ${jsonText.length}文字`);
      
      // コードブロックを除去（複数のパターンを試す）
      jsonText = jsonText.replace(/```json\n?/gi, '');
      jsonText = jsonText.replace(/```\n?/g, '');
      jsonText = jsonText.replace(/^json\s*/i, '');
      
      // JSON部分のみを抽出（最初の{から最後の}まで）
      const jsonStart = jsonText.indexOf('{');
      let jsonEnd = jsonText.lastIndexOf('}');
      
      if (jsonStart === -1) {
        throw new Error('JSON形式が見つかりません（開始の{が見つかりません）');
      }
      
      if (jsonEnd === -1 || jsonEnd <= jsonStart) {
        // 不完全なJSONの可能性 - 最後の}を探す
        logDebug('最後の}が見つかりません。不完全なJSONの可能性があります。');
        
        // 不完全なJSONを修復を試みる
        // 開き括弧と閉じ括弧の数を数える
        let openBraces = 0;
        let openBrackets = 0;
        let lastValidPos = jsonStart;
        
        for (let i = jsonStart; i < jsonText.length; i++) {
          if (jsonText[i] === '{') openBraces++;
          if (jsonText[i] === '}') openBraces--;
          if (jsonText[i] === '[') openBrackets++;
          if (jsonText[i] === ']') openBrackets--;
          
          if (openBraces === 0 && openBrackets === 0 && i > jsonStart) {
            lastValidPos = i;
            break;
          }
        }
        
        if (lastValidPos > jsonStart) {
          jsonEnd = lastValidPos;
          logDebug(`不完全なJSONを修復しました。位置: ${jsonStart} から ${jsonEnd}`);
        } else {
          // 最後の}を手動で追加してみる
          logDebug('不完全なJSONを修復中...');
          // blocks配列が途中で切れている場合、閉じる
          if (jsonText.includes('"blocks"') && jsonText.includes('[')) {
            // 最後の有効な位置を探す
            const blocksStart = jsonText.lastIndexOf('[');
            if (blocksStart > -1) {
              // 最後の有効なブロックエントリを探す
              const lastBlockEnd = jsonText.lastIndexOf('}');
              if (lastBlockEnd > blocksStart) {
                // blocks配列とJSONオブジェクトを閉じる
                jsonText = jsonText.substring(jsonStart, lastBlockEnd + 1);
                jsonText += '\n  ]\n}';
                jsonEnd = jsonText.length - 1;
                logDebug('blocks配列を修復しました');
              }
            }
          }
          
          if (jsonEnd === -1) {
            throw new Error('JSON形式が見つかりません（終了の}が見つかりません）');
          }
        }
      }
      
      jsonText = jsonText.substring(jsonStart, jsonEnd + 1);
      logDebug(`抽出されたJSON長: ${jsonText.length}文字`);
      logDebug(`JSONの最初の200文字: ${jsonText.substring(0, 200)}`);
      logDebug(`JSONの最後の200文字: ${jsonText.substring(Math.max(0, jsonText.length - 200))}`);
      
      // JSONをパース
      let plan;
      try {
        plan = JSON.parse(jsonText);
      } catch (parseError) {
        logError('JSONパースエラー:', parseError.message);
        logError('パースしようとしたJSON:', jsonText);
        throw parseError;
      }
      
      // 必須フィールドの検証
      if (!plan.blocks || !Array.isArray(plan.blocks)) {
        throw new Error('blocks配列が見つかりません');
      }
      
      logDebug(`建築計画を解析しました: ${plan.blocks.length}ブロック`);
      
      return plan;
    } catch (error) {
      logError('応答解析エラー:', error.message);
      logError('元の応答（最初の1000文字）:', text.substring(0, 1000));
      if (text.length > 1000) {
        logError('元の応答（最後の500文字）:', text.substring(text.length - 500));
      }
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

