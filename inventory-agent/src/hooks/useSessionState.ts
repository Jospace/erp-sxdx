import { useState, useCallback } from 'react';
import type {
  IntentType,
  SlotData,
  SessionState,
  ChatMessage,
  IntentResult,
  ImageRecognitionResult,
  ImageProcessStep,
  ProductInfo
} from '../types';
import { mergeSlots as mergeSlotsUtil, checkMissingSlots } from '../utils/slotMerge';
import { generateFollowUpQuestion } from '../utils/followUp';

export interface UseSessionStateReturn {
  session: SessionState;
  setSession: React.Dispatch<React.SetStateAction<SessionState>>;
  processNewInput: (asrText: string, userText: string, imageResult: ImageRecognitionResult, intentResult: IntentResult) => void;
  updateSlot: (key: string, value: string | number) => void;
  updateIntent: (intent: IntentType, slots?: SlotData, missingSlots?: string[], needFollowUp?: boolean, followUpQuestion?: string) => void;
  answerFollowUp: (answer: string) => void;
  resetSession: (clearMessages?: boolean) => void;
  addMessage: (role: ChatMessage['role'], content: string, imageUrl?: string) => void;
  addConfirmMessage: (confirmData: { intent: IntentType; slots: SlotData }) => void;
  setSlotsFromLLM: (slots: SlotData, missingSlots: string[], needFollowUp: boolean, followUpQuestion: string) => void;
  updateImageProcessState: (step: ImageProcessStep, queriedProduct?: ProductInfo | null, pendingProductName?: string) => void;
}

export function useSessionState(): UseSessionStateReturn {
  const initialSlots: SlotData = {
    productCode: '',
    productName: '',
    quantity: null,
    unit: '个',
    supplierId: '',
    supplierName: '',
    warehouseId: '',
    warehouseName: '',
  };

  const [session, setSession] = useState<SessionState>({
    currentIntent: '' as IntentType,
    slots: { ...initialSlots },
    missingSlots: [],
    needFollowUp: false,
    followUpQuestion: '',
    messages: [],
    imageProcessStep: null,
    queriedProduct: null,
    pendingProductName: '',
  });

  function getTimestamp(): string {
    return new Date().toISOString();
  }

  const addMessage = useCallback((role: ChatMessage['role'], content: string, imageUrl?: string) => {
    console.log('[addMessage] called:', role, content);
    setSession(prev => {
      console.log('[addMessage] prev.messages:', prev.messages.length);
      return {
        ...prev,
        messages: [
          ...prev.messages,
          { role, content, timestamp: getTimestamp(), imageUrl }
        ]
      };
    });
  }, []);

  const addConfirmMessage = useCallback((confirmData: { intent: IntentType; slots: SlotData }) => {
    setSession(prev => {
      return {
        ...prev,
        messages: [
          ...prev.messages,
          { role: 'confirm' as const, content: '确认信息', timestamp: getTimestamp(), confirmData }
        ]
      };
    });
  }, []);

  const processNewInput = useCallback((
    _asrText: string,
    _manualText: string,
    imageResult: ImageRecognitionResult,
    intentResult: IntentResult
  ) => {
    console.log('[processNewInput] intentResult:', JSON.stringify(intentResult));
    
    setSession(prev => {
      let newIntent: IntentType = intentResult.intent || '' as IntentType;
      // 新的请求：只继承单位，商品名称和条码必须本次提供
      let newSlots: SlotData = {
        ...prev.slots,
        productCode: '',
        productName: '',
        quantity: null,
      };

      // 优先使用图片识别出的条码
      if (imageResult.barcode) {
        newSlots.productCode = imageResult.barcode;
      }

      if (intentResult.slots) {
        console.log('[processNewInput] using slots from intentResult:', intentResult.slots);
        // 只有当图片没有识别出条码时，才使用LLM返回的productCode
        if (!imageResult.barcode && intentResult.slots.productCode != null) {
          newSlots.productCode = intentResult.slots.productCode;
        }
        if (intentResult.slots.productName != null) newSlots.productName = intentResult.slots.productName;
        if (intentResult.slots.quantity != null && intentResult.slots.quantity !== undefined) {
          newSlots = { ...newSlots, quantity: intentResult.slots.quantity };
        }
        if (intentResult.slots.unit != null) newSlots.unit = intentResult.slots.unit;
      }

      // 再次确认：如果图片有条码，强制使用图片条码
      if (imageResult.barcode) {
        newSlots.productCode = imageResult.barcode;
      } else if (intentResult.productCode) {
        newSlots.productCode = intentResult.productCode;
      }

      if (intentResult.productName) {
        newSlots.productName = intentResult.productName;
      }

      if (intentResult.quantity !== null && intentResult.quantity !== undefined) {
        newSlots = { ...newSlots, quantity: intentResult.quantity };
      }

      if (intentResult.unit) {
        newSlots.unit = intentResult.unit;
      }

      if (intentResult.supplierId) {
        newSlots.supplierId = intentResult.supplierId;
      }
      if (intentResult.supplierName) {
        newSlots.supplierName = intentResult.supplierName;
      }
      if (intentResult.warehouseId) {
        newSlots.warehouseId = intentResult.warehouseId;
      }
      if (intentResult.warehouseName) {
        newSlots.warehouseName = intentResult.warehouseName;
      }

      // 兜底策略：无法识别意图时返回提示
      const validIntents = ['new_product', 'stock_in', 'stock_out', 'query_stock'];
      
      // 检查是否应该触发兜底
      const productName = intentResult.slots?.productName || intentResult.productName || '';
      const invalidProductNames = ['周杰伦', '演唱会', '电影', '机票', '火车票', '酒店', '外卖', '快递'];
      const isInvalidProduct = productName !== '' && invalidProductNames.some(name => productName.toLowerCase().includes(name.toLowerCase()));
      
      if (isInvalidProduct || !intentResult.intent || !validIntents.includes(intentResult.intent)) {
        // 不在这里添加消息，由HomePage处理
        return {
          ...prev,
          currentIntent: 'fallback' as IntentType,
        };
      }
      
      let missingSlots = newIntent ? checkMissingSlots(newIntent, newSlots) : [];
      
      // 当图片识别出条码时，不使用LLM返回的needFollowUp，而是根据实际slots重新计算
      const hasBarcodeFromImage = !!imageResult.barcode;
      const needFollowUp = hasBarcodeFromImage 
        ? (missingSlots.length > 0 && !!newIntent)
        : (intentResult.needFollowUp ?? (missingSlots.length > 0 && !!newIntent));
      const followUpQuestion = hasBarcodeFromImage && missingSlots.length === 0
        ? ''
        : (intentResult.followUpQuestion ?? '');

      // 不显示识别意图消息，直接显示表单

      return {
        ...prev,
        currentIntent: newIntent,
        slots: newSlots,
        missingSlots,
        needFollowUp,
        followUpQuestion,
      };
    });
  }, [addMessage]);

  const updateSlot = useCallback((key: string, value: string | number) => {
    setSession(prev => {
      const newSlots = mergeSlotsUtil(prev.slots, { [key]: value });
      const missingSlots = prev.currentIntent ? checkMissingSlots(prev.currentIntent, newSlots) : [];
      const needFollowUp = missingSlots.length > 0;
      const followUpQuestion = needFollowUp 
        ? generateFollowUpQuestion(prev.currentIntent, missingSlots) || ''
        : '';

      return {
        ...prev,
        slots: newSlots,
        missingSlots,
        needFollowUp,
        followUpQuestion,
      };
    });
  }, []);

  const updateIntent = useCallback((intent: IntentType, slots?: SlotData, missingSlots?: string[], needFollowUp?: boolean, followUpQuestion?: string) => {
    setSession(prev => ({
      ...prev,
      currentIntent: intent,
      slots: slots || prev.slots,
      missingSlots: missingSlots || [],
      needFollowUp: needFollowUp ?? false,
      followUpQuestion: followUpQuestion || '',
    }));
  }, []);

  const answerFollowUp = useCallback((answer: string) => {
    setSession(prev => {
      const newSlots = { ...prev.slots };
      if (prev.missingSlots.includes('productName')) {
        newSlots.productName = answer;
      } else if (prev.missingSlots.includes('productCode')) {
        newSlots.productCode = answer;
      } else if (prev.missingSlots.includes('quantity')) {
        newSlots.quantity = parseInt(answer) || null;
      } else if (prev.missingSlots.includes('unit')) {
        newSlots.unit = answer;
      } else if (!prev.slots.productCode && answer.replace(/\D/g, '').length === 13) {
        // 如果当前没有条码，且用户输入了13位数字，认为是条码
        newSlots.productCode = answer.replace(/\D/g, '');
      }

      const missingSlots = checkMissingSlots(prev.currentIntent, newSlots);
      const needFollowUp = missingSlots.length > 0;

      return {
        ...prev,
        slots: newSlots,
        missingSlots,
        needFollowUp,
      };
    });
  }, []);

  const resetSession = useCallback((clearMessages = true) => {
    setSession(prev => ({
      ...prev,
      currentIntent: '' as IntentType,
      slots: { ...initialSlots },
      missingSlots: [],
      needFollowUp: false,
      followUpQuestion: '',
      messages: clearMessages ? [] : prev.messages,
    }));
  }, []);

  const setSlotsFromLLM = useCallback((slots: SlotData, missingSlots: string[], needFollowUp: boolean, followUpQuestion: string) => {
    setSession(prev => {
      return {
        ...prev,
        slots,
        missingSlots,
        needFollowUp,
        followUpQuestion,
      };
    });
  }, []);

  const updateImageProcessState = useCallback((step: ImageProcessStep, queriedProduct?: ProductInfo | null, pendingProductName?: string) => {
    setSession(prev => ({
      ...prev,
      imageProcessStep: step,
      queriedProduct: queriedProduct !== undefined ? queriedProduct : prev.queriedProduct,
      pendingProductName: pendingProductName !== undefined ? pendingProductName : prev.pendingProductName,
    }));
  }, []);

  return {
    session,
    setSession,
    processNewInput,
    updateSlot,
    updateIntent,
    answerFollowUp,
    resetSession,
    addMessage,
    addConfirmMessage,
    setSlotsFromLLM,
    updateImageProcessState,
  };
}
