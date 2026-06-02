import { useEffect, useRef } from 'react';
import type { ChatMessage, IntentType, SlotData } from '../types';
import { ConfirmCard } from './ConfirmCard';

interface ChatPanelProps {
  messages: ChatMessage[];
  currentIntent: IntentType;
  slots: SlotData;
  showConfirm: boolean;
  isThinking?: boolean;
  status?: string;
  onSubmitFollowUp: (answer: string) => void;
  onConfirm: (slots?: SlotData) => void;
  onModify: () => void;
  needFollowUp?: boolean;
  followUpQuestion?: string;
  imageProcessStep?: string | null;
  onBarcodeConfirm?: (confirmed: boolean) => void;
}

function getFollowUpLabel(followUpQuestion?: string) {
  switch (followUpQuestion) {
    case 'input_quantity':
      return '请输入入库数量：';
    case 'is_new_product_confirm':
      return '是否新建该商品？';
    case 'barcode_reinput':
      return '请重新提供商品条码：';
    case 'new_product_name_input':
      return '请输入商品名称：';
    default:
      return followUpQuestion || '';
  }
}

export function ChatPanel({
  messages,
  showConfirm,
  isThinking,
  status,
  onSubmitFollowUp,
  onConfirm,
  onModify,
  needFollowUp,
  followUpQuestion,
  imageProcessStep,
  onBarcodeConfirm,
}: ChatPanelProps) {
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const followUpInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, showConfirm, needFollowUp, imageProcessStep]);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-1 overflow-y-auto space-y-4 pt-4">
        {messages.length === 0 && (
          <div className="px-4">
            <div className="max-w-[85%] rounded-2xl bg-white border border-[#E8E8E8] px-6 py-4 text-sm text-[#262626] shadow-sm">
              <div className="font-medium text-[#0052D9] mb-3">你好，我是智能库存助手。</div>
              <div className="space-y-2 text-[#475569]">
                <div>1. 上传商品图片或条码图片。</div>
                <div>2. 也可以直接输入“入库”“出库”“新增商品”。</div>
                <div>3. 按提示补全条码、商品名和数量。</div>
              </div>
            </div>
          </div>
        )}

        {messages.map((msg, idx) => (
          <div
            key={`${msg.timestamp}-${idx}`}
            className={`flex items-end gap-2 px-4 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {(msg.role === 'assistant' || msg.role === 'confirm') && (
              <div className="w-10 h-10 rounded-full bg-gradient-to-r from-[#0052D9] to-[#1890FF] flex items-center justify-center flex-shrink-0 shadow-md">
                <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
              </div>
            )}

            {msg.role === 'confirm' && msg.confirmData ? (
              <ConfirmCard
                intent={msg.confirmData.intent}
                slots={msg.confirmData.slots}
                onConfirm={onConfirm}
                onModify={onModify}
                isSubmitting={status === 'submitting'}
              />
            ) : (
              <div
                className={`max-w-[85%] rounded-2xl px-6 py-3.5 text-sm whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-gradient-to-r from-[#1890FF] to-[#0052D9] text-white'
                    : 'bg-white border border-[#E8E8E8] text-[#262626]'
                }`}
              >
                {msg.imageUrl && msg.role === 'user' && (
                  <img src={msg.imageUrl} alt="上传图片" className="max-w-full h-32 object-contain rounded-lg mb-2" />
                )}
                {msg.content}
              </div>
            )}
          </div>
        ))}

        {needFollowUp && followUpQuestion && (
          <div className="flex justify-start items-end gap-2 px-4">
            <div className="w-10 h-10 rounded-full bg-gradient-to-r from-[#0052D9] to-[#1890FF] flex items-center justify-center flex-shrink-0 shadow-md">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            </div>
            <div className="bg-white rounded-2xl shadow-sm border border-[#E8E8E8] px-6 py-4 max-w-[85%]">
              <div className="text-sm text-[#262626] mb-3">{getFollowUpLabel(followUpQuestion)}</div>

              {followUpQuestion === 'is_new_product_confirm' ? (
                <div className="flex gap-3">
                  <button
                    onClick={() => onSubmitFollowUp('是')}
                    className="flex-1 px-4 py-2.5 bg-gradient-to-r from-[#52C41A] to-[#73D13D] text-white rounded-xl text-sm font-medium hover:shadow-md transition-all"
                  >
                    是
                  </button>
                  <button
                    onClick={() => onSubmitFollowUp('否')}
                    className="flex-1 px-4 py-2.5 bg-gradient-to-r from-[#FF4D4F] to-[#FF7875] text-white rounded-xl text-sm font-medium hover:shadow-md transition-all"
                  >
                    否
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    ref={followUpInputRef}
                    type="text"
                    placeholder={followUpQuestion === 'input_quantity' ? '请输入数量...' : '请输入内容...'}
                    className="flex-1 px-3 py-2 border border-[#E8E8E8] rounded-lg text-sm focus:outline-none focus:border-[#0052D9]"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && followUpInputRef.current?.value.trim()) {
                        onSubmitFollowUp(followUpInputRef.current.value.trim());
                        followUpInputRef.current.value = '';
                      }
                    }}
                  />
                  <button
                    onClick={() => {
                      if (followUpInputRef.current?.value.trim()) {
                        onSubmitFollowUp(followUpInputRef.current.value.trim());
                        followUpInputRef.current.value = '';
                      }
                    }}
                    className="px-4 py-2 bg-gradient-to-r from-[#1890FF] to-[#0052D9] text-white rounded-lg text-sm hover:shadow-md transition-all"
                  >
                    提交
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {imageProcessStep === 'barcode_confirm' && onBarcodeConfirm && (
          <div className="flex justify-start items-end gap-2 px-4">
            <div className="w-10 h-10 rounded-full bg-gradient-to-r from-[#0052D9] to-[#1890FF] flex items-center justify-center flex-shrink-0 shadow-md">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            </div>
            <div className="bg-white rounded-2xl shadow-sm border border-[#E8E8E8] px-6 py-4 max-w-[85%]">
              <div className="text-sm text-[#262626] mb-3">条码是否正确？</div>
              <div className="flex gap-3">
                <button
                  onClick={() => onBarcodeConfirm(true)}
                  className="flex-1 px-4 py-2.5 bg-gradient-to-r from-[#52C41A] to-[#73D13D] text-white rounded-xl text-sm font-medium hover:shadow-md transition-all"
                >
                  是
                </button>
                <button
                  onClick={() => onBarcodeConfirm(false)}
                  className="flex-1 px-4 py-2.5 bg-gradient-to-r from-[#FF4D4F] to-[#FF7875] text-white rounded-xl text-sm font-medium hover:shadow-md transition-all"
                >
                  否
                </button>
              </div>
            </div>
          </div>
        )}

        {isThinking && (status === 'intent_recognizing' || status === 'image_recognizing') && (
          <div className="px-4">
            <div className="bg-white rounded-2xl shadow-sm border border-[#E8E8E8] px-6 py-4 text-sm text-[#64748B]">
              正在分析，请稍候...
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>
    </div>
  );
}
