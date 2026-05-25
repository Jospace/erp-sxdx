import type { IntentType, SlotData, IntentResult, ImageRecognitionResult } from '../types';

export function mergeSlots(
  existingSlots: SlotData,
  newSlots: Partial<SlotData>
): SlotData {
  const merged: SlotData = { ...existingSlots };

  if (newSlots.productCode) {
    merged.productCode = newSlots.productCode;
  }
  if (newSlots.productName) {
    merged.productName = newSlots.productName;
  }
  if (newSlots.quantity !== undefined && newSlots.quantity !== null) {
    merged.quantity = newSlots.quantity;
  }
  if (newSlots.unit) {
    merged.unit = newSlots.unit;
  }
  if (newSlots.supplierId) {
    merged.supplierId = newSlots.supplierId;
  }
  if (newSlots.supplierName) {
    merged.supplierName = newSlots.supplierName;
  }
  if (newSlots.warehouseId) {
    merged.warehouseId = newSlots.warehouseId;
  }
  if (newSlots.warehouseName) {
    merged.warehouseName = newSlots.warehouseName;
  }

  return merged;
}

export function extractSlotsFromText(text: string): Partial<SlotData> {
  const slots: Partial<SlotData> = {};
  const quantityMatch = text.match(/(\d+)/);
  if (quantityMatch) {
    slots.quantity = parseInt(quantityMatch[1], 10);
  }

  const units = ['个', '箱', '瓶', '件', '袋', '盒', '包', '把'];
  for (const u of units) {
    if (text.includes(u)) {
      slots.unit = u;
      break;
    }
  }
  if (!slots.unit) {
    slots.unit = '个';
  }

  return slots;
}

export function getRequiredSlots(intent: IntentType): string[] {
  switch (intent) {
    case 'new_product':
      return ['productCode', 'productName', 'unit'];
    case 'stock_in':
    case 'stock_out':
      return ['productCode', 'quantity'];
    default:
      return [];
  }
}

export function checkMissingSlots(
  intent: IntentType,
  slots: SlotData
): string[] {
  if (!intent) return [];
  
  const required = getRequiredSlots(intent);
  const missing: string[] = [];

  for (const slot of required) {
    switch (slot) {
      case 'productCode':
        if (!slots.productCode) missing.push('productCode');
        break;
      case 'productName':
        if (!slots.productName) missing.push('productName');
        break;
      case 'quantity':
        if (slots.quantity === null || slots.quantity === undefined) missing.push('quantity');
        break;
      case 'unit':
        if (!slots.unit) missing.push('unit');
        break;
    }
  }

  return missing;
}

export function mergeIntentResult(
  existingSlots: SlotData,
  result: IntentResult,
  imageResult: ImageRecognitionResult
): SlotData {
  const newSlots: Partial<SlotData> = {};

  if (imageResult.barcode) {
    newSlots.productCode = imageResult.barcode;
  } else if (result.productCode) {
    newSlots.productCode = result.productCode;
  }

  if (result.productName) {
    newSlots.productName = result.productName;
  }

  if (result.quantity !== null && result.quantity !== undefined) {
    newSlots.quantity = result.quantity;
  }

  if (result.unit) {
    newSlots.unit = result.unit;
  }

  if (result.supplierId) {
    newSlots.supplierId = result.supplierId;
  }
  if (result.supplierName) {
    newSlots.supplierName = result.supplierName;
  }
  if (result.warehouseId) {
    newSlots.warehouseId = result.warehouseId;
  }
  if (result.warehouseName) {
    newSlots.warehouseName = result.warehouseName;
  }

  return mergeSlots(existingSlots, newSlots);
}
