import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_ASR_API_URL?.replace('/api/asr/transcribe', '') || 'http://localhost:3001';

export async function createMaterial(
  productName: string,
  productCode: string,
  unit: string,
  purchasePrice?: string,
  initialStock?: number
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
      { id: '14', name: '仓库1', initStock: String(initialStock || 0), lowSafeStock: '', highSafeStock: '' },
    ],
    imgName: '',
  };

  console.log('[ERP] createMaterial request:', body);

  try {
    const response = await axios.post(`${API_BASE_URL}/api/erp/material/add`, body, {
      headers: {
        'Content-Type': 'application/json',
      },
    });
    console.log('[ERP] createMaterial response:', response.data);

    return {
      success: response.data.code === 200,
      message: response.data.data?.message || '新增商品成功',
      data: response.data.data,
    };
  } catch (error: any) {
    console.error('[ERP] createMaterial error:', error.response?.data || error.message);
    return {
      success: false,
      message: error.response?.data?.data?.message || error.message || '调用接口失败',
    };
  }
}

export async function submitStockInOut(
  type: 'in' | 'out',
  productCode: string,
  quantity: number,
  unit: string,
  _productName: string,
  unitPrice?: string
): Promise<{ success: boolean; message: string; code?: number; data?: any }> {
  const body = {
    info: {
      defaultNumber: '',
      organId: 74,
      operTime: new Date().toISOString().replace('T', ' ').split('.')[0],
      number: '',
      discount: 0,
      discountMoney: 0,
      discountLastMoney: type === 'in' ? -quantity * (unitPrice ? parseFloat(unitPrice) : 0) : quantity * (unitPrice ? parseFloat(unitPrice) : 0),
      otherMoney: 0,
      accountId: 17,
      changeAmount: type === 'in' ? -quantity * (unitPrice ? parseFloat(unitPrice) : 0) : quantity * (unitPrice ? parseFloat(unitPrice) : 0),
      debt: 0,
      type: type === 'in' ? '入库' : '出库',
      subType: type === 'in' ? '采购' : '销售',
      totalPrice: type === 'in' ? -quantity * (unitPrice ? parseFloat(unitPrice) : 0) : quantity * (unitPrice ? parseFloat(unitPrice) : 0),
      accountIdList: '',
      accountMoneyList: '',
      fileName: '',
      status: '0',
    },
    rows: [
      {
        id: '',
        barCode: productCode,
        operNumber: quantity.toString(),
        unit: unit,
        depotId: '14',
      },
    ],
  };

  console.log('[ERP] submitStockInOut request:', body);

  try {
    const response = await axios.post(`${API_BASE_URL}/api/erp/depotHead/addDepotHead`, body, {
      headers: {
        'Content-Type': 'application/json',
      },
    });
    console.log('[ERP] submitStockInOut response:', response.data);

    return {
      success: response.data.code === 200,
      message: response.data.msg || response.data.data?.message || (type === 'in' ? '入库成功' : '出库成功'),
      code: response.data.code,
      data: response.data.data,
    };
  } catch (error: any) {
    console.error('[ERP] submitStockInOut error:', error.response?.data || error.message);
    return {
      success: false,
      message: error.response?.data?.data?.message || error.message || '调用接口失败',
      code: error.response?.data?.code,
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
