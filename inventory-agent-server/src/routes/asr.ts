import { Router, Request, Response } from 'express';
import multer from 'multer';
import path from 'path';
import { transcribeAudio } from '../services/volcengineAsr.js';

const router = Router();

const storage = multer.memoryStorage();
const upload = multer({ 
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['audio/wav', 'audio/webm', 'audio/mp3', 'audio/mpeg', 'audio/x-wav', 'audio/x-m4a'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedTypes.includes(file.mimetype) || ext === '.webm' || ext === '.wav' || ext === '.mp3' || ext === '.m4a') {
      cb(null, true);
    } else {
      cb(new Error('不支持的音频格式'));
    }
  }
});

router.post('/transcribe', upload.single('audio'), async (req: Request, res: Response) => {
  try {
    console.log('[ASR Route] Received audio file:', req.file?.originalname, 'size:', req.file?.size);
    
    if (!req.file) {
      res.status(400).json({
        success: false,
        text: '',
        message: '请上传音频文件'
      });
      return;
    }

    const audioBuffer = req.file.buffer;
    const format = req.body.format || path.extname(req.file.originalname).slice(1) || 'webm';
    
    const result = await transcribeAudio(audioBuffer, format);
    
    console.log('[ASR Route] Result:', result);
    
    res.json(result);
  } catch (error: any) {
    console.error('[ASR Route] Error:', error);
    res.status(500).json({
      success: false,
      text: '',
      message: error.message || '服务器内部错误'
    });
  }
});

export default router;
