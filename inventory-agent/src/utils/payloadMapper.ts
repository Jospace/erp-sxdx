import type { ProductInput, ThirdPartyCreateProductPayload, ThirdPartyMeListItem } from '../types/thirdParty';
import { DEFAULT_WAREHOUSES, DEFAULT_ME_LIST_ITEM } from '../types/thirdParty';

function generateMnemonic(name: string): string {
  if (!name) return '';
  
  const pinyinMap: Record<string, string> = {
    '测试商品': 'cssp',
    '农夫山泉': 'nfsq',
    '可口可乐': 'kkkl',
    '旺旺雪饼': 'wwxb',
    '可乐': 'kl',
    '雪碧': 'xb',
    '矿泉水': 'kqs',
    '牛奶': 'nn',
    '面包': 'mb',
    '薯片': 'sp',
    '饼干': 'bg',
    '糖果': 'tg',
    '巧克力': 'qkl',
    '果冻': 'gd',
    '酸奶': 'sn',
    '果汁': 'gz',
    '啤酒': 'pj',
    '白酒': 'bj',
    '红酒': 'hj',
    '茶叶': 'cy',
    '咖啡': 'kf',
  };
  
  const lowerName = name.toLowerCase();
  for (const [key, value] of Object.entries(pinyinMap)) {
    if (lowerName.includes(key)) {
      return value + Date.now().toString().slice(-4);
    }
  }
  
  const firstChars = name
    .replace(/[^a-zA-Z\u4e00-\u9fa5]/g, '')
    .slice(0, 4)
    .split('')
    .map(char => {
      const code = char.charCodeAt(0);
      if (code >= 0x4e00 && code <= 0x9fa5) {
        return String.fromCharCode(97 + (code % 26));
      }
      return char.toLowerCase();
    })
    .join('');
  
  return (firstChars || 'prod') + Date.now().toString().slice(-4);
}

export function mapToCreateProductPayload(input: ProductInput): ThirdPartyCreateProductPayload {
  const meListItem: ThirdPartyMeListItem = {
    ...DEFAULT_ME_LIST_ITEM,
    barCode: input.productCode || '',
    commodityUnit: input.unit || '',
  };

  return {
    name: input.productName || '',
    unit: input.unit || '',
    mnemonic: generateMnemonic(input.productName),
    unitId: '',
    meList: [meListItem],
    stock: [...DEFAULT_WAREHOUSES],
    imgName: input.imageName || '',
  };
}

export function updatePayloadBarcode(
  payload: ThirdPartyCreateProductPayload,
  barCode: string
): ThirdPartyCreateProductPayload {
  return {
    ...payload,
    meList: payload.meList.map((item, index) =>
      index === 0 ? { ...item, barCode } : item
    ),
  };
}

export function updatePayloadUnit(
  payload: ThirdPartyCreateProductPayload,
  unit: string
): ThirdPartyCreateProductPayload {
  return {
    ...payload,
    unit,
    meList: payload.meList.map((item, index) =>
      index === 0 ? { ...item, commodityUnit: unit } : item
    ),
  };
}

export function updatePayloadImageName(
  payload: ThirdPartyCreateProductPayload,
  imageName: string
): ThirdPartyCreateProductPayload {
  return {
    ...payload,
    imgName: imageName,
  };
}
