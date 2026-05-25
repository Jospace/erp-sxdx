import { useState } from 'react';
import type { LogItem, ImageRecognitionResult, ProcessStatus } from '../types';
import { getBarcodeMockStatus } from '../utils/barcode';
import { getOcrMockStatus, getOcrMode } from '../utils/ocr';
import { getAsrMockStatus } from '../services/asr';
import { getLlmMockStatus } from '../services/llm';
import { getProductMockStatus } from '../services/product';

interface DebugPanelProps {
  logs: LogItem[];
  imageResult: ImageRecognitionResult;
  asrText: string;
  status: ProcessStatus;
  submitResult?: any;
}

export function DebugPanel({ logs, imageResult, asrText, status, submitResult }: DebugPanelProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  const getStatusText = () => {
    switch (status) {
      case 'recording':
        return '录音中';
      case 'asr_recognizing':
        return '语音识别中';
      case 'image_recognizing':
        return '图片识别中';
      case 'intent_recognizing':
        return '意图识别中';
      case 'waiting_followup':
        return '等待补充信息';
      case 'ready_to_confirm':
        return '可确认提交';
      case 'submitting':
        return '提交中';
      case 'submit_success':
        return '提交成功';
      case 'submit_error':
        return '提交失败';
      default:
        return '空闲';
    }
  };

  const MockTag = ({ isMock }: { isMock: boolean }) => (
    <span className={`text-xs px-1.5 py-0.5 rounded ${isMock ? 'bg-[#FEF3C7] text-[#92400E]' : 'bg-[#DCFCE7] text-[#166534]'}`}>
      {isMock ? 'MOCK' : 'REAL'}
    </span>
  );

  return (
    <div className="border border-[#E2E8F0] rounded-xl overflow-hidden bg-white">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center justify-between px-4 py-3 text-sm text-[#475569] hover:bg-[#F8FAFC] transition-colors"
      >
        <span className="flex items-center gap-2">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          调试信息
        </span>
        <span className="flex items-center gap-2">
          {status !== 'idle' && (
            <span className="text-xs px-2 py-0.5 bg-[#F8FAFC] rounded">
              {getStatusText()}
            </span>
          )}
          <svg
            className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </span>
      </button>

      {isExpanded && (
        <div className="border-t border-[#E2E8F0] p-4 space-y-4 text-xs">
          <div>
            <h4 className="text-[#475569] mb-2 font-medium">模块 Mock 状态</h4>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center justify-between bg-[#F8FAFC] rounded-lg px-2 py-1.5">
                <span className="text-[#64748B]">条码/二维码</span>
                <MockTag isMock={getBarcodeMockStatus()} />
              </div>
              <div className="flex items-center justify-between bg-[#F8FAFC] rounded-lg px-2 py-1.5">
                <span className="text-[#64748B]">OCR</span>
                <MockTag isMock={getOcrMockStatus()} />
              </div>
              <div className="flex items-center justify-between bg-[#F8FAFC] rounded-lg px-2 py-1.5">
                <span className="text-[#64748B]">ASR</span>
                <MockTag isMock={getAsrMockStatus()} />
              </div>
              <div className="flex items-center justify-between bg-[#F8FAFC] rounded-lg px-2 py-1.5">
                <span className="text-[#64748B]">Gemini</span>
                <MockTag isMock={getLlmMockStatus()} />
              </div>
              <div className="flex items-center justify-between bg-[#F8FAFC] rounded-lg px-2 py-1.5">
                <span className="text-[#64748B]">商品提交</span>
                <MockTag isMock={getProductMockStatus()} />
              </div>
            </div>
            {getOcrMode() === 'api' && (
              <p className="text-[#64748B] mt-2">OCR 模式: API</p>
            )}
          </div>

          <div>
            <h4 className="text-[#475569] mb-2 font-medium">语音识别 (ASR)</h4>
            <p className="text-[#0F172A] bg-[#F8FAFC] rounded-lg p-2">{asrText || '-'}</p>
          </div>

          <div>
            <h4 className="text-[#475569] mb-2 font-medium">条码/二维码识别</h4>
            <div className="grid grid-cols-2 gap-2">
              <p className="text-[#0F172A] bg-[#F8FAFC] rounded-lg p-2">
                条码: {imageResult.barcode || '-'}
              </p>
              <p className="text-[#0F172A] bg-[#F8FAFC] rounded-lg p-2">
                二维码: {imageResult.qrcode || '-'}
              </p>
            </div>
          </div>

          <div>
            <h4 className="text-[#475569] mb-2 font-medium">OCR 文字</h4>
            <p className="text-[#0F172A] bg-[#F8FAFC] rounded-lg p-2">
              {imageResult.ocrText.length > 0 ? imageResult.ocrText.join(', ') : '-'}
            </p>
          </div>

          <div>
            <h4 className="text-[#475569] mb-2 font-medium">接口返回</h4>
            <pre className="text-[#0F172A] bg-[#F8FAFC] rounded-lg p-2 overflow-x-auto whitespace-pre-wrap">
              {submitResult ? JSON.stringify(submitResult, null, 2) : '-'}
            </pre>
          </div>

          <div>
            <h4 className="text-[#475569] mb-2 font-medium">执行日志</h4>
            <div className="bg-[#F8FAFC] rounded-lg p-2 max-h-32 overflow-y-auto space-y-1">
              {logs.length === 0 ? (
                <p className="text-[#94A3B8]">暂无日志</p>
              ) : (
                logs.map((log) => (
                  <div key={log.id} className="flex gap-2">
                    <span className="text-[#94A3B8] whitespace-nowrap">{log.timestamp}</span>
                    <span className={
                      log.type === 'success' ? 'text-[#16A34A]' :
                      log.type === 'error' ? 'text-[#EF4444]' :
                      log.type === 'warning' ? 'text-[#F59E0B]' :
                      'text-[#475569]'
                    }>
                      {log.message}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
