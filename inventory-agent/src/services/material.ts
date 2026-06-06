import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_ASR_API_URL?.replace('/api/asr/transcribe', '') || '';
const ERP_PROXY_URL = `${API_BASE_URL}/api/erp`;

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
    imgName = '',
  } = params;

  const body = {
    name,
    unit,
    mnemonic: mnemonic || name.substring(0, 4).toLowerCase(),
    unitId,
    meList: [
      {
        id: '',
        barCode,
        commodityUnit,
        sku: '',
        purchaseDecimal,
        commodityDecimal,
        wholesaleDecimal,
        lowDecimal,
      },
    ],
    stock: warehouseId
      ? [
          {
            id: warehouseId,
            name: '',
            initStock,
            lowSafeStock,
            highSafeStock,
          },
        ]
      : [],
    imgName,
  };

  console.log('[addMaterial] Request:', { url: `${ERP_PROXY_URL}/material/add`, body });

  try {
    const response = await axios.post(`${ERP_PROXY_URL}/material/add`, body, {
      headers: {
        'Content-Type': 'application/json',
      },
    });
    console.log('[addMaterial] Response:', response.data);
    return response.data;
  } catch (error: any) {
    console.error('[addMaterial] Error:', error.response?.data || error.message);
    throw error;
  }
}

export async function addMaterialMock(params: MaterialAddParams): Promise<MaterialAddResponse> {
  await new Promise((resolve) => setTimeout(resolve, 800));
  console.log('[addMaterial] Mock Response for:', params.name);
  return {
    success: true,
    code: 200,
    message: '新增成功（Mock）',
    data: {
      id: Date.now().toString(),
      name: params.name,
      unit: params.unit,
      barCode: params.barCode,
    },
  };
}

export interface ProductInfo {
  id: string;
  name: string;
  barCode: string;
  unit: string;
  price?: number;
  stock?: number;
}

function simplify(value: string): string {
  return (value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '');
}

function scoreSimilarity(query: string, productName: string): number {
  const a = simplify(query);
  const b = simplify(productName);
  if (!a || !b) return 0;
  if (a === b) return 100;
  if (a.includes(b) || b.includes(a)) return 90 + Math.min(a.length, b.length);

  let shared = 0;
  const bChars = new Set(b.split(''));
  for (const ch of new Set(a.split(''))) {
    if (bChars.has(ch)) shared += 1;
  }
  return shared;
}

function pickBestProduct(query: string, products: ProductInfo[]): ProductInfo | null {
  if (products.length === 0) return null;
  const scored = products
    .map((product) => ({
      product,
      score: scoreSimilarity(query, product.name),
    }))
    .sort((a, b) => b.score - a.score);

  const best = scored[0];
  return best && best.score > 0 ? best.product : null;
}

export async function queryProductByBarcode(barcode: string): Promise<ProductInfo | null> {
  try {
    const response = await axios.get(`${ERP_PROXY_URL}/material/list`, {
      params: {
        barCode: barcode,
        pageSize: 10,
        currentPage: 1,
      },
      headers: {
        'Content-Type': 'application/json',
      },
    });

    console.log('[queryProductByBarcode] Response:', response.data);

    if (response.data.code === 200) {
      const products: any[] = response.data.data?.rows || response.data.data?.list || [];
      const product = products.find((item) => String(item.mBarCode || item.barCode || '') === String(barcode)) || products[0];
      if (product) {
        return {
          id: String(product.id),
          name: product.name,
          barCode: product.barCode || barcode,
          unit: product.unit || '个',
          price: product.price,
          stock: product.stock,
        };
      }
    }

    return null;
  } catch (error: any) {
    console.error('[queryProductByBarcode] Error:', error.response?.data || error.message);
    return null;
  }
}

export async function queryProductByName(name: string): Promise<ProductInfo[]> {
  try {
    const response = await axios.get(`${ERP_PROXY_URL}/material/list`, {
      params: {
        search: JSON.stringify({
          materialParam: name,
        }),
        pageSize: 20,
        currentPage: 1,
      },
      headers: {
        'Content-Type': 'application/json',
      },
      timeout: 5000,
    });

    console.log('[queryProductByName] Response:', response.data);

    const rows: any[] = response.data.code === 200 ? (response.data.data?.rows || response.data.data?.list || []) : [];
    return rows.map((product: any) => ({
      id: String(product.id),
      name: product.name,
      barCode: product.barCode || product.mBarCode || '',
      unit: product.unit || '个',
      price: product.price,
      stock: product.stock,
    }));
  } catch (error: any) {
    console.error('[queryProductByName] Error:', error.response?.data || error.message);
    return [];
  }
}

export async function queryProductMock(barcode?: string, name?: string): Promise<ProductInfo | null> {
  await new Promise((resolve) => setTimeout(resolve, 500));

  const mockProducts: ProductInfo[] = [
    { id: '1', name: '可口可乐', barCode: '6954767410388', unit: '瓶', price: 4, stock: 100 },
    { id: '2', name: '农夫山泉', barCode: '6921168509256', unit: '瓶', price: 2, stock: 200 },
    { id: '3', name: '康师傅冰红茶', barCode: '6920152400021', unit: '瓶', price: 3, stock: 150 },
  ];

  if (barcode) {
    const found = mockProducts.find((p) => p.barCode === barcode);
    console.log('[queryProductMock] Barcode query:', barcode, found ? 'Found' : 'Not found');
    return found || null;
  }

  if (name) {
    const found = pickBestProduct(name, mockProducts);
    console.log('[queryProductMock] Name query:', name, found ? 'Found' : 'Not found');
    return found;
  }

  return null;
}
