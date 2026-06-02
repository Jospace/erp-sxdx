import { useEffect, useMemo, useState } from 'react';
import { queryProductByName, type ProductInfo } from '../services/material';
import { collectSearchTerms, isChineseProductName, scoreProductMatch } from '../utils/productMatching';

interface ProductConfirmCardProps {
  productName: string;
  productCode?: string;
  source: 'barcode' | 'ocr' | 'image';
  onConfirm: (name: string) => void;
  onCancel: () => void;
}

const SOURCE_LABEL: Record<ProductConfirmCardProps['source'], string> = {
  barcode: '条码识别',
  ocr: '文字识别',
  image: '图片识别',
};

export function ProductConfirmCard({
  productName,
  productCode,
  source,
  onConfirm,
  onCancel,
}: ProductConfirmCardProps) {
  const [editedName, setEditedName] = useState(productName);
  const [erpCandidates, setErpCandidates] = useState<ProductInfo[]>([]);
  const [loadingCandidates, setLoadingCandidates] = useState(false);

  useEffect(() => {
    setEditedName(productName);
  }, [productName]);

  useEffect(() => {
    const query = editedName.trim() || productName.trim();
    const visualHint = productName.trim();

    if (!query && !visualHint) {
      setErpCandidates([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoadingCandidates(true);
      try {
        const terms = collectSearchTerms(query, visualHint);
        const resultMap = new Map<string, ProductInfo>();

        for (const term of terms) {
          const results = await queryProductByName(term);
          for (const item of results) {
            const key = item.id || item.barCode || item.name;
            if (!resultMap.has(key)) {
              resultMap.set(key, item);
            }
          }
        }

        if (cancelled) return;

        const ranked = Array.from(resultMap.values())
          .map((item) => ({
            item,
            score: scoreProductMatch(query, item.name, visualHint),
          }))
          .filter((entry) => entry.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 5)
          .map((entry) => entry.item);

        setErpCandidates(ranked);
      } catch {
        if (!cancelled) {
          setErpCandidates([]);
        }
      } finally {
        if (!cancelled) {
          setLoadingCandidates(false);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [editedName, productName]);

  const helperText = useMemo(() => {
    if (loadingCandidates) return '正在查询 ERP 推荐...';
    if (erpCandidates.length === 0) return '当前没有更接近的推荐项。你可以继续修改商品名后确认，系统会用当前名称去查询 ERP。';
    return '从下面的 ERP 商品中点选一个，或者继续修改商品名。';
  }, [erpCandidates.length, loadingCandidates]);

  const isValidName = isChineseProductName(editedName);

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-[#E8E8E8] px-5 py-4 max-w-[85%]">
      <div className="flex items-center gap-2 mb-3">
        <div className="w-6 h-6 rounded-full bg-[#1890FF] flex items-center justify-center">
          <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <span className="text-sm font-medium text-[#262626]">识别到商品</span>
        <span className="text-xs text-[#8C8C8C]">({SOURCE_LABEL[source]})</span>
      </div>

      <div className="space-y-3">
        {productCode && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-[#8C8C8C] w-16">条码：</span>
            <span className="text-sm text-[#262626] font-mono break-all">{productCode}</span>
          </div>
        )}

        <div className="flex items-center gap-2">
          <span className="text-xs text-[#8C8C8C] w-16">商品名：</span>
          <input
            type="text"
            value={editedName}
            onChange={(e) => setEditedName(e.target.value)}
            className="flex-1 px-3 py-1.5 border border-[#E8E8E8] rounded-lg text-sm focus:outline-none focus:border-[#0052D9]"
            placeholder="请输入商品名"
          />
        </div>
        <div className="text-[11px] text-[#8C8C8C] pl-16">
          可直接修改商品名，下面的 ERP 推荐会实时更新。
        </div>
        <div className="text-[11px] text-[#8C8C8C] pl-16">
          当前视觉识别：{productName}
        </div>
        <div className="text-[11px] text-[#D48806] pl-16">
          商品名请使用中文，可保留品牌英文，但必须包含中文。
        </div>

        <div className="rounded-xl border border-dashed border-[#D9E8FF] bg-[#F5FAFF] px-3 py-3">
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-medium text-[#1890FF]">ERP 推荐</div>
            <div className="text-[11px] text-[#8C8C8C]">{helperText}</div>
          </div>

          <div className="space-y-2">
            {erpCandidates.map((candidate) => (
              <button
                key={candidate.id || candidate.barCode || candidate.name}
                type="button"
                onClick={() => setEditedName(candidate.name)}
                className="w-full text-left rounded-lg bg-white border border-[#E8E8E8] px-3 py-2 hover:border-[#1890FF] hover:bg-[#F5FAFF] transition-colors"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#262626] truncate">{candidate.name}</div>
                    <div className="text-xs text-[#8C8C8C] truncate">条码：{candidate.barCode || '-'}</div>
                  </div>
                  <div className="text-[11px] text-[#1890FF] shrink-0">选用</div>
                </div>
              </button>
            ))}

            {!loadingCandidates && erpCandidates.length === 0 && (
              <div className="text-xs text-[#8C8C8C]">
                当前没有更接近的推荐项。你可以继续修改商品名后确认，系统会继续用当前名称去查询 ERP。
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex gap-2 mt-4">
        <button
          onClick={onCancel}
          className="flex-1 py-2 border border-[#E8E8E8] rounded-lg text-sm text-[#595959] hover:bg-[#FAFAFA] transition-colors"
        >
          取消
        </button>
        <button
          onClick={() => onConfirm(editedName.trim())}
          disabled={!editedName.trim() || !isValidName}
          className="flex-1 py-2 bg-gradient-to-r from-[#1890FF] to-[#0052D9] rounded-lg text-sm text-white hover:shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed"
        >
          确认
        </button>
      </div>
    </div>
  );
}

export default ProductConfirmCard;
