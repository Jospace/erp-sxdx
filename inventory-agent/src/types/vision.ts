export interface BarcodeDetectResult {
  success: boolean;
  barcode: string;
  qrcode: string;
  rawResults: {
    format: string;
    rawValue: string;
  }[];
  message: string;
}

export interface OcrDetectResult {
  success: boolean;
  texts: string[];
  fullText: string;
  message: string;
}

export interface ImageAnalyzeResult {
  barcodeResult: BarcodeDetectResult;
  ocrResult: OcrDetectResult;
}
