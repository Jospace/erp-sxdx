export type IntentType = 'new_product' | 'stock_in' | 'stock_out' | '';

export interface SourceInfo {
  image: boolean;
  voice: boolean;
  text: boolean;
}

export interface IntentResult {
  intent: IntentType;
  productCode: string;
  productName: string;
  quantity: number | null;
  unit: string;
  supplierId?: string;
  supplierName?: string;
  warehouseId?: string;
  warehouseName?: string;
  rawText: string;
  source: SourceInfo;
  missingSlots: string[];
  needFollowUp: boolean;
  followUpQuestion: string;
  confidence?: number;
  slots?: {
    productCode?: string;
    productName?: string;
    quantity?: number | null;
    unit?: string;
    price?: number;
    purchasePrice?: number;
    salePrice?: number;
  };
}

export interface CreateProductPayload {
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

export interface LogItem {
  id: string;
  timestamp: string;
  message: string;
  type: 'info' | 'success' | 'error' | 'warning';
}

export interface ImageRecognitionResult {
  barcode: string;
  qrcode: string;
  ocrText: string[];
}

export interface VisionResult {
  barcode: string;
  qrcode: string;
  ocrTexts: string[];
  rawResults: any[];
  message: string;
}

export interface SlotData {
  productCode: string;
  productName: string;
  quantity: number | null;
  unit: string;
  supplierId?: string;
  supplierName?: string;
  warehouseId?: string;
  warehouseName?: string;
  price?: number;
  purchasePrice?: number;
  salePrice?: number;
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system' | 'confirm';
  content: string;
  timestamp: string;
  imageUrl?: string;
  confirmData?: {
    intent: IntentType;
    slots: SlotData;
  };
}

export type ImageProcessStep = 'analyzing' | 'barcode_found' | 'name_confirm' | 'product_query' | null;

export interface SessionState {
  currentIntent: IntentType;
  slots: SlotData;
  missingSlots: string[];
  needFollowUp: boolean;
  followUpQuestion: string;
  messages: ChatMessage[];
  pendingCandidates?: any[];
  // 图片处理流程状态
  imageProcessStep?: ImageProcessStep;
  queriedProduct?: ProductInfo | null;
  pendingProductName?: string;
}

export type ProcessStatus = 
  | 'idle'
  | 'recording'
  | 'asr_recognizing'
  | 'image_recognizing'
  | 'intent_recognizing'
  | 'waiting_followup'
  | 'ready_to_confirm'
  | 'submitting'
  | 'submit_success'
  | 'submit_error';

export interface ProductInfo {
  id: string;
  name: string;
  barCode: string;
  unit: string;
  price?: number;
  stock?: number;
}

export interface ImageProcessResult {
  isBarcode: boolean;
  barcode?: string;
  productName?: string;
  ocrTexts?: string[];
}

export interface ProductQueryResult {
  found: boolean;
  product?: ProductInfo;
  message: string;
}

export interface SupplierInfo {
  id: string;
  name: string;
}

export interface WarehouseInfo {
  id: string;
  name: string;
}
