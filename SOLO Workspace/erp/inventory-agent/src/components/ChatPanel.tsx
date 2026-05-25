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
}

export function ChatPanel({
  messages,
  currentIntent,
  slots,
  showConfirm,
  isThinking,
  status,
  onSubmitFollowUp,
  onConfirm,
  onModify,
  needFollowUp,
  followUpQuestion,
}: ChatPanelProps) {
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const followUpInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, showConfirm, needFollowUp]);

  const showWelcome = messages.length === 0;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-1 overflow-y-auto space-y-6 pt-4">
        {showWelcome && (
          <div className="px-4">
            <div className="max-w-[85%] rounded-2xl bg-white border border-[#E8E8E8] px-6 py-4 text-sm text-[#262626] shadow-sm">
              <div className="font-medium text-[#0052D9] mb-3">您好！我是智能库存助手</div>
              <div className="grid grid-cols-1 gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#E8E8E8] flex items-center justify-center text-[10px] text-[#8C8C8C]">1</span>
                  <span>上传商品图片，自动识别商品信息</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#E8E8E8] flex items-center justify-center text-[10px] text-[#8C8C8C]">2</span>
                  <span>直接说话，如"入库5个农夫山泉"</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#E8E8E8] flex items-center justify-center text-[10px] text-[#8C8C8C]">3</span>
                  <span>说"新增商品"添加新产品</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {messages
          .slice()
          .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
          .map((msg, idx) => (
          <div
            key={idx}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} items-end gap-2`}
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
                className={`max-w-[85%] rounded-2xl px-6 py-3.5 text-sm ${
                  msg.role === 'user'
                    ? 'bg-gradient-to-r from-[#1890FF] to-[#0052D9] text-white'
                    : 'bg-white border border-[#E8E8E8] text-[#262626]'
                }`}
              >
                {msg.imageUrl && msg.role === 'user' && (
                  <img src={msg.imageUrl} alt="上传的图片" className="max-w-full h-32 object-contain rounded-lg mb-2" />
                )}
                {msg.content}
              </div>
            )}
            {msg.role === 'user' && (
              <div className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center flex-shrink-0">
                <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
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
              <div className="text-sm text-[#262626] mb-3">{followUpQuestion}</div>
              <div className="flex gap-2">
                <input
                  ref={followUpInputRef}
                  type="text"
                  placeholder="请输入..."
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
            </div>
          </div>
        )}

        {isThinking && (status === 'intent_recognizing' || status === 'image_recognizing') && (
          <div className="flex justify-start items-end gap-2 px-4">
            <div className="w-10 h-10 rounded-full bg-gradient-to-r from-[#0052D9] to-[#1890FF] flex items-center justify-center flex-shrink-0 shadow-md">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            </div>
            <div className="bg-white rounded-2xl shadow-sm border border-[#E8E8E8] px-6 py-4">
              <div className="flex items-center gap-3 mb-2">
                <div className="flex gap-1">
                  <span className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
                <span className="text-sm text-[#64748B]">正在分析...</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#8C8C8C]">
                <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${status === 'image_recognizing' ? 'bg-[#1890FF] text-white' : 'bg-[#52C41A] text-white'}`}>
                  {status === 'image_recognizing' ? '...' : '✓'}
                </div>
                <span className={status === 'image_recognizing' ? 'text-[#1890FF]' : ''}>图片识别</span>
                <span className="mx-1">→</span>
                <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${status === 'intent_recognizing' ? 'bg-[#1890FF] text-white animate-pulse' : status !== 'image_recognizing' ? 'bg-[#52C41A] text-white' : 'bg-[#E8E8E8] text-[#8C8C8C]'}`}>
                  {status === 'intent_recognizing' ? '...' : (status !== 'image_recognizing' ? '✓' : '○')}
                </div>
                <span className={status === 'intent_recognizing' ? 'text-[#1890FF]' : status !== 'image_recognizing' ? '' : 'text-[#BFBFBF]'}>{status === 'intent_recognizing' ? 'LLM分析中' : 'LLM分析'}</span>
                <span className="mx-1">→</span>
                <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${['ready_to_confirm', 'submitting', 'submit_success'].includes(status || '') ? 'bg-[#52C41A] text-white' : 'bg-[#E8E8E8] text-[#8C8C8C]'}`}>
                  {['ready_to_confirm', 'submitting', 'submit_success'].includes(status || '') ? '✓' : '○'}
                </div>
                <span className={['ready_to_confirm', 'submitting', 'submit_success'].includes(status || '') ? '' : 'text-[#BFBFBF]'}>槽位提取</span>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>
    </div>
  );
}
