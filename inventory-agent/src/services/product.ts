import axios from 'axios';
import type { ThirdPartyCreateProductPayload, ThirdPartyProductResponse } from '../types/thirdParty';
import type { IntentResult } from '../types';

const PRODUCT_API_URL = import.meta.env.VITE_CREATE_PRODUCT_API_URL || '';
const PRODUCT_MOCK = import.meta.env.VITE_CREATE_PRODUCT_API_URL ? false : true;

const ERP_API_URL = 'http://localhost:3001/api/erp';
const ERP_TOKEN = '62284a6fd64849aabf8e18d3d9c008cd_63';

export function getProductMockStatus(): boolean {
  return PRODUCT_MOCK;
}

export async function createProduct(payload: ThirdPartyCreateProductPayload): Promise<ThirdPartyProductResponse & { mock?: boolean }> {
  if (PRODUCT_MOCK) {
    console.log('[Product] Using mock API, payload:', JSON.stringify(payload, null, 2));
    await new Promise(resolve => setTimeout(resolve, 800));
    
    return {
      success: true,
      mock: true,
      message: '商品创建成功（Mock）',
      data: {
        productId: 'p_' + Date.now().toString().slice(-6),
        productCode: payload.meList[0]?.barCode || '',
      },
    };
  }

  console.log('[Product] Using real API:', PRODUCT_API_URL);
  const response = await axios.post<ThirdPartyProductResponse>(PRODUCT_API_URL, payload, {
    headers: { 'Content-Type': 'application/json' },
  });

  return response.data;
}

export async function createProductFromIntent(intentResult: IntentResult): Promise<ThirdPartyProductResponse & { mock?: boolean }> {
  const payload: ThirdPartyCreateProductPayload = {
    name: intentResult.productName || '未命名商品',
    unit: intentResult.unit || '个',
    mnemonic: generateMnemonic(intentResult.productName || ''),
    unitId: '',
    meList: [
      {
        id: '',
        barCode: intentResult.productCode || '',
        commodityUnit: intentResult.unit || '个',
        sku: '',
        purchaseDecimal: '100',
        commodityDecimal: '150',
        wholesaleDecimal: '150',
        lowDecimal: '150',
      },
    ],
    stock: [
      { id: '14', name: '仓库1', initStock: '0', lowSafeStock: '', highSafeStock: '' },
      { id: '15', name: '仓库2', initStock: '0', lowSafeStock: '', highSafeStock: '' },
      { id: '17', name: '仓库3', initStock: '0', lowSafeStock: '', highSafeStock: '' },
    ],
    imgName: '',
  };

  return createProduct(payload);
}

export async function addMaterialToERP(
  productName: string,
  productCode: string,
  unit: string,
  purchasePrice?: number
): Promise<{ success: boolean; message: string; data?: any }> {
  const body = {
    name: productName,
    unit: unit,
    mnemonic: generateMnemonic(productName),
    unitId: '',
    meList: [
      {
        id: '',
        barCode: productCode,
        commodityUnit: unit,
        sku: '',
        purchaseDecimal: purchasePrice || '',
        commodityDecimal: '',
        wholesaleDecimal: '',
        lowDecimal: '',
      },
    ],
    stock: [
      { id: '14', name: '仓库1', initStock: '0', lowSafeStock: '', highSafeStock: '' },
      { id: '15', name: '仓库2', initStock: '0', lowSafeStock: '', highSafeStock: '' },
      { id: '17', name: '仓库3', initStock: '0', lowSafeStock: '', highSafeStock: '' },
    ],
    imgName: '',
  };

  console.log('========================================');
  console.log('【ERP接口测试 - 新增商品】');
  console.log('请求地址:', `${ERP_API_URL}/material/add`);
  console.log('请求头:', { 'x-access-token': ERP_TOKEN, 'Content-Type': 'application/json' });
  console.log('请求体 (可复制到 Postman/平台测试):');
  console.log(JSON.stringify(body, null, 2));
  console.log('========================================');

  try {
    const response = await axios.post(`${ERP_API_URL}/material/add`, body, {
      headers: {
        'x-access-token': ERP_TOKEN,
        'Content-Type': 'application/json',
      },
    });
    console.log('[addMaterialToERP] Response:', response.data);
    return {
      success: response.data.code === 200 || response.data.code === 0 || response.data.success === true,
      message: response.data.message || response.data.data?.message || '新增成功',
      data: response.data.data,
    };
  } catch (error: any) {
    console.error('[addMaterialToERP] Error:', error.response?.data || error.message);
    return {
      success: false,
      message: error.response?.data?.message || error.message || '调用接口失败',
    };
  }
}

function generateMnemonic(name: string): string {
  if (!name) return 'prod' + Date.now().toString().slice(-4);
  
  const pinyinMap: Record<string, string> = {
    '测试商品': 'cssp',
    '农夫山泉': 'nfsq',
    '可口可乐': 'kkkl',
    '旺旺雪饼': 'wwxb',
    '可乐': 'kl',
    '雪碧': 'xb',
    '矿泉水': 'kqs',
  };
  
  const lowerName = name.toLowerCase();
  for (const [key, value] of Object.entries(pinyinMap)) {
    if (lowerName.includes(key)) {
      return value + Date.now().toString().slice(-4);
    }
  }
  
  return 'prod' + Date.now().toString().slice(-4);
}
