import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import asrRouter from './routes/asr.js';
import ocrRouter from './routes/ocr.js';
import productRouter from './routes/product.js';
import erpRouter from './routes/erp.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/api/asr', asrRouter);
app.use('/api/ocr', ocrRouter);
app.use('/mock/product', productRouter);
app.use('/api/erp', erpRouter);

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`📝 ASR endpoint: http://localhost:${PORT}/api/asr/transcribe`);
  console.log(`📝 OCR endpoint: http://localhost:${PORT}/api/ocr/recognize`);
  console.log(`📝 Product mock endpoint: http://localhost:${PORT}/mock/product/create`);
  console.log(`🔧 ASR Mock mode: ${process.env.ALIYUN_ASR_MOCK === 'true' ? 'ON' : 'OFF'}`);
});
