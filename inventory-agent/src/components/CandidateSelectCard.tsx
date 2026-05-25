import { useState } from 'react';
import type { IntentType } from '../types';

interface ProductCandidate {
  name: string;
  purchasePrice: number;
  salePrice: number;
  barCode: string;
  similarity: number;
}

interface CandidateSelectCardProps {
  intent: IntentType;
  candidates: ProductCandidate[];
  quantity: number | null;
  onSelect: (selectedProduct: ProductCandidate, quantity: number) => void;
  onCancel: () => void;
}

export function CandidateSelectCard({
  intent,
  candidates,
  quantity,
  onSelect,
  onCancel,
}: CandidateSelectCardProps) {
  const [selectedProduct, setSelectedProduct] = useState<ProductCandidate | null>(null);
  const [editQuantity, setEditQuantity] = useState<number>(quantity || 10);

  const getIntentName = (intent: IntentType) => {
    switch (intent) {
      case 'stock_in':
        return '入库';
      case 'stock_out':
        return '出库';
      default:
        return '操作';
    }
  };

  const getIntentStyle = (intent: IntentType) => {
    switch (intent) {
      case 'stock_in':
        return 'from-green-500 to-green-600';
      case 'stock_out':
        return 'from-red-500 to-red-600';
      default:
        return 'from-gray-500 to-gray-600';
    }
  };

  const handleConfirm = () => {
    if (selectedProduct) {
      onSelect(selectedProduct, editQuantity);
    }
  };

  return (
    <div className="bg-gradient-to-br from-white to-slate-50 rounded-2xl shadow-lg border border-slate-200 overflow-hidden w-full max-w-md">
      <div className={`px-6 py-4 bg-gradient-to-r ${getIntentStyle(intent)} text-white`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
            </div>
            <div>
              <h2 className="text-lg font-semibold">选择商品</h2>
              <p className="text-white/80 text-sm">请从候选列表中选择或输入</p>
            </div>
          </div>
          <span className="px-3 py-1 bg-white/20 rounded-full text-sm font-medium">
            {getIntentName(intent)}
          </span>
        </div>
      </div>

      <div className="p-6 space-y-5">
        <div className="space-y-2">
          <label className="text-sm font-medium text-slate-600 flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
            </svg>
            商品名称
          </label>
          <select
            value={selectedProduct?.name || ''}
            onChange={(e) => {
              const product = candidates.find(c => c.name === e.target.value);
              setSelectedProduct(product || null);
            }}
            className="w-full h-12 px-4 border-2 border-slate-200 rounded-xl text-base focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all bg-white"
          >
            <option value="">请选择商品</option>
            {candidates.map((candidate) => (
              <option key={candidate.name} value={candidate.name}>
                {candidate.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-slate-600 flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 20l4-16m2 16l4-16M6 9h14M4 15h14" />
            </svg>
            数量
          </label>
          <input
            type="number"
            value={editQuantity}
            onChange={(e) => setEditQuantity(parseInt(e.target.value) || 0)}
            className="w-full h-12 px-4 border-2 border-slate-200 rounded-xl text-base focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all bg-white"
            min="1"
          />
        </div>

        {selectedProduct && (
          <div className="bg-gradient-to-r from-slate-50 to-blue-50 rounded-xl p-4 space-y-3 border border-slate-100">
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-500">入库单价</span>
              <span className="text-lg font-bold text-slate-700">
                ¥{intent === 'stock_in' ? selectedProduct.purchasePrice : selectedProduct.salePrice}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-500">商品条码</span>
              <span className="text-sm font-mono text-slate-600">{selectedProduct.barCode}</span>
            </div>
            <div className="h-px bg-slate-200" />
            <div className="flex items-center justify-between">
              <span className="text-base font-medium text-slate-600">合计金额</span>
              <span className="text-xl font-bold text-blue-600">
                ¥{(intent === 'stock_in' ? selectedProduct.purchasePrice : selectedProduct.salePrice) * editQuantity}
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="px-6 pb-6 flex gap-3">
        <button
          onClick={onCancel}
          className="flex-1 h-12 border-2 border-slate-200 text-slate-600 rounded-xl text-base font-medium hover:bg-slate-50 hover:border-slate-300 transition-all flex items-center justify-center gap-2"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
          取消
        </button>
        <button
          onClick={handleConfirm}
          disabled={!selectedProduct || editQuantity <= 0}
          className={`flex-1 h-12 bg-gradient-to-r ${getIntentStyle(intent)} text-white rounded-xl text-base font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 shadow-sm`}
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          确认{getIntentName(intent)}
        </button>
      </div>
    </div>
  );
}
