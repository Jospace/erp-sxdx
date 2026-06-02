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

  // 如果条码识别失败，尝试从 OCR 结果中提取条码数字
  if (!barcodeResult.barcode && ocrResult.texts.length > 0) {
    console.log('[Vision] Trying to extract barcode from OCR results...');
    const extractedBarcode = extractBarcodeFromOcrTexts(ocrResult.texts, ocrResult.fullText);
    if (extractedBarcode) {
      console.log('[Vision] Extracted barcode from OCR:', extractedBarcode);
      barcodeResult.barcode = extractedBarcode;
      barcodeResult.rawResults = [{ format: 'ocr_extracted', rawValue: extractedBarcode }];
      barcodeResult.success = true;
      barcodeResult.message = '通过 OCR 识别条码';
    }
  }

  return {
    barcodeResult,
    ocrResult,
  };
}

/**
 * 从 OCR 文本中提取条码数字（13位 EAN-13 或 12位 UPC-A）
 */
function extractBarcodeFromOcrTexts(texts: string[], fullText: string): string {
  // 合并所有文本
  const allText = texts.join(' ') + ' ' + fullText;

  // 匹配 13 位数字（EAN-13 条码）
  const ean13Match = allText.match(/\b(\d{13})\b/);
  if (ean13Match) {
    return ean13Match[1];
  }

  // 匹配 12 位数字（UPC-A 条码）
  const upcaMatch = allText.match(/\b(\d{12})\b/);
  if (upcaMatch) {
    return upcaMatch[1];
  }

  // 匹配 8 位数字（EAN-8 条码）
  const ean8Match = allText.match(/\b(\d{8})\b/);
  if (ean8Match) {
    return ean8Match[1];
  }

  // 尝试匹配连续的数字序列（可能是条码的一部分）
  const numberSequence = allText.match(/\d{10,}/g);
  if (numberSequence) {
    // 取最长的数字序列
    const longest = numberSequence.sort((a, b) => b.length - a.length)[0];
    if (longest.length >= 8 && longest.length <= 14) {
      return longest;
    }
  }

  return '';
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
