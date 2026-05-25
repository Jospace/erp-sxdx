import axios from 'axios';

const ERP_API_URL = 'http://8.140.249.32:35879/jshERP-boot';

let accessToken = '';

export function setAccessToken(token: string) {
  accessToken = token;
}

export function getAccessToken(): string {
  return accessToken;
}

export interface MaterialAddParams {
  name: string;
  unit: string;
  mnemonic?: string;
  unitId?: string;
  barCode?: string;
  commodityUnit?: string;
  purchaseDecimal?: string;
  commodityDecimal?: string;
  wholesaleDecimal?: string;
  lowDecimal?: string;
  warehouseId?: string;
  initStock?: string;
  lowSafeStock?: string;
  highSafeStock?: string;
  imgName?: string;
}

export interface MaterialAddResponse {
  success?: boolean;
  code?: number;
  message?: string;
  data?: any;
}

export async function addMaterial(params: MaterialAddParams): Promise<MaterialAddResponse> {
  const { 
    name, 
    unit, 
    mnemonic, 
    unitId = '', 
    barCode = '', 
    commodityUnit = unit,
    purchaseDecimal = '',
    commodityDecimal = '',
    wholesaleDecimal = '',
    lowDecimal = '',
    warehouseId = '',
    initStock = '0',
    lowSafeStock = '',
    highSafeStock = '',
    imgName = ''
  } = params;

  const body = {
    name,
    unit,
    mnemonic: mnemonic || name.substring(0, 4).toLowerCase(),
    unitId,
    meList: [
      {
        id: '',
        barCode: barCode,
        commodityUnit: commodityUnit,
        sku: '',
        purchaseDecimal: purchaseDecimal,
        commodityDecimal: commodityDecimal,
        wholesaleDecimal: wholesaleDecimal,
        lowDecimal: lowDecimal
      }
    ],
    stock: warehouseId ? [
      {
        id: warehouseId,
        name: '',
        initStock: initStock,
        lowSafeStock: lowSafeStock,
        highSafeStock: highSafeStock
      }
    ] : [],
    imgName
  };

  console.log('[addMaterial] Request:', { url: `${ERP_API_URL}/material/add`, body });

  try {
    const response = await axios.post(`${ERP_API_URL}/material/add`, body, {
      headers: {
        'x-access-token': accessToken,
        'Content-Type': 'application/json'
      }
    });
    console.log('[addMaterial] Response:', response.data);
    return response.data;
  } catch (error: any) {
    console.error('[addMaterial] Error:', error.response?.data || error.message);
    throw error;
  }
}

export async function addMaterialMock(params: MaterialAddParams): Promise<MaterialAddResponse> {
  await new Promise(resolve => setTimeout(resolve, 800));
  console.log('[addMaterial] Mock Response for:', params.name);
  return {
    success: true,
    code: 200,
    message: '新增成功（Mock）',
    data: {
      id: Date.now().toString(),
      name: params.name,
      unit: params.unit,
      barCode: params.barCode
    }
  };
}
