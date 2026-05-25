import axios from 'axios';

const ASR_API_URL = import.meta.env.VITE_ASR_API_URL || 'http://localhost:3001/api/asr/transcribe';
const ASR_MOCK = import.meta.env.VITE_ASR_MOCK === 'true';

export function getAsrMockStatus(): boolean {
  return ASR_MOCK;
}

interface AsrResponse {
  success: boolean;
  text: string;
  message: string;
}

export async function speechToText(audioBlob: Blob): Promise<string> {
  if (ASR_MOCK) {
    console.log('[ASR] Running in mock mode');
    await new Promise(resolve => setTimeout(resolve, 1000));
    const mockTexts = [
      '入库5瓶农夫山泉',
      '新增商品农夫山泉',
      '出库3个测试商品',
      '库存加10',
      '库存减5',
    ];
    return mockTexts[Math.floor(Math.random() * mockTexts.length)];
  }

  try {
    const formData = new FormData();
    const fileName = 'audio.webm';
    formData.append('audio', audioBlob, fileName);
    formData.append('format', 'webm');

    const response = await axios.post<AsrResponse>(ASR_API_URL, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 30000,
    });

    if (response.data.success) {
      console.log('[ASR] Recognition success:', response.data.text || '(无识别结果)');
      return response.data.text;
    }

    console.warn('[ASR] Recognition failed:', response.data.message);
    throw new Error(response.data.message || '语音识别失败');
  } catch (error: any) {
    console.error('[ASR] Error:', error.message);
    throw new Error(error.message || '语音识别失败');
  }
}
