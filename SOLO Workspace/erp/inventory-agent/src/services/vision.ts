import { detectBarcode as detectBarcodeUtil } from '../utils/barcode';
import { detectOcrText as detectOcrTextUtil } from '../utils/ocr';
import type { BarcodeDetectResult, OcrDetectResult, ImageAnalyzeResult } from '../types/vision';

export type { BarcodeDetectResult, OcrDetectResult, ImageAnalyzeResult } from '../types/vision';

export async function detectBarcode(file: File): Promise<BarcodeDetectResult> {
  return detectBarcodeUtil(file);
}

export async function detectQrcode(file: File): Promise<BarcodeDetectResult> {
  return detectBarcodeUtil(file);
}

export async function detectOcrText(file: File): Promise<OcrDetectResult> {
  return detectOcrTextUtil(file);
}

export async function analyzeImage(file: File): Promise<ImageAnalyzeResult> {
  console.log('[Vision] Starting image analysis...');
  
  const [barcodeResult, ocrResult] = await Promise.all([
    detectBarcodeUtil(file),
    detectOcrTextUtil(file),
  ]);

  console.log('[Vision] Image analysis complete:', {
    barcode: barcodeResult.barcode,
    qrcode: barcodeResult.qrcode,
    ocrTexts: ocrResult.texts,
  });

  return {
    barcodeResult,
    ocrResult,
  };
}

export async function analyzeImageFromUrl(imageUrl: string): Promise<ImageAnalyzeResult> {
  try {
    const response = await fetch(imageUrl);
    const blob = await response.blob();
    const file = new File([blob], 'image.jpg', { type: blob.type });
    return analyzeImage(file);
  } catch (error: any) {
    console.error('[Vision] Image load error:', error);
    return {
      barcodeResult: {
        success: false,
        barcode: '',
        qrcode: '',
        rawResults: [],
        message: error.message || '图片加载失败',
      },
      ocrResult: {
        success: false,
        texts: [],
        fullText: '',
        message: error.message || '图片加载失败',
      },
    };
  }
}
