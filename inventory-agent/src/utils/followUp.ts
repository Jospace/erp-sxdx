import type { IntentType } from '../types';

export function generateFollowUpQuestion(
  intent: IntentType,
  missingSlots: string[]
): string | null {
  if (missingSlots.length === 0 || !intent) {
    return null;
  }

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
        default:
          return null;
      }

    case 'stock_in':
      switch (firstMissing) {
        case 'productCode':
          return '请提供商品条码，或上传商品图片';
        case 'quantity':
          return '要入库多少？';
        default:
          return null;
      }

    case 'stock_out':
      switch (firstMissing) {
        case 'productCode':
          return '请提供商品条码，或上传商品图片';
        case 'quantity':
          return '要出库多少？';
        default:
          return null;
      }

    default:
      return null;
  }
}

export function shouldAskFollowUp(missingSlots: string[]): boolean {
  return missingSlots.length > 0;
}

export function parseFollowUpAnswer(
  question: string,
  answer: string
): { slotName: string; value: any } | null {
  const lowerQuestion = question.toLowerCase();
  const lowerAnswer = answer.toLowerCase();

  if (lowerQuestion.includes('条码') || lowerQuestion.includes('编码') || lowerQuestion.includes('商品条码')) {
    const codeMatch = answer.match(/(\d{6,})/);
    if (codeMatch) {
      return { slotName: 'productCode', value: codeMatch[1] };
    }
    return { slotName: 'productCode', value: answer };
  }
  
  if (lowerQuestion.includes('名称') || lowerQuestion.includes('商品名称')) {
    return { slotName: 'productName', value: answer };
  }
  
  if (lowerQuestion.includes('单位')) {
    const units = ['个', '箱', '瓶', '件', '袋', '盒', '包', '把', '斤', '千克', 'kg', '克', 'g'];
    for (const u of units) {
      if (lowerAnswer.includes(u)) {
        const unitMap: Record<string, string> = {
          'kg': '千克', '千克': '千克',
          'g': '克', '克': '克',
        };
        return { slotName: 'unit', value: unitMap[u] || u };
      }
    }
    return { slotName: 'unit', value: answer || '个' };
  }
  
  if (lowerQuestion.includes('入库') || lowerQuestion.includes('出库') || lowerQuestion.includes('多少')) {
    const numMatch = answer.match(/(\d+)/);
    if (numMatch) {
      return { slotName: 'quantity', value: parseInt(numMatch[1], 10) };
    }
  }

  if (lowerQuestion.includes('不是入库') || (lowerQuestion.includes('改成') && lowerAnswer.includes('出库'))) {
    return { slotName: 'intent', value: 'stock_out' };
  }
  
  if (lowerQuestion.includes('不是出库') || (lowerQuestion.includes('改成') && lowerAnswer.includes('入库'))) {
    return { slotName: 'intent', value: 'stock_in' };
  }

  const numMatch = answer.match(/(\d+)/);
  if (numMatch) {
    return { slotName: 'quantity', value: parseInt(numMatch[1], 10) };
  }

  return null;
}

export function detectIntentCorrection(userText: string): IntentType | null {
  const lower = userText.toLowerCase();
  
  if (lower.includes('不是入库') || lower.includes('改成出库') || lower.includes('是出库')) {
    return 'stock_out';
  }
  if (lower.includes('不是出库') || lower.includes('改成入库') || lower.includes('是入库')) {
    return 'stock_in';
  }
  
  if (lower.includes('不是新增') || lower.includes('不是创建')) {
    return '';
  }
  
  return null;
}

export function detectSlotClear(userText: string): string[] {
  const cleared: string[] = [];
  const lower = userText.toLowerCase();
  
  if (lower.includes('不是这个商品') || lower.includes('商品错了') || lower.includes('换商品')) {
    cleared.push('productCode', 'productName');
  }
  
  if (lower.includes('数量错了') || lower.includes('数量不对') || lower.includes('改数量')) {
    cleared.push('quantity');
  }
  
  return cleared;
}
