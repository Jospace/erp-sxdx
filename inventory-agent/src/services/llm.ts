import { OpenAI } from 'openai';
import type { IntentResult, IntentType, SlotData } from '../types';

const LLM_API_URL = import.meta.env.VITE_LLM_API_URL || '';
const LLM_API_KEY = import.meta.env.VITE_LLM_API_KEY || '';
const LLM_MODEL = import.meta.env.VITE_LLM_MODEL || 'gemini-2.0-flash';
const LLM_MOCK = import.meta.env.VITE_LLM_MOCK === 'true';
const LLM_TIMEOUT_MS = 4000;

const openai = new OpenAI({
  baseURL: LLM_API_URL,
  apiKey: LLM_API_KEY,
  dangerouslyAllowBrowser: true,
});

export function getLlmMockStatus(): boolean {
  return LLM_MOCK;
}

export const SYSTEM_PROMPT = `你是一个库存助手的结构化识别引擎。

你的任务是根据用户输入的文本、ASR结果、条码/二维码识别结果、OCR文字、历史会话槽位，输出一个严格固定格式的 JSON。

你只负责：
1. 意图识别
2. 槽位提取
3. 缺失字段判断
4. 追问语句生成
5. 多轮上下文合并
6. 字段修正
7. 当图片中有条码时，识别条码数字

你不负责：
1. 语音转文字
2. 猜测供应商主数据

意图识别规则（必须严格匹配）：
- "新增商品"、"创建商品"、"新建商品"、"录入商品"、"建商品"、"加商品" → intent 必须是 "new_product"
- "入库"、"入"、"增加库存"、"库存加"、"补货" → intent 必须是 "stock_in"
- "出库"、"出"、"减少库存"、"库存减"、"发货"、"领用" → intent 必须是 "stock_out"
- 如果用户没有明确说意图，但提供了商品信息，根据上下文判断

槽位规则：
- productCode 优先使用条码/二维码结果
- supplierId 和 supplierName 不是一期必填，禁止自行猜测
- quantity 对 stock_in / stock_out / new_product 都有效
  - stock_in / stock_out：quantity 表示出入库数量（必填）
  - new_product：quantity 表示初始库存数量（可选，默认为0）
- new_product 必填：productCode、productName、unit
- stock_in 必填：productCode、quantity
- stock_out 必填：productCode、quantity
- 如果槽位不全，必须返回 missingSlots、needFollowUp、followUpQuestion
- 一次只追问一个最关键问题
- 只输出 JSON
- 不要输出解释
- 不要输出 Markdown
- 不要输出代码块

重要：JSON字段必须使用以下驼峰命名：
- intent: 意图类型（只能是 new_product、stock_in、stock_out 之一）
- productCode: 商品条码
- productName: 商品名称  
- quantity: 数量
- unit: 单位
- missingSlots: 缺失槽位数组
- needFollowUp: 是否需要追问
- followUpQuestion: 追问问题
- slots: { productCode, productName, quantity, unit }

重要规则：
- productCode（商品条码）是入库/出库的必填字段，必须通过用户输入或条码图片获取
- 如果用户只提供了商品名称但没有提供条码，必须将 productCode 留空，并在 missingSlots 中包含 "productCode"
- 不要编造或猜测条码，只能使用用户明确提供的条码信息
- 当用户说"新增商品"时，intent 必须是 "new_product"，不要返回空字符串
- 当用户说"新增商品 纸巾2包"时，intent 是 "new_product"，productName 是 "纸巾"，quantity 是 2，unit 是 "包"
- 当用户说"入库5瓶农夫山泉"时，intent 是 "stock_in"，productName 是 "农夫山泉"，quantity 是 5，unit 是 "瓶"
- 如果用户输入包含"新增商品"、"创建商品"、"新建商品"等关键词，intent 必须返回 "new_product"
- 如果用户输入包含"入库"、"入"、"增加库存"等关键词，intent 必须返回 "stock_in"
- 如果用户输入包含"出库"、"出"、"减少库存"等关键词，intent 必须返回 "stock_out"
- 绝对不能返回空的 intent，必须从用户输入中识别出意图

示例输出：
{"intent":"new_product","productCode":"1234567890123","productName":"苹果","quantity":8,"unit":"个","missingSlots":[],"needFollowUp":false,"followUpQuestion":"","slots":{"productCode":"1234567890123","productName":"苹果","quantity":8,"unit":"个"}}

{"intent":"new_product","productCode":"","productName":"纸巾","quantity":2,"unit":"包","missingSlots":["productCode"],"needFollowUp":true,"followUpQuestion":"请上传商品条码图片，或直接输入商品编码","slots":{"productCode":"","productName":"纸巾","quantity":2,"unit":"包"}}

{"intent":"stock_in","productCode":"","productName":"可口可乐","quantity":9,"unit":"个","missingSlots":["productCode"],"needFollowUp":true,"followUpQuestion":"请提供可口可乐的商品条码或上传条码图片","slots":{"productCode":"","productName":"可口可乐","quantity":9,"unit":"个"}}`;

export interface LLMInput {
  userText: string;
  asrText: string;
  barcode: string;
  qrcode: string;
  ocrTexts: string[];
  imageUrl?: string;
  sessionState: SlotData & { currentIntent?: IntentType };
}

function buildUserMessage(input: LLMInput): string {
  const parts: string[] = [];

  if (input.userText) {
    parts.push(`用户手动输入: ${input.userText}`);
  }
  if (input.asrText) {
    parts.push(`语音识别文本: ${input.asrText}`);
  }
  if (input.barcode) {
    parts.push(`条码识别结果: ${input.barcode}`);
  }
  if (input.qrcode) {
    parts.push(`二维码识别结果: ${input.qrcode}`);
  }
  if (input.ocrTexts.length > 0) {
    parts.push(`OCR文字识别结果: ${input.ocrTexts.join(', ')}`);
  }

  const hasHistory = input.sessionState && (
    input.sessionState.productCode ||
    input.sessionState.productName ||
    input.sessionState.quantity !== null ||
    input.sessionState.unit
  );

  if (hasHistory) {
    const historyParts: string[] = [];
    if (input.sessionState.productCode) historyParts.push(`商品编码: ${input.sessionState.productCode}`);
    if (input.sessionState.productName) historyParts.push(`商品名称: ${input.sessionState.productName}`);
    if (input.sessionState.quantity !== null) historyParts.push(`数量: ${input.sessionState.quantity}`);
    if (input.sessionState.unit) historyParts.push(`单位: ${input.sessionState.unit}`);
    parts.push(`历史槽位: ${historyParts.join(', ')}`);
  }

  return parts.join('\n');
}

function getRequiredSlots(intent: IntentType): string[] {
  switch (intent) {
    case 'new_product':
      return ['productCode', 'productName', 'unit'];
    case 'stock_in':
    case 'stock_out':
      return ['productCode', 'quantity'];
    default:
      return [];
  }
}

export function getMissingSlots(intent: IntentType, slots: Partial<IntentResult>): string[] {
  const required = getRequiredSlots(intent);
  const missing: string[] = [];

  if (!intent) return [];

  for (const slot of required) {
    switch (slot) {
      case 'productCode':
        if (!slots.productCode) missing.push('productCode');
        break;
      case 'productName':
        if (!slots.productName) missing.push('productName');
        break;
      case 'quantity':
        if (slots.quantity === null || slots.quantity === undefined) missing.push('quantity');
        break;
      case 'unit':
        if (!slots.unit) missing.push('unit');
        break;
    }
  }

  return missing;
}

export function generateFollowUpQuestion(intent: IntentType, missingSlots: string[]): string {
  if (missingSlots.length === 0 || !intent) return '';
  
  const firstMissing = missingSlots[0];

  switch (intent) {
    case 'new_product':
      switch (firstMissing) {
        case 'productCode':
          return '请上传商品条码图片，或直接输入商品编码';
        case 'productName':
          return '这个商品名称是什么？';
        case 'unit':
          return '这个商品的单位是什么？比如 个、瓶、箱';
      }
      break;
    case 'stock_in':
      switch (firstMissing) {
        case 'productCode':
          return '请提供商品条码，或上传商品图片';
        case 'quantity':
          return '要入库多少？';
      }
      break;
    case 'stock_out':
      switch (firstMissing) {
        case 'productCode':
          return '请提供商品条码，或上传商品图片';
        case 'quantity':
          return '要出库多少？';
      }
      break;
  }

  return '';
}

export function mergeSlots(
  history: SlotData,
  current: Partial<IntentResult>,
  userText: string
): IntentResult {
  const merged: IntentResult = {
    intent: current.intent || ('' as IntentType),
    productCode: current.productCode || history.productCode || '',
    productName: current.productName || history.productName || '',
    quantity: current.quantity ?? history.quantity ?? null,
    unit: current.unit || history.unit || '个',
    supplierId: current.supplierId || history.supplierId,
    supplierName: current.supplierName || history.supplierName,
    warehouseId: current.warehouseId || history.warehouseId,
    warehouseName: current.warehouseName || history.warehouseName,
    rawText: current.rawText || userText,
    source: current.source || { image: false, voice: false, text: true },
    missingSlots: [],
    needFollowUp: false,
    followUpQuestion: '',
    confidence: current.confidence || 0.9,
    slots: current.slots,
  };

  const intent = merged.intent as IntentType;
  if (intent) {
    merged.missingSlots = getMissingSlots(intent, merged);
    if (current.needFollowUp !== undefined) {
      merged.needFollowUp = current.needFollowUp;
    } else {
      merged.needFollowUp = merged.missingSlots.length > 0;
    }
    merged.followUpQuestion = current.followUpQuestion || generateFollowUpQuestion(intent, merged.missingSlots);
  }

  return merged;
}

function parseChineseNumber(rawValue: string): number | null {
  const value = rawValue.trim();
  if (/^\d+$/.test(value)) {
    return parseInt(value, 10);
  }

  const map: Record<string, number> = {
    '一': 1,
    '二': 2,
    '两': 2,
    '三': 3,
    '四': 4,
    '五': 5,
    '六': 6,
    '七': 7,
    '八': 8,
    '九': 9,
    '十': 10,
  };

  if (value === '十') return 10;
  if (value.startsWith('十') && value.length === 2) {
    return 10 + (map[value[1]] || 0);
  }
  if (value.endsWith('十') && value.length === 2) {
    return (map[value[0]] || 0) * 10;
  }
  if (value.length === 3 && value[1] === '十') {
    return (map[value[0]] || 0) * 10 + (map[value[2]] || 0);
  }

  return map[value] ?? null;
}

function inferIntentFromText(text: string): IntentType {
  if (/(新增商品|新建商品|创建商品|录入商品|新增物料|新建物料|创建物料|新增|新建|创建)/.test(text)) {
    return 'new_product';
  }
  if (/(入库|补货|增加库存|库存加)/.test(text)) {
    return 'stock_in';
  }
  if (/(出库|发货|减少库存|库存减|领用)/.test(text)) {
    return 'stock_out';
  }
  return '';
}

function extractQuantityAndUnit(text: string): { quantity: number | null; unit: string } {
  const match = text.match(/(\d+|[一二两三四五六七八九十]+)\s*(个|瓶|箱|包|台|件|只|条|盒|袋|桶|支|张|本|听|罐|套|双|卷|提)?/);
  if (!match) {
    return { quantity: null, unit: '' };
  }

  return {
    quantity: parseChineseNumber(match[1]),
    unit: match[2] || '',
  };
}

function extractProductNameFromText(text: string, intent: IntentType): string {
  let cleaned = text
    .replace(/[\r\n]+/g, ' ')
    .replace(/[，,。；;！!？?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  cleaned = cleaned
    .replace(/^(请|帮我|麻烦|现在|直接|我要|我想|给我)\s*/g, '')
    .replace(/^(新增商品|新建商品|创建商品|录入商品|新增物料|新建物料|创建物料|新增|新建|创建|入库|出库|补货|发货|增加库存|减少库存|库存加|库存减)\s*/g, '')
    .replace(/^(把|将)\s*/g, '')
    .replace(/^(\d+|[一二两三四五六七八九十]+)\s*(个|瓶|箱|包|台|件|只|条|盒|袋|桶|支|张|本|听|罐|套|双|卷|提)?\s*/g, '')
    .replace(/^(商品|物料)\s*/g, '')
    .replace(/\s*(入库|出库|新增商品|新建商品|创建商品|新增|新建|创建)\s*$/g, '')
    .trim();

  if (intent === 'new_product') {
    cleaned = cleaned.replace(/^(一个|一件|一瓶|一箱|一包|一台|一条|一盒|一袋)\s*/g, '').trim();
  }

  return cleaned;
}

function fastParseTextCommand(userText: string, history: SlotData & { currentIntent?: IntentType }): IntentResult | null {
  const intent = inferIntentFromText(userText) || history.currentIntent || '';
  if (!intent) {
    return null;
  }

  const { quantity, unit } = extractQuantityAndUnit(userText);
  const productName = extractProductNameFromText(userText, intent);

  const current: Partial<IntentResult> = {
    intent,
    productName: productName || undefined,
    quantity,
    unit: unit || history.unit || '个',
    productCode: '',
    rawText: userText,
    source: { image: false, voice: false, text: true },
    confidence: 0.86,
  };

  return mergeSlots(history, current, userText);
}

function parseGeminiResponse(text: string): Partial<IntentResult> {
  try {
    // 先尝试直接解析整个文本
    let parsed: any;
    try {
      parsed = JSON.parse(text.trim());
      console.log('[LLM] direct parse success:', parsed);
    } catch {
      // 如果直接解析失败，尝试提取 JSON 部分
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        console.error('[LLM] No JSON found in response');
        throw new Error('No JSON found in response');
      }
      parsed = JSON.parse(jsonMatch[0]);
      console.log('[LLM] extracted parse success:', parsed);
    }
    
    const slots = parsed.slots || {};
    
    // 兼容下划线命名和驼峰命名
    const getValue = (camelKey: string, snakeKey: string) => {
      return parsed[camelKey] !== undefined ? parsed[camelKey] : parsed[snakeKey];
    };
    
    const getSlotValue = (camelKey: string, snakeKey: string) => {
      return slots[camelKey] !== undefined ? slots[camelKey] : slots[snakeKey];
    };
    
    const result = {
      intent: getValue('intent', 'intent') || '',
      productCode: getValue('productCode', 'product_code') || getSlotValue('productCode', 'product_code') || '',
      productName: getValue('productName', 'product_name') || getSlotValue('productName', 'product_name') || '',
      quantity: typeof getValue('quantity', 'quantity') === 'number' ? getValue('quantity', 'quantity') : (typeof getSlotValue('quantity', 'quantity') === 'number' ? getSlotValue('quantity', 'quantity') : null),
      unit: getValue('unit', 'unit') || getSlotValue('unit', 'unit') || '',
      supplierId: getValue('supplierId', 'supplier_id') || getSlotValue('supplierId', 'supplier_id'),
      supplierName: getValue('supplierName', 'supplier_name') || getSlotValue('supplierName', 'supplier_name'),
      warehouseId: getValue('warehouseId', 'warehouse_id') || getSlotValue('warehouseId', 'warehouse_id'),
      warehouseName: getValue('warehouseName', 'warehouse_name') || getSlotValue('warehouseName', 'warehouse_name'),
      rawText: getValue('rawText', 'raw_text') || '',
      source: getValue('source', 'source') || { image: false, voice: false, text: true },
      missingSlots: getValue('missingSlots', 'missing_fields') || getValue('missingSlots', 'missing_slots') || [],
      needFollowUp: getValue('needFollowUp', 'need_follow_up') !== undefined ? getValue('needFollowUp', 'need_follow_up') : (getValue('followUp', 'follow_up') !== undefined ? getValue('followUp', 'follow_up') : false),
      followUpQuestion: getValue('followUpQuestion', 'follow_up_question') || getValue('followUp', 'follow_up') || '',
      confidence: typeof getValue('confidence', 'confidence') === 'number' ? getValue('confidence', 'confidence') : 0.9,
      slots: slots,
    };
    
    console.log('[LLM] parsed result:', result);
    
    // 如果解析结果没有意图，尝试从原始文本推断
    if (!result.intent) {
      console.log('[LLM] No intent from LLM, trying to infer from text:', text);
      const lowerText = text.toLowerCase();
      if (lowerText.includes('新增商品') || lowerText.includes('创建商品') || lowerText.includes('新建商品') ||
          lowerText.includes('录入商品') || lowerText.includes('建商品') || lowerText.includes('加商品')) {
        result.intent = 'new_product';
      } else if (lowerText.includes('入库') || lowerText.includes('增加库存') ||
                 lowerText.includes('库存加') || lowerText.includes('补货')) {
        result.intent = 'stock_in';
      } else if (lowerText.includes('出库') || lowerText.includes('减少库存') ||
                 lowerText.includes('库存减') || lowerText.includes('发货') || lowerText.includes('领用')) {
        result.intent = 'stock_out';
      }
    }
    
    // 如果还是没有意图，抛出错误让 fallback 处理
    if (!result.intent) {
      throw new Error('No intent found in parsed result');
    }
    
    return result;
  } catch (e) {
    console.error('[LLM] parseGeminiResponse error:', e);
    return {};
  }
}

function fallbackParse(userText: string, history: SlotData & { currentIntent?: IntentType }): IntentResult {
  const fastParsed = fastParseTextCommand(userText, history);
  if (fastParsed) {
    return fastParsed;
  }

  const lowerText = userText.toLowerCase();
  let intent: IntentType = '';

  // 新增商品相关关键词
  if (lowerText.includes('新增商品') || lowerText.includes('创建商品') || lowerText.includes('新建商品') || 
      lowerText.includes('录入商品') || lowerText.includes('建商品') || lowerText.includes('加商品') ||
      lowerText.includes('新增') || lowerText.includes('创建') || lowerText.includes('新建')) {
    intent = 'new_product';
  } else if (lowerText.includes('入库') || lowerText.includes('增加库存') || 
             lowerText.includes('库存加') || lowerText.includes('补货')) {
    intent = 'stock_in';
  } else if (lowerText.includes('出库') || lowerText.includes('减少库存') || 
             lowerText.includes('库存减') || lowerText.includes('发货') || lowerText.includes('领用')) {
    intent = 'stock_out';
  }

  if (!intent && history.currentIntent) {
    intent = history.currentIntent as IntentType;
  }

  // 提取数量
  const numberMatch = userText.match(/(\d+)/);
  const quantity = numberMatch ? parseInt(numberMatch[1], 10) : null;

  // 提取商品名称（在"新增商品"后面的文字）
  let productName = '';
  let productCode = '';
  
  if (intent === 'new_product') {
    // 尝试匹配 "新增商品 纸巾2包" 或 "新增商品 苹果 2个 条码1234567890123"
    // 匹配新增商品后面的文字，直到遇到数字或条码或结束
    const nameMatch = userText.match(/(?:新增商品|创建商品|新建商品)\s+([^\d\s][^\d]*?)(?=\d|条码|$)/);
    if (nameMatch) {
      productName = nameMatch[1].trim();
    }
    
    // 尝试匹配条码
    const codeMatch = userText.match(/条码\s*(\d{13})/) || userText.match(/(\d{13})/);
    if (codeMatch) {
      productCode = codeMatch[1];
    }
  }

  const current: Partial<IntentResult> = {
    intent,
    quantity,
    productName: productName || undefined,
    productCode: productCode || undefined,
    rawText: userText,
  };

  return mergeSlots(history, current, userText);
}

export async function recognizeIntent(input: LLMInput): Promise<IntentResult> {
  const userText = [input.userText, input.asrText].filter(Boolean).join(' ');
  const hasImage = !!(input.barcode || input.qrcode || input.ocrTexts.length > 0);
  const hasVoice = !!input.asrText;
  const hasText = !!input.userText;

  if (hasText && !hasImage && !hasVoice) {
    const fastParsed = fastParseTextCommand(userText, input.sessionState);
    if (fastParsed) {
      console.log('[LLM] Fast parsed text command:', fastParsed);
      return fastParsed;
    }
  }

  if (!LLM_API_URL || LLM_MOCK) {
    console.log('[LLM] Running in mock mode');
    await new Promise(resolve => setTimeout(resolve, 800));
    
    const mockResults: IntentResult[] = [
      {
        intent: 'stock_in',
        productCode: input.barcode || '6954767410388',
        productName: '农夫山泉',
        quantity: 5,
        unit: '瓶',
        rawText: userText,
        source: { image: hasImage, voice: hasVoice, text: hasText },
        missingSlots: [],
        needFollowUp: false,
        followUpQuestion: '',
        confidence: 0.95,
      },
      {
        intent: 'new_product',
        productCode: input.barcode || '123456789',
        productName: '可口可乐',
        quantity: null,
        unit: '瓶',
        rawText: userText,
        source: { image: hasImage, voice: hasVoice, text: hasText },
        missingSlots: [],
        needFollowUp: false,
        followUpQuestion: '',
        confidence: 0.9,
      },
      {
        intent: 'stock_out',
        productCode: input.barcode || '6954767410388',
        productName: '农夫山泉',
        quantity: 3,
        unit: '瓶',
        rawText: userText,
        source: { image: hasImage, voice: hasVoice, text: hasText },
        missingSlots: [],
        needFollowUp: false,
        followUpQuestion: '',
        confidence: 0.92,
      },
    ];

    if (hasImage && !input.sessionState.productCode) {
      return mockResults[0];
    }

    const intentMatch = userText.match(/(入库|出库|新增|创建)/);
    if (intentMatch) {
      if (intentMatch[1] === '入库') return mockResults[0];
      if (intentMatch[1] === '出库') return mockResults[2];
      if (intentMatch[1] === '新增' || intentMatch[1] === '创建') return mockResults[1];
    }

    return mockResults[0];
  }

  try {
    const userMessage = buildUserMessage(input);

    console.log('[LLM] Using OpenAI client with model:', LLM_MODEL);

    const messages: any[] = [
      { role: 'system', content: SYSTEM_PROMPT },
    ];

    if (input.imageUrl) {
      messages.push({
        role: 'user',
        content: [
          { type: 'text', text: userMessage + '\n\n请识别图片中的信息：\n1. 如果图片中有条形码（黑白条纹下方的数字），请识别并提取条码数字（通常是13位）\n2. 如果图片中有二维码，请识别并提取内容\n3. 识别商品名称、单位（个/瓶/箱等）\n4. 如果图片中有文字，请提取出来\n\n特别注意：条形码通常位于商品包装上，由黑白相间的条纹和下方的数字组成。请仔细观察图片并提取这些信息。' },
          { type: 'image_url', image_url: { url: input.imageUrl } }
        ]
      });
    } else {
      messages.push({ role: 'user', content: userMessage });
    }

    const response = await Promise.race([
      openai.chat.completions.create({
        model: LLM_MODEL,
        messages: messages,
        temperature: 0.1,
        max_tokens: 2000,
      }),
      new Promise<never>((_, reject) =>
        window.setTimeout(() => reject(new Error(`LLM request timeout after ${LLM_TIMEOUT_MS}ms`)), LLM_TIMEOUT_MS),
      ),
    ]);

    const geminiText = response.choices?.[0]?.message?.content || '';
    console.log('[LLM] Gemini response:', geminiText);

    try {
      const parsed = parseGeminiResponse(geminiText);
      console.log('[LLM] parsed response:', parsed);
      const merged = mergeSlots(input.sessionState, parsed, userText);
      console.log('[LLM] merged result:', merged);
      return merged;
    } catch (parseError) {
      console.error('[LLM] Parse error:', parseError);
      return fallbackParse(userText, input.sessionState);
    }
  } catch (error: any) {
    console.error('[LLM] Error:', error.message);
    if (error.response) {
      console.error('[LLM] Response status:', error.response.status);
      console.error('[LLM] Response data:', error.response.data);
    } else if (error.code) {
      console.error('[LLM] Error code:', error.code);
    }
    return fallbackParse(userText, input.sessionState);
  }
}
