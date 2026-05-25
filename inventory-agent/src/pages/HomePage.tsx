import { useState, useRef, useCallback, useEffect } from 'react';
import { speechToText } from '../services/asr';
import { analyzeImage } from '../services/vision';
import { recognizeIntent } from '../services/llm';
import { createMaterial, submitStockInOut } from '../services/erp';
import type { SlotData } from '../types';
import { Toast, useToast } from '../components/Toast';
import { useSessionState } from '../hooks/useSessionState';
import type { ImageRecognitionResult, ProcessStatus } from '../types';
import { ChatPanel } from '../components/ChatPanel';

export default function HomePage() {
  const [imagePreview, setImagePreview] = useState<string>('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [asrText, setAsrText] = useState<string>('');
  const [manualText, setManualText] = useState<string>('');
  const [imageResult, setImageResult] = useState<ImageRecognitionResult>({
    barcode: '',
    qrcode: '',
    ocrText: [],
  });
  const [status, setStatus] = useState<ProcessStatus>('idle');
  const [showUploadOptions, setShowUploadOptions] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const { toast, showToast, hideToast } = useToast();
  const {
    session,
    processNewInput,
    answerFollowUp,
    resetSession,
    addMessage,
    addConfirmMessage,
    setSlotsFromLLM,
  } = useSessionState();

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const convertBlobToBase64 = async (blobUrl: string): Promise<string> => {
    return new Promise((resolve, reject) => {
      fetch(blobUrl)
        .then(res => res.blob())
        .then(blob => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        })
        .catch(reject);
    });
  };

  const processInput = useCallback(async (asr: string, text: string, overrideImageResult?: ImageRecognitionResult) => {
    const finalImageResult = overrideImageResult || imageResult;

    setStatus('intent_recognizing');

    // 检查图片是否识别出条码
    const hasBarcodeFromImage = !!finalImageResult.barcode;

    let base64Image: string | undefined;
    // 只有当图片没有识别出条码时，才传给LLM进行视觉分析
    if (imagePreview && imagePreview.startsWith('blob:') && !hasBarcodeFromImage) {
      try {
        base64Image = await convertBlobToBase64(imagePreview);
      } catch (e) {
        console.error('Failed to convert image to base64:', e);
      }
    }

    try {
      console.log('[HomePage] Calling recognizeIntent with imageUrl:', !!base64Image, 'barcode:', finalImageResult.barcode);

      // 先检查是否应该兜底
      const invalidKeywords = ['周杰伦', '演唱会', '电影', '机票', '火车票', '酒店', '外卖', '快递'];
      if (invalidKeywords.some(k => text.toLowerCase().includes(k.toLowerCase()))) {
        setStatus('idle');
        addMessage('assistant', '抱歉，您问的问题目前无法回答。我可以帮您：\n• 新增商品 - 上传图片或语音识别添加新产品\n• 入库/出库 - 管理库存数量\n\n请告诉我您需要做什么？');
        return;
      }

      const result = await recognizeIntent({
        userText: text,
        asrText: asr,
        barcode: finalImageResult.barcode,
        qrcode: finalImageResult.qrcode,
        ocrTexts: finalImageResult.ocrText,
        imageUrl: base64Image || undefined,
        sessionState: {
          ...session.slots,
          currentIntent: session.currentIntent,
        },
      });

      const source = {
        image: !!(finalImageResult.barcode || finalImageResult.qrcode || finalImageResult.ocrText.length > 0),
        voice: !!asr,
        text: !!text,
      };
      result.source = source;

      processNewInput(asr, text, finalImageResult, result);

      // 处理无法识别的意图
      if (!result.intent || result.intent === 'fallback' || !['new_product', 'stock_in', 'stock_out', 'query_stock'].includes(result.intent)) {
        setStatus('idle');
        addMessage('assistant', '抱歉，我没有理解您的意思。我可以帮您：\n• 新增商品 - 添加新产品到系统\n• 入库 - 商品入库\n• 出库 - 商品出库\n\n请告诉我您需要做什么？');
        return;
      }

      const llmSlots = result.slots || {};
      let hasProductName = (llmSlots.productName || result.productName);
      let hasProductCode = (llmSlots.productCode || result.productCode);

      let finalQuantity = llmSlots.quantity ?? result.quantity ?? session.slots.quantity;
      const userUnit = llmSlots.unit || result.unit || '';

      if (finalQuantity === undefined || finalQuantity === null) {
        finalQuantity = 10;
      }

      if (result.intent === 'new_product') {
        const missingSlots = result.missingSlots || [];
        const hasProductCode = (llmSlots.productCode || result.productCode);
        const hasProductName = (llmSlots.productName || result.productName);
        const hasUnit = (llmSlots.unit || result.unit);

        const actualMissingSlots = missingSlots.filter((s: string) => {
          if (s === 'productCode' && hasProductCode) return false;
          if (s === 'productName' && hasProductName) return false;
          if (s === 'unit' && hasUnit) return false;
          return true;
        });

        if (actualMissingSlots.length > 0 || result.needFollowUp) {
          let question = result.followUpQuestion;
          if (!question && actualMissingSlots.length > 0) {
            const missingLabels: Record<string, string> = {
              productName: '商品名称',
              productCode: '商品条码',
              unit: '商品单位'
            };
            const missingText = actualMissingSlots.map((s: string) => missingLabels[s] || s).join('和');
            question = `请提供${missingText}`;
          }
          addMessage('assistant', question);
          setStatus('idle');
        } else {
          addConfirmMessage({
            intent: result.intent,
            slots: (result.slots || llmSlots) as SlotData,
          });
          setStatus('ready_to_confirm');
        }
      } else if (result.intent === 'stock_in' || result.intent === 'stock_out') {
        const intent = result.intent;
        let productName = llmSlots.productName || result.productName || '';
        // 本次请求明确提供的条码（图片或文字）
        let productCode = llmSlots.productCode || result.productCode || '';

        let finalUnit = userUnit || '个';

        // 新的入库/出库请求：只使用本次提供的商品信息，不继承上次的条码
        const currentSlots = {
          ...session.slots,
          productName: productName || llmSlots.productName || result.productName,
          productCode: productCode, // 只有本次明确提供了才使用，否则为空
          quantity: finalQuantity,
          unit: finalUnit,
          price: llmSlots.price || session.slots.price,
          purchasePrice: llmSlots.purchasePrice || session.slots.purchasePrice,
          salePrice: llmSlots.salePrice || session.slots.salePrice,
        };

        // 入库/出库必须要有条码，否则追问用户
        if (!productCode) {
          addMessage('assistant', `请提供"${productName || '该商品'}"的条码，您可以：\n1. 输入13位数字条码\n2. 上传商品条码图片`);
          setSlotsFromLLM(currentSlots, ['productCode'], true, '请提供商品条码');
          setStatus('idle');
          return;
        }

        if (currentSlots.productName || currentSlots.productCode) {
          addConfirmMessage({
            intent: intent,
            slots: currentSlots,
          });
          setStatus('ready_to_confirm');
        }
        return;
      }
    } catch (error) {
      showToast('意图识别失败', 'error');
      setStatus('idle');
    }
  }, [imageResult, processNewInput, showToast, imagePreview, session.currentIntent, session.slots, addMessage, addConfirmMessage, setSlotsFromLLM]);

  const handleImageUpload = async (file: File) => {
    const preview = URL.createObjectURL(file);
    setImagePreview(preview);
    setImageFile(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleImageUpload(file);
    }
    setShowUploadOptions(false);
  };

  const handleToggleRecording = async () => {
    if (status === 'recording') {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        mediaRecorderRef.current.stop();
      }
    } else {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true
        });

        let mimeType = 'audio/webm;codecs=opus';
        if (!MediaRecorder.isTypeSupported(mimeType)) {
          mimeType = 'audio/webm';
          if (!MediaRecorder.isTypeSupported(mimeType)) {
            mimeType = '';
          }
        }

        const options = mimeType ? { mimeType } : undefined;
        const mediaRecorder = new MediaRecorder(stream, options);
        mediaRecorderRef.current = mediaRecorder;
        audioChunksRef.current = [];

        mediaRecorder.ondataavailable = (event) => {
          if (event.data.size > 0) {
            audioChunksRef.current.push(event.data);
          }
        };

        mediaRecorder.onstop = async () => {
          const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
          setStatus('asr_recognizing');

          try {
            let currentImageResult = { ...imageResult };

            if (imageFile) {
              try {
                const { barcodeResult, ocrResult } = await analyzeImage(imageFile);
                currentImageResult = {
                  barcode: barcodeResult.barcode,
                  qrcode: barcodeResult.qrcode,
                  ocrText: ocrResult.texts,
                };
                setImageResult(currentImageResult);
              } catch (error) {
                console.error('Image recognition failed:', error);
              }
            }

            const text = await speechToText(audioBlob);
            setAsrText(text);

            if (text) {
              const userText = text;
              if (imagePreview) {
                addMessage('user', userText, undefined);
                addMessage('user', '[图片]', imagePreview || undefined);
              } else {
                addMessage('user', userText, undefined);
              }
              // 传入识别后的图片结果
              await processInput(text, manualText, currentImageResult);
            }

            setImageFile(null);
            setImagePreview('');
            setImageResult({ barcode: '', qrcode: '', ocrText: [] });
          } catch (error) {
            showToast('识别失败', 'error');
            setStatus('idle');
          } finally {
            stream.getTracks().forEach(track => track.stop());
          }
        };

        mediaRecorder.start();
        setStatus('recording');
      } catch (error) {
        showToast('无法访问麦克风', 'error');
      }
    }
  };

  const handleTextSubmit = async () => {
    const currentIsProcessing = status === 'asr_recognizing' || status === 'image_recognizing' || status === 'intent_recognizing' || status === 'submitting';

    if (currentIsProcessing) {
      console.log('[HomePage] Already processing, ignoring duplicate call');
      return;
    }

    console.log('[HomePage] handleTextSubmit called', { manualText, asrText, imageFile: !!imageFile });

    if (!manualText.trim() && !asrText && !imageFile) {
      showToast('请输入文字、语音或上传图片', 'warning');
      return;
    }

    const userText = manualText.trim() || asrText;

    if (imageFile && userText) {
      addMessage('user', userText, undefined);
      addMessage('user', '[图片]', imagePreview || undefined);
    } else if (imageFile) {
      addMessage('user', userText || '[图片]', imagePreview || undefined);
    } else {
      addMessage('user', userText || '[图片]', undefined);
    }

    setManualText('');

    if (imageFile) {
      console.log('[HomePage] Processing image...');
      setStatus('image_recognizing');
      try {
        const { barcodeResult, ocrResult } = await analyzeImage(imageFile);
        console.log('[HomePage] analyzeImage result:', barcodeResult, ocrResult);

        const newImageResult = {
          barcode: barcodeResult.barcode,
          qrcode: barcodeResult.qrcode,
          ocrText: ocrResult.texts,
        };

        setImageResult(newImageResult);

        setImageFile(null);
        setImagePreview('');

        await processInput(asrText, manualText, newImageResult);
        return;
      } catch (error) {
        console.error('Image recognition failed:', error);
      }
    }

    await processInput(asrText, manualText, imageResult);
  };

  const handleFollowUpSubmit = async (answer: string) => {
    // 添加用户消息
    addMessage('user', answer);

    // 更新 session 中的 slots
    answerFollowUp(answer);

    // 获取当前 session 的 slots（answerFollowUp 已经更新了 session）
    // 注意：React state 更新是异步的，我们直接计算新的 slots
    const digitsOnly = answer.replace(/\D/g, '');
    const isBarcode = digitsOnly.length === 13;

    // 构建更新后的 slots
    const updatedSlots: SlotData = {
      ...session.slots,
    };

    // 根据当前追问的类型，设置对应的 slot
    if (session.followUpQuestion.includes('商品名称') && !updatedSlots.productName) {
      updatedSlots.productName = answer;
    } else if (session.followUpQuestion.includes('条码') && !updatedSlots.productCode && isBarcode) {
      updatedSlots.productCode = digitsOnly;
    } else if (session.followUpQuestion.includes('单位') && !updatedSlots.unit) {
      updatedSlots.unit = answer;
    } else if (session.followUpQuestion.includes('数量') && updatedSlots.quantity === undefined) {
      updatedSlots.quantity = parseInt(answer) || 0;
    }

    // 如果用户输入的是13位数字，认为是条码
    if (!updatedSlots.productCode && isBarcode) {
      updatedSlots.productCode = digitsOnly;
    }

    // 检查入库/出库是否信息完整
    const isStockIntent = session.currentIntent === 'stock_in' || session.currentIntent === 'stock_out';
    const isNewProduct = session.currentIntent === 'new_product';
    const hasProductName = !!updatedSlots.productName;
    const hasProductCode = !!updatedSlots.productCode;
    const hasQuantity = updatedSlots.quantity !== undefined && updatedSlots.quantity !== null;
    const hasUnit = !!updatedSlots.unit;

    console.log('[handleFollowUpSubmit] Checking:', {
      intent: session.currentIntent,
      isStockIntent,
      isNewProduct,
      hasProductName,
      hasProductCode,
      hasQuantity,
      hasUnit,
      productCode: updatedSlots.productCode,
    });

    if (isStockIntent && hasProductName && hasProductCode && hasQuantity) {
      // 信息完整，直接调用入库/出库接口
      setStatus('submitting');

      const type = session.currentIntent === 'stock_in' ? 'in' : 'out';
      const productCode = updatedSlots.productCode || '';
      const quantity = Number(updatedSlots.quantity) || 0;
      const unit = updatedSlots.unit || '个';
      const productName = updatedSlots.productName || '';
      const unitPrice = updatedSlots.price ? String(updatedSlots.price) : undefined;

      try {
        const result = await submitStockInOut(type, productCode, quantity, unit, productName, unitPrice);
        const successMsg = session.currentIntent === 'stock_in' ? '入库成功' : '出库成功';

        if (result.success) {
          showToast(result.message || successMsg, 'success');
          addMessage('assistant', `${successMsg}！商品: ${productName}, 数量: ${quantity}${unit}`);
          resetSession(false);
        } else {
          showToast(result.message || '提交失败', 'error');
          if (result.code === 8000026) {
            if (session.currentIntent === 'stock_in') {
              addMessage('assistant', `${result.message}\n\n该商品尚未录入系统，您可以尝试说"新增商品"来添加该商品后再入库。`);
            } else {
              addMessage('assistant', `${result.message}\n\n该商品尚未录入系统，无法出库。请先新增商品。`);
            }
          } else {
            addMessage('assistant', `${result.message}`);
          }
        }
      } catch (error) {
        showToast('提交失败', 'error');
        addMessage('assistant', '提交失败，请稍后重试');
      } finally {
        setStatus('idle');
      }
    } else if (isNewProduct && hasProductName && hasProductCode && hasUnit) {
      // 新增商品信息完整，直接调用新增商品接口
      setStatus('submitting');

      const productName = updatedSlots.productName || '';
      const productCode = updatedSlots.productCode || '';
      const unit = updatedSlots.unit || '个';
      const purchasePrice = updatedSlots.price ? String(updatedSlots.price) : undefined;
      const initialStock = updatedSlots.quantity || 0;

      try {
        const erpResult = await createMaterial(productName, productCode, unit, purchasePrice, initialStock);

        if (erpResult.success) {
          const stockMsg = initialStock > 0 ? `, 初始库存: ${initialStock}${unit}` : '';
          showToast(erpResult.message || '新增商品成功', 'success');
          addMessage('assistant', `新增商品成功！商品: ${productName}, 条码: ${productCode}${stockMsg}`);
          resetSession(false);
        } else {
          showToast(erpResult.message || '新增商品失败', 'error');
          addMessage('assistant', `${erpResult.message || '新增商品失败'}`);
        }
      } catch (error) {
        showToast('新增商品失败', 'error');
        addMessage('assistant', '新增商品失败，请稍后重试');
      } finally {
        setStatus('idle');
      }
    } else if (isStockIntent && !hasProductCode) {
      // 仍然没有条码，提示用户
      addMessage('assistant', '请提供13位数字的商品条码');
    } else if (isNewProduct && !hasProductName) {
      // 仍然没有商品名称，提示用户
      addMessage('assistant', '请提供商品名称');
    } else if (isNewProduct && !hasProductCode) {
      // 仍然没有条码，提示用户
      addMessage('assistant', '请提供13位数字的商品条码');
    } else if (isNewProduct && !hasUnit) {
      // 仍然没有单位，提示用户
      addMessage('assistant', '请提供商品单位（如：个、瓶、箱）');
    }
  };

  const handleConfirm = async (overrideSlots?: SlotData) => {
    console.log('[handleConfirm] Called with overrideSlots:', JSON.stringify(overrideSlots), 'session.slots:', JSON.stringify(session.slots));
    setStatus('submitting');
    const currentSlots = overrideSlots || session.slots;
    console.log('[handleConfirm] Using currentSlots:', JSON.stringify(currentSlots));

    try {
      if (session.currentIntent === 'new_product') {
        const productName = currentSlots.productName || '';
        const productCode = currentSlots.productCode || '';
        const unit = currentSlots.unit || '个';
        const purchasePrice = currentSlots.price ? String(currentSlots.price) : undefined;
        const initialStock = currentSlots.quantity || 0;

        console.log('[handleConfirm] Calling ERP API with:', { productName, productCode, unit, purchasePrice, initialStock });

        const erpResult = await createMaterial(productName, productCode, unit, purchasePrice, initialStock);

        if (erpResult.success) {
          const stockMsg = initialStock > 0 ? `, 初始库存: ${initialStock}${unit}` : '';
          showToast(erpResult.message || '新增商品成功', 'success');
          addMessage('assistant', `新增商品成功！商品: ${productName}, 条码: ${productCode}${stockMsg}`);
          setStatus('idle');
          resetSession(false);
        } else {
          console.log('[handleConfirm] ERP API failed:', erpResult.message);
          showToast(erpResult.message || '新增商品失败', 'error');
          setStatus('idle');
        }
      } else if (session.currentIntent === 'stock_in' || session.currentIntent === 'stock_out') {
        const type = session.currentIntent === 'stock_in' ? 'in' : 'out';
        const productCode = currentSlots.productCode || '';
        const quantity = Number(currentSlots.quantity) || 0;
        const unit = currentSlots.unit || '个';
        const productName = currentSlots.productName || '';
        const unitPrice = currentSlots.price ? String(currentSlots.price) : undefined;

        const result = await submitStockInOut(type, productCode, quantity, unit, productName, unitPrice);

        const successMsg = session.currentIntent === 'stock_in' ? '入库成功' : '出库成功';

        if (result.success) {
          showToast(result.message || successMsg, 'success');
          addMessage('assistant', `${successMsg}！商品: ${productName}, 数量: ${quantity}${unit}`);
          setStatus('idle');
          resetSession(false);
        } else {
          showToast(result.message || '提交失败', 'error');

          // 判断是否是商品不存在的错误（code 8000026）
          if (result.code === 8000026) {
            if (session.currentIntent === 'stock_in') {
              addMessage('assistant', `${result.message}\n\n该商品尚未录入系统，您可以尝试说"新增商品"来添加该商品后再入库。`);
            } else {
              addMessage('assistant', `${result.message}\n\n该商品尚未录入系统，无法出库。请先新增商品。`);
            }
          } else {
            addMessage('assistant', `${result.message}`);
          }
          setStatus('idle');
        }
      }
    } catch (error) {
      showToast('提交失败', 'error');
      setStatus('submit_error');
    }
  };

  const handleModify = () => {
    setStatus('idle');
  };

  const handleClear = () => {
    setImagePreview('');
    setAsrText('');
    setManualText('');
    setImageResult({ barcode: '', qrcode: '', ocrText: [] });
    resetSession(true);
    setStatus('idle');
  };

  const isProcessing = status === 'asr_recognizing' || status === 'image_recognizing' || status === 'intent_recognizing' || status === 'submitting';

  const hasValidIntent = !!(
    (session.currentIntent === 'new_product' &&
      session.slots.productName &&
      session.slots.productCode &&
      session.slots.unit) ||
    ((session.currentIntent === 'stock_in' || session.currentIntent === 'stock_out') &&
      session.slots.productName &&
      session.slots.productCode &&
      session.slots.quantity !== undefined &&
      session.slots.quantity !== null)
  );

  const showConfirm = hasValidIntent && status === 'ready_to_confirm';

  return (
    <div className="flex flex-col min-h-screen bg-[#F5F7FA]">
      <header className="px-4 py-3 flex-shrink-0 bg-gradient-to-r from-[#0052D9] to-[#1890FF]">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold text-white">智能助手</h1>
          <div className="flex items-center gap-2">
          {session.messages.length > 0 && (
              <button
                onClick={handleClear}
                className="px-3 py-1.5 text-sm text-white/80 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
              >
                清空
              </button>
            )}
            <button
              onClick={() => setShowSettings(true)}
              className="p-1.5 text-white/80 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col w-full px-4 pb-6 overflow-hidden">
        <div className="flex-1 overflow-hidden">
          <ChatPanel
            messages={session.messages}
            currentIntent={session.currentIntent}
            slots={session.slots}
            showConfirm={showConfirm}
            isThinking={status !== 'idle' && status !== 'recording'}
            status={status}
            needFollowUp={session.needFollowUp}
            followUpQuestion={session.followUpQuestion}
            onSubmitFollowUp={handleFollowUpSubmit}
            onConfirm={handleConfirm}
            onModify={handleModify}
          />
        </div>

        <div className="flex-shrink-0 mt-4">
          <div className="flex gap-2 mb-3 flex-wrap">
            {[
              { label: '新增商品', value: '新增商品' },
              { label: '入库', value: '入库' },
              { label: '出库', value: '出库' },
            ].map((item) => (
              <button
                key={item.value}
                onClick={() => setManualText(item.value)}
                className="px-4 py-2 bg-white border border-gray-200 rounded-full text-sm text-gray-700 hover:bg-gray-50 hover:border-gray-300 transition-all shadow-sm"
              >
                {item.label}
              </button>
            ))}
          </div>

          {imagePreview && (
            <div className="relative mb-3 inline-block">
              <img
                src={imagePreview}
                alt="预览"
                className="h-12 w-12 rounded-lg object-cover border border-gray-200"
              />
              <button
                onClick={() => {
                  setImagePreview('');
                  setImageResult({ barcode: '', qrcode: '', ocrText: [] });
                }}
                className="absolute -top-1 -right-1 w-5 h-5 bg-gray-800 text-white rounded-full flex items-center justify-center text-xs hover:bg-gray-700 transition-colors"
              >
                ×
              </button>
            </div>
          )}

          <div className="relative w-full">
            <div className="flex items-center bg-gray-50 rounded-2xl p-1 w-full">
              <div className="relative">
                <button
                  onClick={() => setShowUploadOptions(!showUploadOptions)}
                  className="w-10 h-10 flex items-center justify-center rounded-xl hover:bg-gray-200 transition-colors"
                >
                  <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                  </svg>
                </button>
                {showUploadOptions && (
                  <div className="absolute left-0 bottom-full mb-2 w-40 bg-white rounded-xl shadow-lg border border-[#E8E8E8] py-2 z-10">
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleFileChange}
                      ref={fileInputRef}
                      className="hidden"
                    />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isProcessing}
                      className="w-full px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors flex items-center gap-2"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                      拍照
                    </button>
                  </div>
                )}
              </div>

              <input
                type="text"
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleTextSubmit();
                  }
                }}
                placeholder="入库10个可口可乐"
                className="flex-1 h-10 px-4 bg-transparent border-none text-sm focus:outline-none"
              />

              <div className="flex items-center gap-2">
                <button
                  onClick={handleToggleRecording}
                  disabled={isProcessing}
                  className={`w-10 h-10 flex items-center justify-center rounded-xl transition-all ${status === 'recording' ? 'bg-red-500 text-white' : status === 'asr_recognizing' ? 'bg-gray-200 text-gray-600' : 'hover:bg-gray-200 text-gray-600'}`}
                >
                  {status === 'recording' ? (
                    <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                      <rect x="6" y="6" width="12" height="12" rx="2" />
                    </svg>
                  ) : status === 'asr_recognizing' ? (
                    <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                  ) : (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                    </svg>
                  )}
                </button>

                <button
                  onClick={handleTextSubmit}
                  disabled={isProcessing || (!manualText.trim() && !asrText)}
                  className="h-10 px-5 bg-black text-white rounded-xl text-sm font-medium hover:bg-gray-900 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                >
                  对话
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      {showSettings && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowSettings(false)}>
          <div className="bg-white rounded-xl w-[90%] max-w-sm p-6" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-medium text-[#262626]">设置</h3>
              <button onClick={() => setShowSettings(false)} className="text-[#8C8C8C] hover:text-[#262626]">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm text-[#595959] mb-2">API URL</label>
                <input
                  type="text"
                  placeholder="https://api.example.com/v1"
                  className="w-full px-3 py-2 border border-[#E8E8E8] rounded-lg text-sm focus:outline-none focus:border-[#0052D9]"
                />
              </div>
              <div>
                <label className="block text-sm text-[#595959] mb-2">App ID</label>
                <input
                  type="text"
                  placeholder="请输入 App ID"
                  className="w-full px-3 py-2 border border-[#E8E8E8] rounded-lg text-sm focus:outline-none focus:border-[#0052D9]"
                />
              </div>
              <div>
                <label className="block text-sm text-[#595959] mb-2">API Key</label>
                <input
                  type="password"
                  placeholder="请输入 API Key"
                  className="w-full px-3 py-2 border border-[#E8E8E8] rounded-lg text-sm focus:outline-none focus:border-[#0052D9]"
                />
              </div>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                onClick={() => setShowSettings(false)}
                className="flex-1 py-2 border border-[#E8E8E8] rounded-lg text-sm text-[#595959] hover:bg-[#FAFAFA]"
              >
                取消
              </button>
              <button
                onClick={() => {
                  setShowSettings(false);
                  showToast('设置已保存', 'success');
                }}
                className="flex-1 py-2 bg-gradient-to-r from-[#1890FF] to-[#0052D9] rounded-lg text-sm text-white hover:shadow-md"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      <Toast
        message={toast.message}
        type={toast.type}
        visible={toast.visible}
        onClose={hideToast}
      />
    </div>
  );
}
