import type { BarcodeDetectResult } from '../types/vision';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';

const VISION_MOCK = import.meta.env.VITE_VISION_MOCK === 'true';

export function getBarcodeMockStatus(): boolean {
  return VISION_MOCK;
}

let barcodeDetector: any = null;

async function getBarcodeDetector() {
  if (barcodeDetector !== null) {
    return barcodeDetector;
  }
  
  if ('BarcodeDetector' in window) {
    try {
      barcodeDetector = new (window as any).BarcodeDetector({
        formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code', 'data_matrix'],
      });
      console.log('[Barcode] Using native BarcodeDetector');
      return barcodeDetector;
    } catch (error) {
      console.warn('[Barcode] Native BarcodeDetector failed:', error);
    }
  }
  
  barcodeDetector = false;
  return null;
}

function createZxingReader() {
  const hints = new Map<DecodeHintType, any>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.CODE_128,
    BarcodeFormat.CODE_39,
    BarcodeFormat.ITF,
    BarcodeFormat.CODABAR,
  ]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return new BrowserMultiFormatReader(hints, {
    delayBetweenScanAttempts: 150,
  });
}

async function fileToObjectUrl(file: Blob): Promise<string> {
  return URL.createObjectURL(file);
}

async function rotateFileToBlob(file: File, rotation: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('Canvas context unavailable');
  }

  const normalizedRotation = ((rotation % 360) + 360) % 360;
  const swapSize = normalizedRotation === 90 || normalizedRotation === 270;
  canvas.width = swapSize ? bitmap.height : bitmap.width;
  canvas.height = swapSize ? bitmap.width : bitmap.height;

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((normalizedRotation * Math.PI) / 180);
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  ctx.restore();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error('Failed to create rotated image blob'));
    }, file.type || 'image/png');
  });

  bitmap.close?.();
  return blob;
}

async function scanWithZxing(file: File): Promise<BarcodeDetectResult | null> {
  const reader = createZxingReader();
  const objectUrl = await fileToObjectUrl(file);

  try {
    const result = await reader.decodeFromImageUrl(objectUrl);
    const format = String(result.getBarcodeFormat());
    const rawValue = result.getText();

    console.log('[Barcode] ZXing result:', format, rawValue);

    return {
      success: true,
      barcode: format === 'QR_CODE' ? '' : rawValue,
      qrcode: format === 'QR_CODE' ? rawValue : '',
      rawResults: [
        {
          format,
          rawValue,
        },
      ],
      message: 'zxing scan',
    };
  } catch (error) {
    console.warn('[Barcode] ZXing scan failed:', error);
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function scanWithZxingFallbacks(file: File): Promise<BarcodeDetectResult | null> {
  const rotations = [0, 90, 180, 270];

  for (const rotation of rotations) {
    try {
      const targetFile = rotation === 0 ? file : new File([await rotateFileToBlob(file, rotation)], file.name || `rotated-${rotation}.png`, {
        type: file.type || 'image/png',
      });
      const result = await scanWithZxing(targetFile);
      if (result && (result.barcode || result.qrcode)) {
        return result;
      }
    } catch (error) {
      console.warn(`[Barcode] ZXing rotation ${rotation} failed:`, error);
    }
  }

  return null;
}

export async function detectBarcode(file: File): Promise<BarcodeDetectResult> {
  if (VISION_MOCK) {
    console.log('[Barcode] Running in mock mode');
    await new Promise(resolve => setTimeout(resolve, 500));
    
    const mockBarcodes = [
      '6954767410388',
      '123456789012',
      '1017',
    ];
    const mockQrCodes = [
      '',
      'QR123456',
      'https://example.com/product/1017',
    ];
    
    const barcode = mockBarcodes[Math.floor(Math.random() * mockBarcodes.length)];
    const qrcode = mockQrCodes[Math.floor(Math.random() * mockQrCodes.length)];
    
    return {
      success: true,
      barcode,
      qrcode,
      rawResults: barcode ? [{ format: 'ean_13', rawValue: barcode }] : [],
      message: 'mock barcode',
    };
  }

  try {
    const detector = await getBarcodeDetector();
    
    if (detector) {
      try {
        const bitmap = await createImageBitmap(file);
        const barcodes = await detector.detect(bitmap);
        
        console.log('[Barcode] Raw detection results:', JSON.stringify(barcodes));
        
        if (barcodes.length > 0) {
          const rawResults = barcodes.map((bc: any) => ({
            format: bc.format,
            rawValue: bc.rawValue,
          }));
          
          console.log('[Barcode] Mapped results:', JSON.stringify(rawResults));
          
          const barcode = rawResults.find((r: any) => r.format !== 'qr_code')?.rawValue || '';
          const qrcode = rawResults.find((r: any) => r.format === 'qr_code')?.rawValue || '';
          
          console.log('[Barcode] Extracted barcode:', barcode);
          console.log('[Barcode] Extracted qrcode:', qrcode);
          
          return {
            success: true,
            barcode,
            qrcode,
            rawResults,
            message: '',
          };
        }
      } catch (error) {
        console.warn('[Barcode] Native detection failed:', error);
      }
    }

    const zxingResult = await scanWithZxingFallbacks(file);
    if (zxingResult) {
      return zxingResult;
    }

    console.log('[Barcode] No barcode detected or BarcodeDetector not supported');
    return {
      success: true,
      barcode: '',
      qrcode: '',
      rawResults: [],
      message: '未检测到条码或二维码',
    };
  } catch (error: any) {
    console.error('[Barcode] Detection error:', error);
    return {
      success: false,
      barcode: '',
      qrcode: '',
      rawResults: [],
      message: error.message || '条码识别失败',
    };
  }
}

export async function detectBarcodeFromImageUrl(imageUrl: string): Promise<BarcodeDetectResult> {
  try {
    const response = await fetch(imageUrl);
    const blob = await response.blob();
    const file = new File([blob], 'image.jpg', { type: blob.type });
    return detectBarcode(file);
  } catch (error: any) {
    return {
      success: false,
      barcode: '',
      qrcode: '',
      rawResults: [],
      message: error.message || '图片加载失败',
    };
  }
}
