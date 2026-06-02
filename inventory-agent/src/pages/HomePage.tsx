import { useRef, useState } from 'react';
import { recognizeIntent } from '../services/llm';
import { createMaterial, submitStockInOut } from '../services/erp';
import {
  processImageInput,
  type ProductMatchCandidate,
} from '../services/imageProcess';
import { queryProductByName } from '../services/material';
import { ChatPanel } from '../components/ChatPanel';
import { CandidateSelectCard } from '../components/CandidateSelectCard';
import { ProductConfirmCard } from '../components/ProductConfirmCard';
import { Toast, useToast } from '../components/Toast';
import type { ChatMessage, IntentType, ProcessStatus, SlotData } from '../types';
import { checkMissingSlots, mergeSlots } from '../utils/slotMerge';
import { isChineseProductName } from '../utils/productMatching';

type ImageFlowStep = 'analyzing' | 'barcode_confirm' | 'candidate_select' | 'name_confirm' | null;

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
  const [manualText, setManualText] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast, showToast, hideToast } = useToast();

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
    setCurrentIntent('');
    setSlots({ ...EMPTY_SLOTS });
    setMissingSlots([]);
    setNeedFollowUp(false);
    setFollowUpQuestion('');
    resetImageState();
    setStatus('idle');
    setImagePreview('');
    setImageFile(null);
    setManualText('');
  };

  const resetAll = () => {
    setMessages(createWelcomeMessages());
    resetWorkflowState();
    showToast('已清空当前会话', 'info');
  };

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

  const processTextOnlyInput = async (text: string) => {
    setStatus('intent_recognizing');
    try {
      const intentResult = await recognizeIntent({
        userText: text,
        asrText: '',
        barcode: '',
        qrcode: '',
        ocrTexts: [],
        sessionState: {
          ...slots,
          currentIntent,
        },
      });

      if (!intentResult.intent) {
        showToast('没有识别到有效操作，请重新输入。', 'warning');
        return;
      }

      const mergedSlots = mergeSlots(slots, {
        productCode: intentResult.productCode,
        productName: intentResult.productName,
        quantity: intentResult.quantity ?? undefined,
        unit: intentResult.unit,
        supplierId: intentResult.supplierId,
        supplierName: intentResult.supplierName,
        warehouseId: intentResult.warehouseId,
        warehouseName: intentResult.warehouseName,
      });

      if (intentResult.productName && !isChineseProductName(intentResult.productName)) {
        setPendingProductName(intentResult.productName);
        setPendingCandidates([]);
        setSlots(mergedSlots);
        setCurrentIntent(intentResult.intent);
        setImageProcessStep('name_confirm');
        setStatus('idle');
        addMessage(
          'assistant',
          `识别到商品名：${intentResult.productName}\n\n请改成中文商品名后再确认。`,
        );
        return;
      }

      const nextIntent: IntentType = intentResult.intent || currentIntent || 'stock_in';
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

  const handleFileSelected = async (file: File) => {
    const preview = await readFileAsDataUrl(file);
    setImagePreview(preview);
    setImageFile(file);
    addMessage('user', '已上传商品图片', preview);
    await handleImageProcess(file, manualText.trim());
    setManualText('');
  };

  const handleManualSubmit = async () => {
    const text = manualText.trim();
    if (!text && !imageFile) {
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
      addMessage('user', text);
      await processTextOnlyInput(text);
      setManualText('');
    }
  };

  const handleDrop = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const file = event.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      await handleFileSelected(file);
    }
  };

  const isThinking = status === 'image_recognizing' || status === 'intent_recognizing';
  const showConfirm = messages.some((message) => message.role === 'confirm') || missingSlots.length > 0;

  return (
    <div className="min-h-screen bg-[#F5F7FB] text-[#1F2937] flex flex-col">
      <header className="h-14 bg-gradient-to-r from-[#0052D9] to-[#1890FF] text-white px-4 flex items-center justify-between flex-shrink-0">
        <h1 className="text-lg font-semibold">智能库存助手</h1>
        <button
          onClick={resetAll}
          className="px-3 py-1.5 text-sm text-white/90 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
        >
          清空
        </button>
      </header>

      <main className="flex-1 p-4 md:p-5 flex flex-col xl:flex-row gap-4 overflow-hidden">
        <section className="flex-1 min-w-0 flex flex-col gap-4 overflow-hidden">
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
                source="image"
                onConfirm={handleProductNameConfirm}
                onCancel={() => {
                  resetImageState();
                  addMessage('assistant', '已取消本次商品名称确认。');
                }}
              />
            </div>
          )}
        </section>

        <aside className="w-full xl:w-[320px] flex-shrink-0 flex flex-col gap-4 overflow-hidden">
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
              className="hidden"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (file) {
                  await handleFileSelected(file);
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
                      识别完成后，可直接在候选框里修改商品名。
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setImageFile(null);
                        setImagePreview('');
                        resetImageState();
                      }}
                      className="mt-3 px-3 py-1.5 rounded-lg border border-[#E5E7EB] text-sm text-[#475569] hover:bg-white transition-colors"
                    >
                      移除图片
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-sm text-[#64748B] leading-6">
                  将商品图片拖到这里，或者点击“选择图片”上传。
                </div>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
            <div className="text-sm font-medium text-[#0F172A] mb-3">快捷操作</div>
            <div className="flex flex-wrap gap-2 mb-4">
              {[
                { label: '新增商品', intent: 'new_product' as IntentType },
                { label: '入库', intent: 'stock_in' as IntentType },
                { label: '出库', intent: 'stock_out' as IntentType },
              ].map((item) => (
                <button
                  key={item.label}
                  onClick={() => handleModeShortcut(item.intent)}
                  className="px-4 py-2 rounded-full border border-[#E5E7EB] text-sm text-[#334155] hover:border-[#1890FF] hover:text-[#1890FF] hover:bg-[#F8FBFF] transition-colors"
                >
                  {item.label}
                </button>
              ))}
            </div>

            <label className="block text-xs text-[#64748B] mb-2">输入商品名、数量或操作指令</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualText}
                onChange={(event) => setManualText(event.target.value)}
                placeholder="例如：入库 5 瓶 可口可乐"
                className="flex-1 rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-sm outline-none focus:border-[#1890FF]"
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    void handleManualSubmit();
                  }
                }}
              />
              <button
                onClick={() => void handleManualSubmit()}
                disabled={status === 'submitting'}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#1890FF] to-[#0052D9] text-white text-sm font-medium hover:shadow-md transition-all disabled:opacity-50"
              >
                提交
              </button>
            </div>
          </div>
        </aside>
      </main>

      <Toast message={toast.message} type={toast.type} visible={toast.visible} onClose={hideToast} />
    </div>
  );
}
