import type { ThirdPartyCreateProductPayload } from '../types/thirdParty';

export interface ValidationError {
  field: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
}

export function validateCreateProductPayload(
  payload: ThirdPartyCreateProductPayload
): ValidationResult {
  const errors: ValidationError[] = [];

  if (!payload.name || payload.name.trim() === '') {
    errors.push({ field: 'name', message: '商品名称不能为空' });
  }

  if (!payload.unit || payload.unit.trim() === '') {
    errors.push({ field: 'unit', message: '单位不能为空' });
  }

  if (!payload.meList || payload.meList.length === 0) {
    errors.push({ field: 'meList', message: '条码列表至少需要1项' });
  } else {
    const firstMeItem = payload.meList[0];
    if (!firstMeItem.barCode || firstMeItem.barCode.trim() === '') {
      errors.push({ field: 'meList[0].barCode', message: '条码不能为空' });
    }
  }

  if (!payload.stock || payload.stock.length === 0) {
    errors.push({ field: 'stock', message: '仓库列表不能为空' });
  } else {
    const requiredWarehouseIds = ['14', '15', '17'];
    const warehouseIds = payload.stock.map(s => s.id);
    const missingWarehouses = requiredWarehouseIds.filter(id => !warehouseIds.includes(id));
    
    if (missingWarehouses.length > 0) {
      errors.push({ 
        field: 'stock', 
        message: `缺少默认仓库: ${missingWarehouses.join(', ')}` 
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function getPayloadSummary(payload: ThirdPartyCreateProductPayload): string {
  const lines: string[] = [];
  lines.push(`商品名称: ${payload.name}`);
  lines.push(`单位: ${payload.unit}`);
  lines.push(`条码: ${payload.meList[0]?.barCode || '-'}`);
  lines.push(`仓库: ${payload.stock.map(s => s.name).join(', ')}`);
  return lines.join(' | ');
}
