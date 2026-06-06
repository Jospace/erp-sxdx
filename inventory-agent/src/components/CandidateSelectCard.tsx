import { useEffect, useMemo, useState } from 'react';
import { queryProductByName, type ProductInfo } from '../services/material';
import {
  collectSearchTerms,
  isChineseProductName,
  rankProductInfos,
  scoreProductMatch,
} from '../utils/productMatching';
import type { ProductMatchCandidate } from '../services/imageProcess';

interface CandidateSelectCardProps {
  visualName: string;
  candidates: ProductMatchCandidate[];
  onSelect: (candidate: ProductMatchCandidate) => void;
  onConfirmName: (name: string) => void;
  onCancel: () => void;
}

function dedupeProducts(items: ProductInfo[]) {
  const map = new Map<string, ProductInfo>();
  for (const item of items) {
    const key = item.id || item.barCode || item.name;
    if (!map.has(key)) {
      map.set(key, item);
    }
  }
  return Array.from(map.values());
}

export function CandidateSelectCard({
  visualName,
  candidates,
  onSelect,
  onConfirmName,
  onCancel,
}: CandidateSelectCardProps) {
  const [draftName, setDraftName] = useState(visualName);
  const [erpCandidates, setErpCandidates] = useState<ProductInfo[]>([]);
  const [loadingErp, setLoadingErp] = useState(false);

  useEffect(() => {
    setDraftName(visualName);
  }, [visualName]);

  useEffect(() => {
    const query = draftName.trim() || visualName.trim();
    if (!query) {
      setErpCandidates([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoadingErp(true);
      try {
        const terms = collectSearchTerms(query, visualName);
        const rows: ProductInfo[] = [];

        console.log('[CandidateSelectCard] querying ERP terms:', {
          query,
          visualName,
          terms,
        });

        for (const term of terms) {
          const products = await queryProductByName(term);
          rows.push(...products);
        }

        if (cancelled) {
          return;
        }

        const ranked = rankProductInfos(query, dedupeProducts(rows), visualName).slice(0, 5);
        console.log('[CandidateSelectCard] ERP recommendation hits:', {
          query,
          visualName,
          terms,
          resultCount: ranked.length,
          names: ranked.map((item) => item.name),
        });

        setErpCandidates(ranked);
      } catch (error) {
        console.warn('[CandidateSelectCard] ERP recommendation failed:', error);
        if (!cancelled) {
          setErpCandidates([]);
        }
      } finally {
        if (!cancelled) {
          setLoadingErp(false);
        }
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [draftName, visualName]);

  const rankedVisualCandidates = useMemo(() => {
    return [...candidates]
      .map((candidate) => ({
        candidate,
        score: scoreProductMatch(draftName || visualName, candidate.name, visualName),
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
  }, [candidates, draftName, visualName]);

  const isValidName = isChineseProductName(draftName);

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-[#E8E8E8] px-5 py-4 max-w-[92%]">
      <div className="flex items-center gap-2 mb-3">
        <div className="w-6 h-6 rounded-full bg-[#1890FF] flex items-center justify-center">
          <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <div>
          <div className="text-sm font-medium text-[#262626]">请确认商品名称</div>
          <div className="text-xs text-[#8C8C8C]">视觉识别：{visualName || '未识别到清晰名称'}</div>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <span className="text-xs text-[#8C8C8C] w-16">商品名：</span>
          <input
            type="text"
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            className="flex-1 px-3 py-2 border border-[#E8E8E8] rounded-lg text-sm focus:outline-none focus:border-[#0052D9]"
            placeholder="可直接修改商品名"
          />
        </div>
        <div className="text-[11px] text-[#8C8C8C] pl-16">
          你可以直接修改这里的名称，下面的 ERP 推荐会同步刷新。
        </div>
        <div className="text-[11px] text-[#D48806] pl-16">
          商品名请使用中文，可保留品牌英文，但必须包含中文。
        </div>

        <div className="rounded-xl border border-dashed border-[#D9E8FF] bg-[#F5FAFF] px-3 py-3">
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-medium text-[#1890FF]">视觉候选</div>
            <div className="text-[11px] text-[#8C8C8C]">从图片识别结果中挑一个，或继续修改名称</div>
          </div>
          <div className="space-y-2">
            {rankedVisualCandidates.map(({ candidate, score }) => (
              <button
                key={candidate.id || candidate.barCode || candidate.name}
                type="button"
                onClick={() => {
                  setDraftName(candidate.name);
                  onSelect(candidate);
                }}
                className="w-full text-left rounded-lg bg-white border border-[#E8E8E8] px-3 py-2 hover:border-[#1890FF] hover:bg-[#F5FAFF] transition-colors"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#262626] truncate">{candidate.name}</div>
                    <div className="text-xs text-[#8C8C8C] truncate">条码：{candidate.barCode || '-'}</div>
                  </div>
                  <div className="flex flex-col items-end shrink-0">
                    <span className="text-xs text-[#1890FF] font-medium">相似度 {(score / 100).toFixed(2)}</span>
                    <span className="text-[11px] text-[#8C8C8C]">点击选用</span>
                  </div>
                </div>
              </button>
            ))}
            {rankedVisualCandidates.length === 0 && (
              <div className="text-xs text-[#8C8C8C]">没有找到更接近的视觉候选，你可以直接修改上面的名称。</div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-dashed border-[#D9E8FF] bg-[#F5FAFF] px-3 py-3">
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-medium text-[#1890FF]">ERP 推荐</div>
            <div className="text-[11px] text-[#8C8C8C]">
              {loadingErp ? '正在查询...' : '基于当前名称实时刷新'}
            </div>
          </div>
          <div className="space-y-2">
            {erpCandidates.map((candidate) => (
              <button
                key={candidate.id || candidate.barCode || candidate.name}
                type="button"
                onClick={() => setDraftName(candidate.name)}
                className="w-full text-left rounded-lg bg-white border border-[#E8E8E8] px-3 py-2 hover:border-[#1890FF] hover:bg-[#F5FAFF] transition-colors"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#262626] truncate">{candidate.name}</div>
                    <div className="text-xs text-[#8C8C8C] truncate">条码：{candidate.barCode || '-'}</div>
                  </div>
                  <div className="text-[11px] text-[#1890FF] shrink-0">
                    {(candidate.stock || 0) > 0 ? `库存 ${candidate.stock}` : '选用'}
                  </div>
                </div>
              </button>
            ))}
            {!loadingErp && erpCandidates.length === 0 && (
              <div className="text-xs text-[#8C8C8C]">当前没有更接近的 ERP 推荐，你可以继续修改商品名。</div>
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
          onClick={() => onConfirmName(draftName.trim())}
          disabled={!draftName.trim() || !isValidName}
          className="flex-1 py-2 bg-gradient-to-r from-[#1890FF] to-[#0052D9] rounded-lg text-sm text-white hover:shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed"
        >
          确认当前名称
        </button>
      </div>
    </div>
  );
}

export default CandidateSelectCard;
