import type { OcrDetectResult } from '../types/vision';

const VISION_MOCK = import.meta.env.VITE_VISION_MOCK === 'true';
const OCR_MOCK = import.meta.env.VITE_OCR_MOCK === 'true';
const OCR_MODE = import.meta.env.VITE_OCR_MODE || 'local';
const TESSERACT_OPTIONS = {
  workerPath: '/tesseract/worker.min.js',
  corePath: '/tesseract/core',
  langPath: '/tesseract/lang',
  gzip: true,
};

export function getOcrMockStatus(): boolean {
  return OCR_MOCK;
}

export function getVisionMockStatus(): boolean {
  return VISION_MOCK;
}

export function getOcrMode(): string {
  return OCR_MODE;
}

let tesseract: any = null;

async function loadTesseract(): Promise<any> {
  if (tesseract) return tesseract;
  
  try {
    const Tesseract = await import('tesseract.js');
    tesseract = Tesseract;
    console.log('[OCR] Tesseract.js loaded');
    return tesseract;
  } catch (error) {
    console.error('[OCR] Failed to load Tesseract.js:', error);
    return null;
  }
}

function cleanOcrTexts(texts: string[]): string[] {
  return texts
    .map(text => text.trim())
    .filter(text => text.length > 0)
    .filter(text => !/^[\s\d\W]+$/.test(text) || text.replace(/\s/g, '').length >= 2);
}

export async function detectOcrText(file: File): Promise<OcrDetectResult> {
  if (OCR_MOCK) {
    console.log('[OCR] Running in mock mode');
    await new Promise(resolve => setTimeout(resolve, 800));
    
    const mockResults = [
      { texts: ['农夫山泉', '550ml', '天然水'], fullText: '农夫山泉 550ml 天然水' },
      { texts: ['可口可乐', '330ml'], fullText: '可口可乐 330ml' },
      { texts: ['旺旺雪饼', '125g'], fullText: '旺旺雪饼 125g' },
      { texts: ['测试商品', '商品标签'], fullText: '测试商品 商品标签' },
    ];
    const result = mockResults[Math.floor(Math.random() * mockResults.length)];
    
    return {
      success: true,
      texts: result.texts,
      fullText: result.fullText,
      message: 'mock ocr',
    };
  }

  if (OCR_MODE === 'api') {
    console.log('[OCR] Using API mode');
    return detectOcrTextByApi(file);
  }

  console.log('[OCR] Using local tesseract.js');
  
  try {
    const Tesseract = await loadTesseract();
    
    if (!Tesseract) {
      return {
        success: false,
        texts: [],
        fullText: '',
        message: 'OCR 引擎加载失败',
      };
    }

    const result = await Tesseract.recognize(file, 'chi_sim+eng', {
      ...TESSERACT_OPTIONS,
      logger: (m: any) => {
        if (m.status === 'recognizing text') {
          console.log(`[OCR] Progress: ${Math.round(m.progress * 100)}%`);
        }
      },
    });

    const rawText = result.data.text;
    const lines = rawText.split(/[\n\r]+/).filter((line: string) => line.trim());
    const texts = cleanOcrTexts(lines);

    return {
      success: true,
      texts,
      fullText: rawText,
      message: '',
    };
  } catch (error: any) {
    console.error('[OCR] Recognition error:', error);
    return {
      success: false,
      texts: [],
      fullText: '',
      message: error.message || 'OCR 识别失败',
    };
  }
}

export async function detectOcrTextByApi(file: File): Promise<OcrDetectResult> {
  const API_URL = import.meta.env.VITE_OCR_API_URL || '/api/ocr/recognize';
  
  try {
    const formData = new FormData();
    formData.append('image', file);

    const response = await fetch(API_URL, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`OCR API error: ${response.status}`);
    }

    const data = await response.json();
    
    return {
      success: data.success,
      texts: data.texts || [],
      fullText: data.fullText || '',
      message: data.message || '',
    };
  } catch (error: any) {
    console.error('[OCR] API error:', error);
    return {
      success: false,
      texts: [],
      fullText: '',
      message: error.message || 'OCR API 调用失败',
    };
  }
}
