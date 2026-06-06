import { useRef, useState } from 'react';
import { recognizeIntent } from '../services/llm';
import { useEffect } from 'react';
import { speechToText } from '../services/asr';
import { createMaterial, submitStockInOut } from '../services/erp';
import {
  processImageInput,
  type ProductMatchCandidate,
} from '../services/imageProcess';
import { queryProductByName } from '../services/material';
import { ChatPanel } from '../components/ChatPanel';
import { CandidateSelectCard } from '../components/CandidateSelectCard';
import { ProductConfirmCard } from '../components/ProductConfirmCard';
import { QueuePanel } from '../components/QueuePanel';
import { Toast, useToast } from '../components/Toast';
import type { ChatMessage, IntentType, ProcessStatus, SlotData } from '../types';
import { checkMissingSlots, mergeSlots } from '../utils/slotMerge';
import { isChineseProductName } from '../utils/productMatching';

type ImageFlowStep = 'analyzing' | 'barcode_confirm' | 'candidate_select' | 'name_confirm' | null;

interface UploadQueueItem {
  id: string;
  file: File;
  preview: string;
}

const DEFAULT_UNIT = '个';

const EMPTY_SLOTS: SlotData = {
  productCode: '',
  productName: '',
  quantity: null,
  unit: DEFAULT_UNIT,
  supplierId: '',
  supplierName: '',
  warehouseId: '',
  warehouseName: '',
};

function createWelcomeMessages(): ChatMessage[] {
  return [
    {
      role: 'assistant',
      content: '你好，我是智能库存助手。你可以上传商品图片，或者直接输入“入库”“出库”“新增商品”。',
      timestamp: new Date().toISOString(),
    },
  ];
}

function isYesAnswer(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return ['是', 'yes', 'y', 'ok', 'true', '1', '好', '确认', '可以'].includes(normalized);
}

function extractQuantity(text: string): number | null {
  const match = text.match(/(\d+)/);
  if (!match) return null;
  const quantity = parseInt(match[1], 10);
  return Number.isFinite(quantity) && quantity > 0 ? quantity : null;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function normalizeProductName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

const TEXT_COMMAND_KEYWORDS = [
  '新增商品',
  '新建商品',
  '创建商品',
  '新增物料',
  '新建物料',
  '创建物料',
  '新增',
  '新建',
  '创建',
  '入库',
  '出库',
];

const TEXT_COMMAND_PATTERN = new RegExp(
  `(${TEXT_COMMAND_KEYWORDS.sort((left, right) => right.length - left.length).join('|')})`,
  'g',
);

function cleanTextCommand(text: string): string {
  return text
    .trim()
    .replace(/^[,，.。;；、\s]+/, '')
    .replace(/[,，.。;；、\s]+$/, '')
    .trim();
}

function getIntentLabel(intent: IntentType): string {
  if (intent === 'new_product') return '新增商品';
  if (intent === 'stock_in') return '入库';
  if (intent === 'stock_out') return '出库';
  return '';
}

function splitTextCommands(text: string): string[] {
  const normalized = text
    .replace(/\r\n/g, '\n')
    .replace(/[；;]/g, '\n')
    .trim();

  if (!normalized) return [];

  const explicitLines = normalized
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean);

  if (explicitLines.length > 1) {
    return explicitLines.flatMap((item) => splitTextCommands(item));
  }

  const matches = [...normalized.matchAll(TEXT_COMMAND_PATTERN)];
  if (matches.length <= 1) {
    return [cleanTextCommand(normalized)];
  }

  return matches
    .map((match, index) => {
      const start = match.index ?? 0;
      const end = index + 1 < matches.length ? (matches[index + 1].index ?? normalized.length) : normalized.length;
      return cleanTextCommand(normalized.slice(start, end));
    })
    .filter(Boolean);
}

const SHORTCUT_MULTI_SPLIT_PATTERN = /[\n,，、]+/;
const SHORTCUT_QUANTITY_SEGMENT_PATTERN = /(?=(?:\d+|[一二两三四五六七八九十]+)\s*(?:个|瓶|箱|包|台|件|只|条|盒|袋|桶|支|张|本|听|罐|套|双|卷|提))/g;

function splitShortcutItems(text: string): string[] {
  const normalized = text
    .replace(/\r\n/g, '\n')
    .replace(/[；;]/g, '\n')
    .replace(/\s+(和|及|与|跟)\s+/g, '\n')
    .trim();

  if (!normalized) {
    return [];
  }

  const explicitItems = normalized
    .split(SHORTCUT_MULTI_SPLIT_PATTERN)
    .map((item) => cleanTextCommand(item))
    .filter(Boolean);

  if (explicitItems.length > 1) {
    return explicitItems;
  }

  const quantitySegments = normalized
    .split(SHORTCUT_QUANTITY_SEGMENT_PATTERN)
    .map((item) => cleanTextCommand(item))
    .filter(Boolean);

  if (quantitySegments.length > 1) {
    return quantitySegments;
  }

  const whitespaceSegments = normalized
    .split(/\s+/)
    .map((item) => cleanTextCommand(item))
    .filter(Boolean);

  if (whitespaceSegments.length > 1) {
    return whitespaceSegments;
  }

  return [cleanTextCommand(normalized)];
}

function splitShortcutModeCommands(text: string, intent: IntentType): string[] {
  const intentLabel = getIntentLabel(intent);
  if (!intentLabel) {
    return [];
  }

  const normalized = text
    .replace(/\r\n/g, '\n')
    .replace(/[；;]/g, '\n')
    .trim();

  if (!normalized) {
    return [];
  }

  const explicitCommands = splitTextCommands(normalized);
  if (explicitCommands.length > 1) {
    return explicitCommands;
  }

  if (TEXT_COMMAND_PATTERN.test(normalized)) {
    TEXT_COMMAND_PATTERN.lastIndex = 0;
    return explicitCommands;
  }
  TEXT_COMMAND_PATTERN.lastIndex = 0;

  return splitShortcutItems(normalized)
    .map((item) => `${intentLabel} ${item}`.trim());
}

async function findExactProductByName(name: string) {
  const normalized = normalizeProductName(name);
  const products = await queryProductByName(normalized);
  return (
    products.find((product) => normalizeProductName(product.name) === normalized) ||
    null
  );
}

export default function HomePage() {
  const [messages, setMessages] = useState<ChatMessage[]>(createWelcomeMessages);
  const [currentIntent, setCurrentIntent] = useState<IntentType>('');
  const [slots, setSlots] = useState<SlotData>({ ...EMPTY_SLOTS });
  const [missingSlots, setMissingSlots] = useState<string[]>([]);
  const [needFollowUp, setNeedFollowUp] = useState(false);
  const [followUpQuestion, setFollowUpQuestion] = useState('');
  const [imageProcessStep, setImageProcessStep] = useState<ImageFlowStep>(null);
  const [pendingProductName, setPendingProductName] = useState('');
  const [pendingProductCode, setPendingProductCode] = useState('');
  const [pendingCandidates, setPendingCandidates] = useState<ProductMatchCandidate[]>([]);
  const [needsCreateProduct, setNeedsCreateProduct] = useState(false);
  const [status, setStatus] = useState<ProcessStatus>('idle');
  const [imagePreview, setImagePreview] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [currentImageItem, setCurrentImageItem] = useState<UploadQueueItem | null>(null);
  const [imageQueue, setImageQueue] = useState<UploadQueueItem[]>([]);
  const [isQueueExpanded, setIsQueueExpanded] = useState(true);
  const [manualText, setManualText] = useState('');
  const [textQueue, setTextQueue] = useState<string[]>([]);
  const [isVoiceRecording, setIsVoiceRecording] = useState(false);
  const [isVoiceTranscribing, setIsVoiceTranscribing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const latestSlotsRef = useRef<SlotData>({ ...EMPTY_SLOTS });
  const latestIntentRef = useRef<IntentType>('');
  const { toast, showToast, hideToast } = useToast();

  useEffect(() => {
    latestSlotsRef.current = slots;
  }, [slots]);

  useEffect(() => {
    latestIntentRef.current = currentIntent;
  }, [currentIntent]);

  const addMessage = (role: ChatMessage['role'], content: string, imageUrl?: string) => {
    setMessages((prev) => [
      ...prev,
      {
        role,
        content,
        timestamp: new Date().toISOString(),
        imageUrl,
      },
    ]);
  };

  const addConfirmMessage = (intent: IntentType, nextSlots: SlotData) => {
    setMessages((prev) => [
      ...prev,
      {
        role: 'confirm',
        content: '确认信息',
        timestamp: new Date().toISOString(),
        confirmData: {
          intent,
          slots: nextSlots,
        },
      },
    ]);
  };

  const clearCurrentImageSelection = () => {
    setImagePreview('');
    setImageFile(null);
    setCurrentImageItem(null);
  };

  const resetImageState = () => {
    setImageProcessStep(null);
    setPendingProductName('');
    setPendingProductCode('');
    setPendingCandidates([]);
    setNeedsCreateProduct(false);
    setNeedFollowUp(false);
    setFollowUpQuestion('');
  };

  const resetWorkflowState = () => {
    latestIntentRef.current = '';
    latestSlotsRef.current = { ...EMPTY_SLOTS };
    setCurrentIntent('');
    setSlots({ ...EMPTY_SLOTS });
    setMissingSlots([]);
    setNeedFollowUp(false);
    setFollowUpQuestion('');
    resetImageState();
    setStatus('idle');
    clearCurrentImageSelection();
    setManualText('');
  };

  const resetAll = () => {
    setMessages(createWelcomeMessages());
    resetWorkflowState();
    setImageQueue([]);
    setTextQueue([]);
    showToast('已清空当前会话', 'info');
  };

  const stopVoiceStream = () => {
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
  };

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      stopVoiceStream();
    };
  }, []);

  const setFollowUp = (
    nextSlots: SlotData,
    nextMissingSlots: string[],
    question: string,
    intent: IntentType = currentIntent || 'stock_in',
  ) => {
    setCurrentIntent(intent);
    setSlots(nextSlots);
    setMissingSlots(nextMissingSlots);
    setNeedFollowUp(true);
    setFollowUpQuestion(question);
  };

  const openFilePicker = () => {
    fileInputRef.current?.click();
  };

  const handleImageProcess = async (file: File, userText = '') => {
    setStatus('image_recognizing');
    resetImageState();
    try {
      const result = await processImageInput(file);
      const activeIntent: IntentType = currentIntent || 'stock_in';
      const quantityHint = extractQuantity(userText);

      if (result.isBarcode && result.barcode) {
        setPendingProductCode(result.barcode);

        if (result.foundProduct) {
          const nextSlots = mergeSlots(slots, {
            productCode: result.barcode,
            productName: result.foundProduct.name,
            quantity: quantityHint ?? undefined,
            unit: result.foundProduct.unit || DEFAULT_UNIT,
            price: result.foundProduct.price,
            purchasePrice: result.foundProduct.price,
            salePrice: result.foundProduct.price,
          });

          setSlots(nextSlots);
          setCurrentIntent(activeIntent);
          setImageProcessStep(null);
          setNeedsCreateProduct(false);
          setStatus('idle');

          if (quantityHint) {
            addConfirmMessage(activeIntent, { ...nextSlots, quantity: quantityHint });
            setStatus('ready_to_confirm');
          } else {
            setFollowUp(nextSlots, ['quantity'], 'input_quantity', activeIntent);
            addMessage('assistant', `已识别到商品：${result.foundProduct.name}，请输入入库数量。`);
          }
          return;
        }

        setSlots((prev) =>
          mergeSlots(prev, {
            productCode: result.barcode,
            quantity: quantityHint ?? undefined,
          }),
        );
        setImageProcessStep('barcode_confirm');
        setStatus('idle');
        addMessage('assistant', `已识别到条码：${result.barcode}，请确认是否正确。`);
        return;
      }

      const visualName = normalizeProductName(userText.trim() || result.productName || '');
      const candidates = result.candidates || [];

      if (candidates.length > 0) {
        setPendingProductName(visualName);
        setPendingCandidates(candidates);
        setImageProcessStep('candidate_select');
        setStatus('idle');
        addMessage(
          'assistant',
          visualName
            ? `视觉识别到：${visualName}\n\n请从候选商品中选择最终名称。`
            : '已找到相似的 ERP 商品，请从候选商品中选择最终名称。',
        );
        return;
      }

      if (visualName) {
        setPendingProductName(visualName);
        setPendingCandidates([]);
        setImageProcessStep('name_confirm');
        setStatus('idle');
        addMessage(
          'assistant',
          `视觉识别到：${visualName}\n\n请修改为中文商品名后确认。`,
        );
        return;
      }

      setStatus('idle');
      setImageProcessStep(null);
      addMessage('assistant', '未能识别出商品信息，请重拍更清晰的商品图。');
      showToast('未能识别出商品信息，请重拍更清晰的商品图。', 'warning');
    } catch (error) {
      console.error('[HomePage] image process failed:', error);
      setStatus('idle');
      setImageProcessStep(null);
      showToast('图片识别失败，请稍后重试。', 'error');
    }
  };

  const processTextOnlyInput = async (
    text: string,
    sessionOverride?: { slots: SlotData; currentIntent: IntentType },
  ) => {
    setStatus('intent_recognizing');
    const activeSlots = sessionOverride?.slots ?? latestSlotsRef.current;
    const activeIntent = sessionOverride?.currentIntent ?? latestIntentRef.current;
    try {
      const intentResult = await recognizeIntent({
        userText: text,
        asrText: '',
        barcode: '',
        qrcode: '',
        ocrTexts: [],
        sessionState: {
          ...activeSlots,
          currentIntent: activeIntent,
        },
      });

      if (!intentResult.intent) {
        showToast('没有识别到有效操作，请重新输入。', 'warning');
        return;
      }

      const mergedSlots = mergeSlots(activeSlots, {
        productCode: intentResult.productCode,
        productName: intentResult.productName,
        quantity: intentResult.quantity ?? undefined,
        unit: intentResult.unit,
        supplierId: intentResult.supplierId,
        supplierName: intentResult.supplierName,
        warehouseId: intentResult.warehouseId,
        warehouseName: intentResult.warehouseName,
      });

      const nextIntent: IntentType = intentResult.intent || activeIntent || 'stock_in';

      if (intentResult.productName && !isChineseProductName(intentResult.productName)) {
        setPendingProductName(intentResult.productName);
        setPendingCandidates([]);
        setSlots(mergedSlots);
        setCurrentIntent(nextIntent);
        setImageProcessStep('name_confirm');
        setStatus('idle');
        addMessage(
          'assistant',
          `识别到商品名：${intentResult.productName}\n\n请改成中文商品名后再确认。`,
        );
        return;
      }

      if (intentResult.productName && !intentResult.productCode) {
        setPendingProductName(intentResult.productName);
        setPendingProductCode('');
        setPendingCandidates([]);
        setSlots(mergedSlots);
        setCurrentIntent(nextIntent);
        setImageProcessStep('name_confirm');
        setStatus('idle');
        addMessage(
          'assistant',
          nextIntent === 'stock_out'
            ? `已提取到商品名：${intentResult.productName}\n\n请先确认最终出库商品名称，下面会推荐可出库的 ERP 商品。`
            : `已提取到商品名：${intentResult.productName}\n\n请先确认最终商品名称，下面会提供 ERP 推荐。`,
        );
        return;
      }

      const missing = checkMissingSlots(nextIntent, mergedSlots);

      setCurrentIntent(nextIntent);
      setSlots(mergedSlots);
      setMissingSlots(missing);
      setNeedFollowUp(missing.length > 0 || intentResult.needFollowUp);
      setFollowUpQuestion(intentResult.followUpQuestion || (missing.length > 0 ? 'input_quantity' : ''));

      if (missing.length > 0 || intentResult.needFollowUp) {
        addMessage('assistant', intentResult.followUpQuestion || '请继续补充缺失信息。');
      } else {
        addConfirmMessage(nextIntent, mergedSlots);
      }
    } catch (error) {
      console.error('[HomePage] text intent failed:', error);
      showToast('文本识别失败，请重试。', 'error');
    } finally {
      setStatus('idle');
    }
  };

  const handleCandidateSelect = (candidate: ProductMatchCandidate) => {
    const nextIntent: IntentType = currentIntent === 'stock_out' ? 'stock_out' : 'stock_in';
    const nextSlots = mergeSlots(slots, {
      productCode: candidate.barCode,
      productName: candidate.name,
      quantity: null,
      unit: candidate.unit || DEFAULT_UNIT,
      price: candidate.price,
      purchasePrice: candidate.purchasePrice,
      salePrice: candidate.salePrice,
    });

    setSlots(nextSlots);
    setCurrentIntent(nextIntent);
    setPendingCandidates([]);
    setPendingProductName(candidate.name);
    setPendingProductCode(candidate.barCode);
    setImageProcessStep(null);
    setNeedsCreateProduct(false);
    setStatus('idle');
    setFollowUp(nextSlots, ['quantity'], 'input_quantity', nextIntent);
    addMessage('assistant', `已选择商品：${candidate.name}，请输入数量。`);
  };

  const handleProductNameConfirm = async (name: string) => {
    const trimmedName = normalizeProductName(name);
    if (!trimmedName) {
      showToast('请输入商品名。', 'warning');
      return;
    }
    if (!isChineseProductName(trimmedName)) {
      showToast('商品名必须包含中文，请先修改。', 'warning');
      return;
    }

    setStatus('image_recognizing');
    try {
      let existingProduct = null;
      try {
        existingProduct = await findExactProductByName(trimmedName);
      } catch (lookupError) {
        console.warn('[HomePage] ERP exact lookup failed, continue with user-entered name:', lookupError);
      }

      const nextIntent: IntentType = currentIntent === 'stock_out' ? 'stock_out' : 'stock_in';

      if (existingProduct) {
        const nextSlots = mergeSlots(slots, {
          productCode: existingProduct.barCode || pendingProductCode || slots.productCode,
          productName: existingProduct.name,
          unit: existingProduct.unit || DEFAULT_UNIT,
          price: existingProduct.price,
          purchasePrice: existingProduct.price,
          salePrice: existingProduct.price,
        });

        setSlots(nextSlots);
        setCurrentIntent(nextIntent);
        setNeedsCreateProduct(false);
        setImageProcessStep(null);
        setPendingProductName('');
        setPendingCandidates([]);
        setPendingProductCode(existingProduct.barCode || pendingProductCode || '');

        const quantityHint = slots.quantity && slots.quantity > 0 ? slots.quantity : null;
        if (quantityHint) {
          addConfirmMessage(nextIntent, { ...nextSlots, quantity: quantityHint });
          setStatus('ready_to_confirm');
        } else {
          setFollowUp(nextSlots, ['quantity'], 'input_quantity', nextIntent);
          addMessage('assistant', '已在 ERP 中找到商品：' + existingProduct.name + '，请输入数量。');
        }
        return;
      }

      if (nextIntent === 'stock_out') {
        setStatus('idle');
        setImageProcessStep('name_confirm');
        setPendingProductName(trimmedName);
        setPendingProductCode('');
        setPendingCandidates([]);
        addMessage('assistant', `未找到可直接出库的同名商品，请从 ERP 推荐中选择相似商品，或取消本次出库。`);
        showToast('未找到同名可出库商品，请从推荐中选择或取消。', 'warning');
        return;
      }

      const nextSlots = mergeSlots(slots, {
        productName: trimmedName,
        productCode: pendingProductCode || slots.productCode,
        unit: slots.unit || DEFAULT_UNIT,
      });

      setSlots(nextSlots);
      setCurrentIntent('new_product');
      setNeedsCreateProduct(true);
      setImageProcessStep(null);
      setPendingProductName(trimmedName);
      setPendingCandidates([]);
      setFollowUp(nextSlots, ['productName'], 'is_new_product_confirm', 'new_product');
      addMessage('assistant', '未找到完全同名的 ERP 商品，将按“' + trimmedName + '”继续新建流程。是否新建该商品？');
    } catch (error) {
      console.error('[HomePage] confirm product name failed:', error);
      const fallbackSlots = mergeSlots(slots, {
        productName: trimmedName,
        productCode: pendingProductCode || slots.productCode,
        unit: slots.unit || DEFAULT_UNIT,
      });

      setSlots(fallbackSlots);
      setCurrentIntent('new_product');
      setNeedsCreateProduct(true);
      setImageProcessStep(null);
      setPendingProductName(trimmedName);
      setPendingCandidates([]);
      setFollowUp(fallbackSlots, ['productName'], 'is_new_product_confirm', 'new_product');
      addMessage('assistant', '已保留你输入的商品名：' + trimmedName + '。若 ERP 中没有完全同名商品，将继续新建流程。');
      showToast('已保留输入的商品名，继续后续流程。', 'warning');
    } finally {
      setStatus('idle');
    }
  };

  const handleFollowUpSubmit = async (answer: string) => {
    const trimmed = answer.trim();
    if (!trimmed) {
      showToast('请输入内容后再提交。', 'warning');
      return;
    }

    if (followUpQuestion === 'input_quantity') {
      const quantity = parseInt(trimmed, 10);
      if (!Number.isFinite(quantity) || quantity <= 0) {
        showToast('数量必须是大于 0 的数字。', 'warning');
        return;
      }

      const nextSlots = mergeSlots(slots, { quantity });
      setSlots(nextSlots);
      setNeedFollowUp(false);
      setFollowUpQuestion('');
      setMissingSlots([]);
      addConfirmMessage(currentIntent || 'stock_in', nextSlots);
      setStatus('ready_to_confirm');
      return;
    }

    if (followUpQuestion === 'is_new_product_confirm') {
      const productName = pendingProductName || slots.productName;
      if (!productName) {
        showToast('缺少商品名称，无法继续。', 'error');
        return;
      }

      if (!isYesAnswer(trimmed)) {
        addMessage('assistant', '已取消新建商品流程。');
        resetImageState();
        setNeedFollowUp(false);
        setFollowUpQuestion('');
        setNeedsCreateProduct(false);
        setStatus('idle');
        return;
      }

      const nextSlots = mergeSlots(slots, {
        productName,
        productCode: pendingProductCode || slots.productCode,
        unit: slots.unit || DEFAULT_UNIT,
      });

      setSlots(nextSlots);
      setCurrentIntent('new_product');
      setNeedsCreateProduct(true);
      setImageProcessStep(null);
      setPendingProductName(productName);
      setPendingProductCode(nextSlots.productCode || '');
      setStatus('idle');

      if (!nextSlots.productCode) {
        setNeedFollowUp(true);
        setFollowUpQuestion('barcode_reinput');
        setMissingSlots(['productCode']);
        addMessage('assistant', '将按“' + productName + '”新建商品，请先补充商品条码。');
        return;
      }

      if (nextSlots.quantity === null || nextSlots.quantity <= 0) {
        setNeedFollowUp(true);
        setFollowUpQuestion('input_quantity');
        setMissingSlots(['quantity']);
        addMessage('assistant', '将按“' + productName + '”新建商品，请输入初始数量。');
        return;
      }

      setNeedFollowUp(false);
      setFollowUpQuestion('');
      setMissingSlots([]);
      addConfirmMessage('new_product', nextSlots);
      setStatus('ready_to_confirm');
      addMessage('assistant', '已确认新建商品“' + productName + '”，请核对信息后提交。');
      return;
    }

    if (followUpQuestion === 'new_product_name_input') {
      await handleProductNameConfirm(trimmed);
      return;
    }

    if (followUpQuestion === 'barcode_reinput') {
      const nextSlots = mergeSlots(slots, { productCode: trimmed });
      setSlots(nextSlots);
      setPendingProductCode(trimmed);
      setCurrentIntent('new_product');
      setNeedsCreateProduct(true);
      setImageProcessStep(null);
      setMissingSlots([]);

      const productName = pendingProductName || nextSlots.productName;
      if (productName) {
        const confirmedSlots = mergeSlots(nextSlots, { productName });
        setSlots(confirmedSlots);
        setPendingProductName(productName);
        if (confirmedSlots.quantity === null || confirmedSlots.quantity <= 0) {
          setNeedFollowUp(true);
          setFollowUpQuestion('input_quantity');
          setMissingSlots(['quantity']);
          addMessage('assistant', '已记录条码，商品“' + productName + '”还需要补充数量。');
        } else {
          setNeedFollowUp(false);
          setFollowUpQuestion('');
          setMissingSlots([]);
          addConfirmMessage('new_product', confirmedSlots);
          setStatus('ready_to_confirm');
          addMessage('assistant', '条码已补充完成，请核对信息后提交。');
        }
      } else {
        setNeedFollowUp(true);
        setFollowUpQuestion('new_product_name_input');
        setMissingSlots(['productName']);
        addMessage('assistant', '请继续补充商品名称。');
      }
      return;
    }
    await processTextOnlyInput(trimmed);
  };

  const handleConfirm = async (updatedSlots?: SlotData) => {
    const finalSlots = updatedSlots ? mergeSlots(slots, updatedSlots) : slots;
    const intent = currentIntent || 'stock_in';
    const productName = finalSlots.productName.trim();
    const productCode = finalSlots.productCode.trim();
    const quantity = finalSlots.quantity ?? 0;
    const unit = finalSlots.unit || DEFAULT_UNIT;

    if (!isChineseProductName(productName)) {
      showToast('商品名必须包含中文，请先修改后再提交。', 'warning');
      return;
    }

    if (intent !== 'new_product' && !productCode) {
      showToast('缺少商品条码，请先补充。', 'warning');
      return;
    }

    if (intent === 'new_product' && quantity <= 0) {
      setNeedFollowUp(true);
      setFollowUpQuestion('input_quantity');
      setMissingSlots(['quantity']);
      addMessage('assistant', '新建商品需要填写初始数量。');
      showToast('请先填写数量。', 'warning');
      return;
    }
    if (quantity <= 0 && intent !== 'new_product') {
      showToast('请输入大于 0 的数量。', 'warning');
      return;
    }

    setStatus('submitting');
    try {
      if (intent === 'new_product' || needsCreateProduct) {
        const result = await createMaterial(productName, productCode, unit, undefined, quantity);
        if (result.success) {
          addMessage('assistant', `新建商品成功：${productName}`);
          showToast('新建商品成功', 'success');
          resetWorkflowState();
          continueNextQueuedTextCommand();
        } else {
          addMessage('assistant', `新建商品失败：${result.message || '未知错误'}`);
          showToast(result.message || '新建商品失败', 'error');
        }
        return;
      }

      const result = await submitStockInOut(
        intent === 'stock_out' ? 'out' : 'in',
        productCode,
        quantity,
        unit,
        productName,
      );

      if (result.success) {
        const actionLabel = intent === 'stock_out' ? '出库' : '入库';
        addMessage('assistant', `${actionLabel}成功：${productName}，数量 ${quantity}${unit}`);
        showToast(`${actionLabel}成功`, 'success');
        resetWorkflowState();
        continueNextQueuedTextCommand();
        return;
      }

      addMessage('assistant', `提交失败：${result.message || '未知错误'}`);
      showToast(result.message || '提交失败', 'error');
    } catch (error) {
      console.error('[HomePage] submit failed:', error);
      addMessage('assistant', '提交失败，请检查 ERP 服务是否正常。');
      showToast('提交失败，请检查 ERP 服务是否正常。', 'error');
    } finally {
      setStatus('idle');
    }
  };

  const handleBarcodeConfirm = (confirmed: boolean) => {
    if (!pendingProductCode) {
      setImageProcessStep(null);
      return;
    }

    if (!confirmed) {
      setImageProcessStep(null);
      setNeedFollowUp(true);
      setFollowUpQuestion('barcode_reinput');
      setMissingSlots(['productCode']);
      addMessage('assistant', '请重新提供条码图片，或者直接输入条码。');
      return;
    }

    const nextSlots = mergeSlots(slots, {
      productCode: pendingProductCode,
      productName: pendingProductName || slots.productName,
      unit: slots.unit || DEFAULT_UNIT,
    });

    setSlots(nextSlots);
    setImageProcessStep(null);
    setCurrentIntent('new_product');
    setNeedsCreateProduct(true);
    setNeedFollowUp(true);
    setFollowUpQuestion('new_product_name_input');
    setMissingSlots(['productName']);
    addMessage('assistant', '请补充商品中文名称后再确认。');
  };

  const handleModeShortcut = (intent: IntentType) => {
    setCurrentIntent(intent);
    setNeedFollowUp(false);
    setFollowUpQuestion('');
    setMissingSlots([]);
    addMessage('assistant', `已切换到${intent === 'new_product' ? '新增商品' : intent === 'stock_in' ? '入库' : '出库'}模式。`);
  };

  const processQueuedImage = async (item: UploadQueueItem) => {
    setCurrentImageItem(item);
    setImagePreview(item.preview);
    setImageFile(item.file);
    addMessage('user', `已上传商品图片：${item.file.name}`, item.preview);
    await handleImageProcess(item.file, manualText.trim());
    setManualText('');
  };

  const enqueueImageFiles = async (files: File[]) => {
    const imageFiles = files.filter((file) => file.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      showToast('请选择图片文件。', 'warning');
      return;
    }

    const items = await Promise.all(
      imageFiles.map(async (file, index) => ({
        id: `${Date.now()}-${index}-${file.name}`,
        file,
        preview: await readFileAsDataUrl(file),
      })),
    );

    setImageQueue((prev) => [...prev, ...items]);

    if (items.length > 1) {
      addMessage('assistant', `已接收 ${items.length} 张图片，系统会按顺序逐张确认录入。`);
      showToast(`已加入 ${items.length} 张图片，将逐张处理`, 'info');
    }
  };

  const moveQueuedImage = (draggedId: string, targetId: string) => {
    if (!draggedId || draggedId === targetId) {
      return;
    }

    setImageQueue((prev) => {
      const fromIndex = prev.findIndex((item) => item.id === draggedId);
      const toIndex = prev.findIndex((item) => item.id === targetId);
      if (fromIndex === -1 || toIndex === -1) {
        return prev;
      }

      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  };

  const removeItemFromQueue = (id: string) => {
    setImageQueue((prev) => prev.filter((item) => item.id !== id));
  };

  useEffect(() => {
    if (
      status !== 'idle' ||
      imageFile ||
      needFollowUp ||
      imageProcessStep !== null ||
      imageQueue.length === 0
    ) {
      return;
    }

    const [nextItem, ...rest] = imageQueue;
    setImageQueue(rest);
    void processQueuedImage(nextItem);
  }, [status, imageFile, needFollowUp, imageProcessStep, imageQueue]);

  const continueNextQueuedTextCommand = (overrideQueue?: string[]) => {
    const queue = overrideQueue ?? textQueue;
    if (queue.length === 0) {
      return;
    }

    const [nextCommand, ...rest] = queue;
    setTextQueue(rest);

    window.setTimeout(() => {
      addMessage('assistant', `继续处理下一条文字操作：${nextCommand}`);
      addMessage('user', nextCommand);
      void processTextOnlyInput(nextCommand, {
        slots: { ...EMPTY_SLOTS },
        currentIntent: '',
      });
    }, 0);
  };

  const handleStartVoiceInput = async () => {
    if (isVoiceRecording || isVoiceTranscribing) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('当前浏览器不支持语音输入。', 'error');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      const recorder = new MediaRecorder(stream, { mimeType });

      mediaChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          mediaChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const audioBlob = new Blob(mediaChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        mediaChunksRef.current = [];
        stopVoiceStream();
        setIsVoiceRecording(false);

        if (audioBlob.size === 0) {
          return;
        }

        try {
          setIsVoiceTranscribing(true);
          const text = (await speechToText(audioBlob)).trim();
          if (text) {
            setManualText((prev) => [prev.trim(), text].filter(Boolean).join(prev.trim() ? ' ' : ''));
            showToast('语音已转成文字，可继续编辑后提交。', 'success');
          } else {
            showToast('未识别到语音内容，请重试。', 'warning');
          }
        } catch (error: any) {
          showToast(error.message || '语音识别失败，请重试。', 'error');
        } finally {
          setIsVoiceTranscribing(false);
          mediaRecorderRef.current = null;
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsVoiceRecording(true);
      showToast('开始录音，再点一次结束录音。', 'info');
    } catch (error: any) {
      stopVoiceStream();
      setIsVoiceRecording(false);
      showToast(error.message || '无法启动录音，请检查麦克风权限。', 'error');
    }
  };

  const handleStopVoiceInput = () => {
    if (!mediaRecorderRef.current || mediaRecorderRef.current.state === 'inactive') {
      return;
    }
    mediaRecorderRef.current.stop();
  };

  const handleManualSubmit = async () => {
    if (isVoiceRecording || isVoiceTranscribing) return;
    const text = manualText.trim();
    if (!text && !imageFile && imageQueue.length === 0) {
      showToast('请先输入内容，或者上传商品图片。', 'warning');
      return;
    }

    if (needFollowUp) {
      await handleFollowUpSubmit(text);
      setManualText('');
      return;
    }

    if (imageProcessStep === 'candidate_select' || imageProcessStep === 'name_confirm') {
      if (!text) {
        showToast('请先输入或修改商品名。', 'warning');
        return;
      }
      await handleProductNameConfirm(text);
      setManualText('');
      return;
    }

    if (imageProcessStep === 'barcode_confirm') {
      await handleFollowUpSubmit(text);
      setManualText('');
      return;
    }

    if (imageFile) {
      await handleImageProcess(imageFile, text);
      setManualText('');
      return;
    }

    if (text) {
      const commands = currentIntent
        ? splitShortcutModeCommands(text, currentIntent)
        : splitTextCommands(text);
      if (commands.length > 1) {
        const [firstCommand, ...restCommands] = commands;
        setTextQueue(restCommands);
        addMessage('assistant', `已接收 ${commands.length} 条文字操作，系统会按顺序逐条确认录入。`);
        addMessage('user', firstCommand);
        await processTextOnlyInput(firstCommand);
      } else {
        addMessage('user', text);
        await processTextOnlyInput(text);
      }
      setManualText('');
    }
  };

  const handleDrop = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const files = Array.from(event.dataTransfer.files || []);
    if (files.length > 0) {
      await enqueueImageFiles(files);
    }
  };

  const isThinking = status === 'image_recognizing' || status === 'intent_recognizing';
  const showConfirm = messages.some((message) => message.role === 'confirm') || missingSlots.length > 0;
  const queuedCount = imageQueue.length + (imageFile ? 1 : 0);
  const queueItemsForDisplay = currentImageItem ? [currentImageItem, ...imageQueue] : imageQueue;

  return (
    <div className="h-screen overflow-hidden bg-[#F5F7FB] text-[#1F2937] flex flex-col">
      <header className="h-14 bg-gradient-to-r from-[#0052D9] to-[#1890FF] text-white px-4 flex items-center justify-between flex-shrink-0">
        <h1 className="text-lg font-semibold">智能库存助手</h1>
        <button
          onClick={resetAll}
          className="px-3 py-1.5 text-sm text-white/90 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
        >
          清空
        </button>
      </header>

      <main className="flex-1 min-h-0 p-4 md:p-5 flex flex-col xl:flex-row gap-4 overflow-hidden">
        <section className="flex-1 min-w-0 min-h-0 flex flex-col gap-4 overflow-y-auto pr-1">
          <div className="flex-1 min-h-[420px] rounded-2xl border border-[#E5E7EB] bg-white shadow-sm overflow-hidden">
            <ChatPanel
              messages={messages}
              currentIntent={currentIntent}
              slots={slots}
              showConfirm={showConfirm}
              isThinking={isThinking}
              status={status}
              onSubmitFollowUp={handleFollowUpSubmit}
              onConfirm={handleConfirm}
              onModify={() => {
                setNeedFollowUp(false);
                setFollowUpQuestion('');
              }}
              needFollowUp={needFollowUp}
              followUpQuestion={followUpQuestion}
              imageProcessStep={imageProcessStep}
              onBarcodeConfirm={handleBarcodeConfirm}
            />
          </div>

          {imageProcessStep === 'candidate_select' && pendingCandidates.length > 0 && (
            <div className="rounded-2xl border border-[#D9E8FF] bg-[#F8FBFF] p-4 shadow-sm">
              <CandidateSelectCard
                visualName={pendingProductName}
                candidates={pendingCandidates}
                onSelect={handleCandidateSelect}
                onConfirmName={handleProductNameConfirm}
                onCancel={() => {
                  resetImageState();
                  addMessage('assistant', '已取消本次候选选择。');
                }}
              />
            </div>
          )}

          {imageProcessStep === 'name_confirm' && pendingProductName && (
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
              <ProductConfirmCard
                productName={pendingProductName}
                productCode={pendingProductCode}
                source={imageFile ? 'image' : 'text'}
                intent={currentIntent}
                onConfirm={handleProductNameConfirm}
                onCancel={() => {
                  resetImageState();
                  addMessage('assistant', '已取消本次商品名称确认。');
                }}
              />
            </div>
          )}
        </section>

        <aside className="w-full xl:w-[320px] xl:self-start xl:sticky xl:top-0 xl:max-h-[calc(100vh-104px)] flex-shrink-0 flex flex-col gap-4 overflow-y-auto pr-1">
          <div
            className="rounded-2xl border border-dashed border-[#9EC5FF] bg-white p-4 shadow-sm"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => void handleDrop(event)}
          >
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="text-sm font-medium text-[#0F172A]">上传商品图片</div>
                <div className="text-xs text-[#64748B]">支持拖拽、拍照或本地选择</div>
              </div>
              <button
                onClick={openFilePicker}
                className="px-3 py-1.5 rounded-lg bg-[#1890FF] text-white text-sm font-medium hover:bg-[#1179D9] transition-colors"
              >
                选择图片
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={async (event) => {
                const files = Array.from(event.target.files || []);
                if (files.length > 0) {
                  await enqueueImageFiles(files);
                }
                event.target.value = '';
              }}
            />

            <div className="rounded-xl bg-[#F8FBFF] border border-[#D9E8FF] p-3">
              {imagePreview ? (
                <div className="flex items-start gap-3">
                  <img
                    src={imagePreview}
                    alt="商品预览"
                    className="h-24 w-24 rounded-xl object-cover border border-[#E5E7EB]"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-[#0F172A] truncate">
                      {imageFile?.name || '已选择图片'}
                    </div>
                    <div className="text-xs text-[#64748B] mt-1">
                      当前图片识别结束后，会自动继续处理后续队列。
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        clearCurrentImageSelection();
                        resetImageState();
                      }}
                      className="mt-3 px-3 py-1.5 rounded-lg border border-[#E5E7EB] text-sm text-[#475569] hover:bg-white transition-colors"
                    >
                      移除当前图片
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-sm text-[#64748B] leading-6">
                  将商品图片拖到这里，或者点击“选择图片”上传。
                </div>
              )}
            </div>

            {queuedCount > 1 && (
              <div className="mt-3">
                <QueuePanel
                  items={queueItemsForDisplay}
                  currentItemId={currentImageItem?.id}
                  isExpanded={isQueueExpanded}
                  onToggle={() => setIsQueueExpanded(!isQueueExpanded)}
                  onReorder={moveQueuedImage}
                  onRemove={removeItemFromQueue}
                />
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
            <div className="mb-4">
              <div className="text-sm font-semibold text-[#0F172A]">快捷操作</div>
              <div className="mt-1 text-xs text-[#64748B]">先选择业务类型，再补充商品与数量。</div>
            </div>

            <div className="grid grid-cols-3 gap-2 mb-4">
              {[
                { label: '新增商品', intent: 'new_product' as IntentType },
                { label: '入库', intent: 'stock_in' as IntentType },
                { label: '出库', intent: 'stock_out' as IntentType },
              ].map((item) => (
                <button
                  key={item.label}
                  onClick={() => handleModeShortcut(item.intent)}
                  className="min-h-[42px] rounded-2xl border border-[#DCE7F7] bg-[#F8FBFF] text-sm font-medium text-[#334155] transition-all hover:border-[#1890FF] hover:text-[#1890FF]"
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="rounded-2xl border border-[#E8EEF7] bg-[linear-gradient(180deg,#FCFDFF_0%,#F7FAFF_100%)] p-3.5">
              <div className="flex items-center justify-between gap-3">
                <label className="text-xs font-medium text-[#475569]">输入商品名、数量或操作指令</label>
                <span className="text-[11px] text-[#94A3B8]">支持语音输入</span>
              </div>

              <textarea
                value={manualText}
                onChange={(event) => setManualText(event.target.value)}
                placeholder={
                  currentIntent
                    ? `例如：${currentIntent === 'new_product' ? '可口可乐，雪碧' : '5个可口可乐，3瓶雪碧'}`
                    : '例如：入库 5 个可口可乐'
                }
                rows={3}
                className="mt-2 w-full resize-none rounded-2xl border border-[#DCE7F7] bg-white px-4 py-3 text-sm text-[#0F172A] outline-none transition-all focus:border-[#1890FF] focus:shadow-[0_0_0_4px_rgba(24,144,255,0.10)]"
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void handleManualSubmit();
                  }
                }}
              />

              <div className="mt-3 flex items-center justify-between gap-3">
                <div className="text-xs text-[#94A3B8]">
                  {isVoiceRecording
                    ? '正在录音，请说出商品和操作。'
                    : isVoiceTranscribing
                      ? '正在调用火山引擎语音识别，请稍候。'
                      : currentIntent
                        ? `当前是${getIntentLabel(currentIntent)}模式，支持用逗号或换行一次输入多个商品。`
                        : '支持直接输入或语音输入，例如“入库 5 个可口可乐”。'}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (isVoiceRecording) {
                        handleStopVoiceInput();
                      } else {
                        void handleStartVoiceInput();
                      }
                    }}
                    disabled={isVoiceTranscribing || status === 'submitting'}
                    className={`min-w-[92px] rounded-2xl border px-4 py-2.5 text-sm font-medium transition-all ${
                      isVoiceRecording
                        ? 'border-[#FCA5A5] bg-[#FEF2F2] text-[#DC2626]'
                        : 'border-[#BFDBFE] bg-[#EFF6FF] text-[#2563EB] hover:border-[#93C5FD] hover:bg-[#DBEAFE]'
                    } disabled:opacity-50`}
                  >
                    {isVoiceTranscribing ? '识别中' : isVoiceRecording ? '结束录音' : '语音输入'}
                  </button>
                  <button
                    onClick={() => void handleManualSubmit()}
                    disabled={status === 'submitting' || isVoiceRecording || isVoiceTranscribing}
                    className="min-w-[88px] rounded-2xl bg-gradient-to-r from-[#1890FF] to-[#0052D9] px-4 py-2.5 text-sm font-medium text-white shadow-[0_12px_24px_rgba(0,82,217,0.18)] transition-all hover:shadow-[0_14px_28px_rgba(0,82,217,0.22)] disabled:opacity-50"
                  >
                    提交
                  </button>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </main>

      <Toast message={toast.message} type={toast.type} visible={toast.visible} onClose={hideToast} />
    </div>
  );
}
