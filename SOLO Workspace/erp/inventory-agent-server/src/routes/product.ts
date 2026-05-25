import { Router, Request, Response } from 'express';

const router = Router();

interface ThirdPartyCreateProductPayload {
  name: string;
  unit: string;
  mnemonic: string;
  unitId: string;
  meList: {
    id: string;
    barCode: string;
    commodityUnit: string;
    sku: string;
    purchaseDecimal: string;
    commodityDecimal: string;
    wholesaleDecimal: string;
    lowDecimal: string;
  }[];
  stock: {
    id: string;
    name: string;
    initStock: string;
    lowSafeStock: string;
    highSafeStock: string;
  }[];
  imgName: string;
}

router.post('/create', async (req: Request, res: Response) => {
  try {
    const payload: ThirdPartyCreateProductPayload = req.body;
    
    console.log('[Product Create] Received payload:', JSON.stringify(payload, null, 2));

    if (!payload.name) {
      res.status(400).json({
        success: false,
        message: '商品名称不能为空',
      });
      return;
    }

    if (!payload.meList || payload.meList.length === 0) {
      res.status(400).json({
        success: false,
        message: '条码列表不能为空',
      });
      return;
    }

    if (!payload.meList[0].barCode) {
      res.status(400).json({
        success: false,
        message: '条码不能为空',
      });
      return;
    }

    await new Promise(resolve => setTimeout(resolve, 500));

    const productId = 'p_' + Date.now().toString().slice(-6);
    
    res.json({
      success: true,
      message: '商品创建成功',
      data: {
        productId,
        productCode: payload.meList[0].barCode,
      },
    });
  } catch (error: any) {
    console.error('[Product Create] Error:', error);
    res.status(500).json({
      success: false,
      message: error.message || '服务器内部错误',
    });
  }
});

export default router;
