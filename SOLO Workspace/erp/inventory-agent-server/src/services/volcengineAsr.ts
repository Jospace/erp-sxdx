interface AsrResult {
  success: boolean;
  text: string;
  message: string;
}

function bufferToBase64(buffer: Buffer): string {
  return buffer.toString('base64');
}

async function callVolcASR(audioBase64: string): Promise<string> {
  const appId = process.env.VOLCENGINE_APP_ID;
  const accessToken = process.env.VOLCENGINE_ACCESS_TOKEN;
  const resourceId = process.env.VOLCENGINE_RESOURCE_ID || 'volc.bigasr.auc_turbo';

  if (!appId || !accessToken) {
    throw new Error('火山引擎ASR配置不完整，请检查环境变量 VOLCENGINE_APP_ID 和 VOLCENGINE_ACCESS_TOKEN');
  }

  const url = 'https://openspeech.bytedance.com/api/v3/auc/bigmodel/recognize/flash';

  const headers: Record<string, string> = {
    'X-Api-App-Key': appId,
    'X-Api-Access-Key': accessToken,
    'X-Api-Resource-Id': resourceId,
    'X-Api-Request-Id': crypto.randomUUID(),
    'X-Api-Sequence': '-1',
    'Content-Type': 'application/json',
  };

  const payload = {
    user: { uid: appId },
    audio: {
      data: audioBase64,
      format: 'webm',
      rate: 16000,
    },
    request: {
      model_name: 'bigmodel',
      enable_punc: true,
      enable_itn: true,
      dialect: 'mandarin',
    },
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const responseBody = await response.json() as any;

    if (!response.ok) {
      const statusCode = response.headers.get('x-api-status-code');
      const errorMsg = response.headers.get('x-api-message');
      throw new Error(`ASR请求失败: HTTP ${response.status}, 状态码: ${statusCode || 'unknown'}, 信息: ${errorMsg || responseBody?.message || JSON.stringify(responseBody)}`);
    }

    const resultText = responseBody?.result?.text;
    if (!resultText) {
      console.log('[ASR] 响应体:', JSON.stringify(responseBody));
    }

    return resultText || '';
  } catch (error: any) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') {
      throw new Error('ASR请求超时');
    }
    throw error;
  }
}

export async function transcribeAudio(audioBuffer: Buffer, format: string = 'webm'): Promise<AsrResult> {
  const isMock = process.env.VOLCENGINE_ASR_MOCK === 'true';

  if (isMock) {
    console.log('[ASR] Running in MOCK mode');
    return {
      success: true,
      text: '入库5瓶农夫山泉',
      message: 'mock asr',
    };
  }

  try {
    console.log('[ASR] Original audio size:', audioBuffer.length, 'bytes');

    const audioBase64 = bufferToBase64(audioBuffer);
    console.log('[ASR] Base64 length:', audioBase64.length);

    const text = await callVolcASR(audioBase64);
    console.log('[ASR] Recognized text:', text);

    return {
      success: true,
      text: text,
      message: '',
    };
  } catch (error: any) {
    console.error('[ASR] Error:', error.message);
    return {
      success: false,
      text: '',
      message: error.message || '语音识别失败',
    };
  }
}
