import { useState } from 'react';
import type { IntentType, SlotData } from '../types';

interface ConfirmCardProps {
  intent: IntentType;
  slots: SlotData;
  onConfirm: (updatedSlots?: SlotData) => void;
  onModify: () => void;
  isSubmitting?: boolean;
  isSubmitted?: boolean;
}

export function ConfirmCard({
  intent,
  slots,
  onConfirm,
  isSubmitting,
  isSubmitted,
}: ConfirmCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editQuantity, setEditQuantity] = useState<number | null>(slots.quantity ?? null);
  const [hasSubmitted, setHasSubmitted] = useState(false);

  const isDisabled = isSubmitting || isSubmitted || hasSubmitted;

  const getIntentName = (value: IntentType) => {
    switch (value) {
      case 'new_product':
        return '新增商品';
      case 'stock_in':
        return '入库';
      case 'stock_out':
        return '出库';
      default:
        return '操作';
    }
  };

  const getIntentStyle = (value: IntentType) => {
    switch (value) {
      case 'new_product':
        return 'bg-[#2563EB]';
      case 'stock_in':
        return 'bg-[#16A34A]';
      case 'stock_out':
        return 'bg-[#EF4444]';
      default:
        return 'bg-[#475569]';
    }
  };

  const unitPrice = intent === 'stock_in' ? (slots.purchasePrice || slots.price) : (slots.salePrice || slots.price);
  const displayQuantity = isEditing ? editQuantity : (slots.quantity ?? null);
  const totalPrice = (unitPrice || 0) * (displayQuantity || 0);

  const handleEdit = () => {
    setEditQuantity(slots.quantity ?? null);
    setIsEditing(true);
  };

  const handleSave = () => {
    const updatedSlots = {
      ...slots,
      quantity: editQuantity,
    };
    setHasSubmitted(true);
    onConfirm(updatedSlots);
    setIsEditing(false);
  };

  const handleCancel = () => {
    setEditQuantity(slots.quantity ?? null);
    setIsEditing(false);
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-[#E2E8F0] overflow-hidden">
      <div className="px-5 py-4 border-b border-[#E2E8F0]">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-medium text-[#0F172A]">{isEditing ? '编辑信息' : '确认提交'}</h2>
          <span className={`${getIntentStyle(intent)} text-white px-3 py-1 rounded-full text-xs font-medium`}>
            {getIntentName(intent)}
          </span>
        </div>
      </div>

      <div className="p-5">
        <div className="bg-[#F8FAFC] rounded-xl p-4 mb-5 space-y-2">
          {slots.productCode && (
            <div className="flex justify-between py-1.5">
              <span className="text-sm text-[#64748B]">商品条码</span>
              <span className="text-sm font-medium text-[#0F172A] font-mono">{slots.productCode}</span>
            </div>
          )}
          {slots.productName && (
            <div className="flex justify-between py-1.5">
              <span className="text-sm text-[#64748B]">商品名称</span>
              <span className="text-sm font-medium text-[#0F172A]">{slots.productName}</span>
            </div>
          )}
          {displayQuantity !== null && (
            <div className="flex justify-between py-1.5">
              <span className="text-sm text-[#64748B]">
                {intent === 'new_product' ? '初始库存' : '数量'}
              </span>
              {isEditing ? (
                <input
                  type="number"
                  value={editQuantity ?? ''}
                  onChange={(e) => setEditQuantity(e.target.value ? parseInt(e.target.value, 10) : null)}
                  className="w-24 text-sm font-medium text-[#0F172A] text-right bg-white border border-[#E2E8F0] rounded px-2 py-1 focus:outline-none focus:border-[#2563EB]"
                />
              ) : (
                <span className="text-sm font-medium text-[#0F172A]">{displayQuantity}</span>
              )}
            </div>
          )}
          {slots.unit && (
            <div className="flex justify-between py-1.5">
              <span className="text-sm text-[#64748B]">单位</span>
              <span className="text-sm font-medium text-[#0F172A]">{slots.unit}</span>
            </div>
          )}
          {unitPrice !== undefined && unitPrice !== null && (
            <div className="flex justify-between py-1.5">
              <span className="text-sm text-[#64748B]">
                {intent === 'stock_in' ? '入库单价(元)' : intent === 'stock_out' ? '销售单价(元)' : '单价(元)'}
              </span>
              <span className="text-sm font-medium text-[#0F172A]">{unitPrice}</span>
            </div>
          )}
          {displayQuantity !== null && unitPrice !== undefined && unitPrice !== null && (
            <div className="flex justify-between py-1.5 border-t border-[#E2E8F0] mt-2 pt-2">
              <span className="text-sm text-[#64748B] font-medium">金额(元)</span>
              <span className="text-sm font-bold text-[#2563EB]">{totalPrice}</span>
            </div>
          )}
        </div>

        <div className="flex gap-3">
          {isEditing ? (
            <>
              <button
                onClick={handleCancel}
                disabled={isDisabled}
                className="flex-1 h-12 border border-[#E2E8F0] text-[#64748B] rounded-xl text-sm font-medium hover:bg-[#F8FAFC] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                取消
              </button>
              <button
                onClick={handleSave}
                disabled={isDisabled}
                className={`flex-1 h-12 ${getIntentStyle(intent)} text-white rounded-xl text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-colors`}
              >
                {isSubmitting ? '提交中...' : isDisabled ? '已提交' : '确认提交'}
              </button>
            </>
          ) : (
            <>
              <button
                onClick={handleEdit}
                disabled={isDisabled}
                className="flex-1 h-12 border border-[#E2E8F0] text-[#64748B] rounded-xl text-sm font-medium hover:bg-[#F8FAFC] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                修改数量
              </button>
              <button
                onClick={() => {
                  setHasSubmitted(true);
                  onConfirm(slots);
                }}
                disabled={isDisabled}
                className={`flex-1 h-12 ${getIntentStyle(intent)} text-white rounded-xl text-sm font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors`}
              >
                {isSubmitting ? '提交中...' : isDisabled ? '已提交' : '确认提交'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
