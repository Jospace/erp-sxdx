import { Router, Request, Response } from 'express';
import multer from 'multer';
import path from 'path';

const router = Router();

const storage = multer.memoryStorage();
const upload = multer({ 
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedTypes.includes(file.mimetype) || ext === '.jpg' || ext === '.jpeg' || ext === '.png' || ext === '.gif' || ext === '.webp') {
      cb(null, true);
    } else {
      cb(new Error('不支持的图片格式'));
    }
  }
});

const MOCK_OCR_RESULTS = [
  { texts: ['农夫山泉', '矿泉水', '550ml'], fullText: '农夫山泉 矿泉水 550ml' },
  { texts: ['可口可乐', '330ml', '碳酸饮料'], fullText: '可口可乐 330ml 碳酸饮料' },
  { texts: ['旺旺雪饼', '125g', '零食'], fullText: '旺旺雪饼 125g 零食' },
  { texts: ['测试商品', '商品标签', '条形码'], fullText: '测试商品 商品标签 条形码' },
  { texts: ['农夫山泉', '550ml', '天然水'], fullText: '农夫山泉 550ml 天然水' },
];

router.post('/recognize', upload.single('image'), async (req: Request, res: Response) => {
  try {
    console.log('[OCR Route] Received image file:', req.file?.originalname, 'size:', req.file?.size);
    
    if (!req.file) {
      res.status(400).json({
        success: false,
        texts: [],
        fullText: '',
        message: '请上传图片文件'
      });
      return;
    }

    const mockMode = process.env.ALIYUN_ASR_MOCK === 'true';

    if (mockMode) {
      console.log('[OCR Route] Running in mock mode');
      const result = MOCK_OCR_RESULTS[Math.floor(Math.random() * MOCK_OCR_RESULTS.length)];
      res.json({
        success: true,
        texts: result.texts,
        fullText: result.fullText,
        message: 'mock ocr',
      });
      return;
    }

    res.json({
      success: false,
      texts: [],
      fullText: '',
      message: 'OCR 服务尚未配置真实后端，请使用本地 Tesseract.js 或配置云 OCR API'
    });
  } catch (error: any) {
    console.error('[OCR Route] Error:', error);
    res.status(500).json({
      success: false,
      texts: [],
      fullText: '',
      message: error.message || '服务器内部错误'
    });
  }
});

export default router;
