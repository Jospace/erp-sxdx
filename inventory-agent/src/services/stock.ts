import axios from 'axios';
import type { ProductInfo, IntentResult } from '../types';

const API_BASE = '/api';

const ERP_API_URL = 'http://8.140.249.32:35879/jshERP-boot';
const ERP_TOKEN = '62284a6fd64849aabf8e18d3d9c008cd_63';

const FIXED_DEPOT_ID = 14;

const PRICE_MAP: Record<string, number> = {
  '可口可乐': 3,
  '康师傅冰红茶': 4,
  '百事可乐': 2,
};

export const PRODUCT_PRICE_MAP: Record<string, { purchasePrice: number; salePrice: number; barCode: string }> = {
  '可口可乐': { purchasePrice: 4, salePrice: 4, barCode: '6954767410388' },
  '康师傅冰红茶': { purchasePrice: 3, salePrice: 3, barCode: '6920459996362' },
  '百事可乐': { purchasePrice: 2, salePrice: 2, barCode: '6924862101771' },
};

const UNIT_CONVERSION: Record<string, Record<string, number>> = {
  '瓶': { '个': 1, '箱': 1 },
  '盒': { '个': 1, '箱': 8 },
  '个': { '个': 1, '箱': 12 },
  '箱': { '瓶': 12, '盒': 8, '个': 12 },
};

export function convertQuantity(quantity: number, fromUnit: string, toUnit: string): number {
  if (fromUnit === toUnit) return quantity;
  
  const conversion = UNIT_CONVERSION[fromUnit]?.[toUnit];
  if (conversion) {
    return quantity * conversion;
  }
  
  const reverseConversion = UNIT_CONVERSION[toUnit]?.[fromUnit];
  if (reverseConversion) {
    return Math.floor(quantity / reverseConversion);
  }
  
  return quantity;
}

export async function queryProductByBarcode(barcode: string): Promise<ProductInfo | null> {
  await new Promise(resolve => setTimeout(resolve, 500));
  const mockProducts: Record<string, ProductInfo> = {
    '6954767410388': { id: '1', name: '可口可乐', barCode: '6954767410388', unit: '瓶', price: 4 },
    '6924862101771': { id: '2', name: '百事可乐', barCode: '6924862101771', unit: '瓶', price: 2 },
    '6920459996362': { id: '3', name: '康师傅冰红茶', barCode: '6920459996362', unit: '瓶', price: 3 },
    '1017': { id: '4', name: '测试商品', barCode: '1017', unit: '个', price: 10 },
  };
  return mockProducts[barcode] || null;
}

async function getDefaultAccountId(): Promise<number> {
  try {
    const response = await axios.get(`${API_BASE}/erp/account/getAll`);
    const accountList = response.data?.data?.accountList || [];
    const defaultAccount = accountList.find((acc: any) => acc.isDefault === true);
    return defaultAccount?.id || 17;
  } catch (error) {
    console.error('[Stock] Failed to get default account, using 17:', error);
    return 17;
  }
}

function getProductInfo(productName: string): { purchasePrice: number; salePrice: number; barCode: string } | null {
  return PRODUCT_PRICE_MAP[productName] || null;
}

export async function stockIn(
  productCode: string,
  quantity: number,
  warehouseId?: string,
  productName?: string,
  unit?: string,
  unitPrice?: number
): Promise<any> {
  const productInfo = productName ? getProductInfo(productName) : null;
  const finalUnitPrice = unitPrice ?? productInfo?.purchasePrice ?? 0;
  const barCode = productCode || productInfo?.barCode || '';
  const totalPrice = finalUnitPrice * quantity;

  console.log('[stockIn] Called with:', { productCode, quantity, productName, unit, unitPrice: finalUnitPrice });

  const accountId = await getDefaultAccountId();
  const payload = {
    info: {
      defaultNumber: '',
      organId: 74,
      operTime: new Date().toISOString().replace('T', ' ').slice(0, 19),
      number: '',
      discount: 0,
      discountMoney: 0,
      discountLastMoney: totalPrice,
      otherMoney: 0,
      accountId: accountId,
      changeAmount: -totalPrice,
      debt: 0,
      type: '入库',
      subType: '采购',
      totalPrice: -totalPrice,
      accountIdList: '',
      accountMoneyList: '',
      fileName: '',
      status: '0'
    },
    rows: [{
      id: '',
      name: '',
      standard: null,
      model: null,
      color: null,
      brand: null,
      mfrs: null,
      otherField1: null,
      otherField2: null,
      otherField3: null,
      stock: 0,
      unit: unit || '个',
      snList: '',
      batchNumber: '',
      expirationDate: '',
      sku: '',
      preNumber: '',
      finishNumber: '',
      operNumber: String(quantity),
      unitPrice: String(finalUnitPrice),
      allPrice: finalUnitPrice * quantity,
      taxRate: 0,
      taxMoney: 0,
      taxLastMoney: finalUnitPrice * quantity,
      remark: '',
      linkId: '',
      depotId: warehouseId || String(FIXED_DEPOT_ID),
      barCode: barCode
    }]
  };

  console.log('[StockIn] Calling API:', `${API_BASE}/erp/depotHead/addDepotHead`);
  const response = await axios.post(`${API_BASE}/erp/depotHead/addDepotHead`, payload);
  console.log('[StockIn] Response:', response.data);
  return response.data;
}

export async function stockOut(
  productCode: string,
  quantity: number,
  warehouseId?: string,
  productName?: string,
  unit?: string,
  unitPrice?: number
): Promise<any> {
  const productInfo = productName ? getProductInfo(productName) : null;
  const finalUnitPrice = unitPrice ?? productInfo?.salePrice ?? 0;
  const barCode = productCode || productInfo?.barCode || '';
  const totalPrice = finalUnitPrice * quantity;

  console.log('[stockOut] Called with:', { productCode, quantity, productName, unit, unitPrice: finalUnitPrice });

  const accountId = await getDefaultAccountId();
  const payload = {
    info: {
      defaultNumber: '',
      organId: 74,
      operTime: new Date().toISOString().replace('T', ' ').slice(0, 19),
      number: '',
      discount: 0,
      discountMoney: 0,
      discountLastMoney: totalPrice,
      otherMoney: 0,
      accountId: accountId,
      changeAmount: totalPrice,
      debt: 0,
      type: '出库',
      subType: '销售',
      totalPrice: totalPrice,
      accountIdList: '',
      accountMoneyList: '',
      fileName: '',
      status: '0'
    },
    rows: [{
      id: '',
      name: '',
      standard: null,
      model: null,
      color: null,
      brand: null,
      mfrs: null,
      otherField1: null,
      otherField2: null,
      otherField3: null,
      stock: 0,
      unit: unit || '个',
      snList: '',
      batchNumber: '',
      expirationDate: '',
      sku: '',
      preNumber: '',
      finishNumber: '',
      operNumber: String(quantity),
      unitPrice: String(finalUnitPrice),
      allPrice: finalUnitPrice * quantity,
      taxRate: 0,
      taxMoney: 0,
      taxLastMoney: finalUnitPrice * quantity,
      remark: '',
      linkId: '',
      depotId: warehouseId || String(FIXED_DEPOT_ID),
      barCode: barCode
    }]
  };

  console.log('[StockOut] Calling API:', `${API_BASE}/erp/depotHead/addDepotHead`);
  const response = await axios.post(`${API_BASE}/erp/depotHead/addDepotHead`, payload);
  console.log('[StockOut] Response:', response.data);
  return response.data;
}

export async function submitStockOperation(
  intent: 'stock_in' | 'stock_out',
  intentResult: IntentResult,
  price?: number
): Promise<any> {
  const productInfo = intentResult.productName ? PRODUCT_PRICE_MAP[intentResult.productName] : null;
  const unitPrice = price ?? (intent === 'stock_in' ? productInfo?.purchasePrice ?? 0 : productInfo?.salePrice ?? 0);
  
  console.log('[submitStockOperation] intent:', intent, 'productName:', intentResult.productName, 'quantity:', intentResult.quantity, 'unitPrice:', unitPrice);
  
  if (intent === 'stock_in') {
    return stockIn(
      intentResult.productCode,
      intentResult.quantity || 0,
      intentResult.warehouseId,
      intentResult.productName,
      intentResult.unit,
      unitPrice
    );
  } else {
    return stockOut(
      intentResult.productCode,
      intentResult.quantity || 0,
      intentResult.warehouseId,
      intentResult.productName,
      intentResult.unit,
      unitPrice
    );
  }
}
