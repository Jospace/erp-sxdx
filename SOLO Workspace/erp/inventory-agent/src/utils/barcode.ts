import type { BarcodeDetectResult } from '../types/vision';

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
