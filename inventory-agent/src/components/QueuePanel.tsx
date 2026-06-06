import { useRef } from 'react';

interface QueueItem {
  id: string;
  file: File;
  preview: string;
}

interface QueuePanelProps {
  items: QueueItem[];
  currentItemId?: string;
  isExpanded: boolean;
  onToggle: () => void;
  onReorder: (draggedId: string, targetId: string) => void;
  onRemove: (id: string) => void;
}

export function QueuePanel({
  items,
  currentItemId,
  isExpanded,
  onToggle,
  onReorder,
  onRemove,
}: QueuePanelProps) {
  const draggedIdRef = useRef<string>('');

  const handleDragStart = (id: string) => {
    draggedIdRef.current = id;
  };

  const handleDragOver = (event: React.DragEvent) => {
    event.preventDefault();
  };

  const handleDrop = (targetId: string) => {
    const draggedId = draggedIdRef.current;
    if (draggedId && draggedId !== targetId) {
      onReorder(draggedId, targetId);
    }
    draggedIdRef.current = '';
  };

  if (items.length === 0) {
    return null;
  }

  return (
    <div className="rounded-2xl border border-[#D9E8FF] bg-[#F8FAFF] overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="w-full px-4 py-3 flex items-center justify-between text-sm text-[#2563EB] hover:bg-[#EEF4FF] transition-colors"
      >
        <span className="font-medium">
          图片队列（{items.length} 张）
        </span>
        <svg
          className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isExpanded && (
        <div className="px-3 pb-3 space-y-2 max-h-[240px] overflow-y-auto">
          {items.map((item) => (
            <div
              key={item.id}
              draggable
              onDragStart={() => handleDragStart(item.id)}
              onDragOver={handleDragOver}
              onDrop={() => handleDrop(item.id)}
              className={`flex items-center gap-3 p-2 rounded-xl bg-white border transition-colors cursor-move ${
                item.id === currentItemId
                  ? 'border-[#1890FF] bg-[#F0F7FF]'
                  : 'border-[#E5E7EB] hover:border-[#93C5FD]'
              }`}
            >
              <div className="w-2 text-[#9CA3AF] flex-shrink-0">
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M8 6a2 2 0 110-4 2 2 0 010 4zm0 7a2 2 0 110-4 2 2 0 010 4zm0 7a2 2 0 110-4 2 2 0 010 4zm8-14a2 2 0 110-4 2 2 0 010 4zm0 7a2 2 0 110-4 2 2 0 010 4zm0 7a2 2 0 110-4 2 2 0 010 4z" />
                </svg>
              </div>
              <img
                src={item.preview}
                alt={item.file.name}
                className="w-10 h-10 rounded-lg object-cover border border-[#E5E7EB] flex-shrink-0"
              />
              <div className="flex-1 min-w-0">
                <div className="text-sm text-[#0F172A] truncate">{item.file.name}</div>
                <div className="text-xs text-[#94A3B8]">
                  {item.id === currentItemId ? '处理中' : '等待中'}
                </div>
              </div>
              {item.id !== currentItemId && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemove(item.id);
                  }}
                  className="w-6 h-6 flex items-center justify-center rounded-full text-[#94A3B8] hover:text-[#EF4444] hover:bg-[#FEE2E2] transition-colors flex-shrink-0"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
