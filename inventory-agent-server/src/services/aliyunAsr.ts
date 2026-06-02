import axios from 'axios';
import FormData from 'form-data';
import Core from '@alicloud/pop-core';
import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import * as path from 'path';

const execAsync = promisify(exec);

interface AsrResult {
  success: boolean;
  text: string;
  message: string;
}

interface TokenInfo {
  token: string;
  expireTime: number;
}

let cachedToken: TokenInfo | null = null;

async function getAliyunToken(): Promise<string> {
  const now = Date.now();
  
  if (cachedToken && cachedToken.expireTime > now + 60000) {
    console.log('[Token] Using cached token, expires in:', Math.round((cachedToken.expireTime - now) / 1000), 'seconds');
    return cachedToken.token;
  }

  const accessKeyId = process.env.ALIYUN_ACCESS_KEY_ID;
  const accessKeySecret = process.env.ALIYUN_ACCESS_KEY_SECRET;

  if (!accessKeyId || !accessKeySecret) {
    throw new Error('ALIYUN_ACCESS_KEY_ID or ALIYUN_ACCESS_KEY_SECRET is not configured');
  }

  console.log('[Token] Requesting new token from Aliyun using SDK...');

  const client = new Core({
    accessKeyId: accessKeyId,
    accessKeySecret: accessKeySecret,
    endpoint: 'https://nls-meta.cn-shanghai.aliyuncs.com',
    apiVersion: '2019-02-28'
  });

  const params = {};
  const requestOption = {
    method: 'POST'
  };

  try {
    const result = await client.request('CreateToken', params, requestOption) as any;
    console.log('[Token] CreateToken result:', JSON.stringify(result, null, 2));

    const token = result?.Token?.Id || result?.Token?.id || result?.token || null;
    const expireTime = result?.Token?.ExpireTime || result?.Token?.expireTime || null;

    if (!token || !expireTime) {
      throw new Error('Token not found in response');
    }

    cachedToken = {
      token: token,
      expireTime: parseInt(expireTime) * 1000,
    };
    console.log('[Token] Token obtained successfully, expires at:', new Date(cachedToken.expireTime).toISOString());
    return cachedToken.token;
  } catch (error: any) {
    console.error('[Token] Failed to get token:', error.message);
    throw new Error('Failed to obtain Aliyun token: ' + error.message);
  }
}

async function convertAudioToWav(inputBuffer: Buffer, originalFormat: string): Promise<Buffer> {
  const tempInput = path.join('/tmp', `input_${Date.now()}.${originalFormat}`);
  const tempOutput = path.join('/tmp', `output_${Date.now()}.wav`);
  
  fs.writeFileSync(tempInput, inputBuffer);
  
  const command = `ffmpeg -i "${tempInput}" -ar 16000 -ac 1 -acodec pcm_s16le "${tempOutput}" -y`;
  
  await execAsync(command);
  
  const outputBuffer = fs.readFileSync(tempOutput);
  fs.unlinkSync(tempInput);
  fs.unlinkSync(tempOutput);
  
  return outputBuffer;
}

async function callAliyunAsr(audioBuffer: Buffer, format: string = 'wav'): Promise<string> {
  const appkey = process.env.ALIYUN_NLS_APPKEY;
  
  if (!appkey) {
    throw new Error('ALIYUN_NLS_APPKEY is not configured');
  }

  const token = await getAliyunToken();

  console.log('[ASR] Original audio size:', audioBuffer.length, 'bytes, format:', format);

  const wavBuffer = await convertAudioToWav(audioBuffer, format);
  console.log('[ASR] Converted to wav, size:', wavBuffer.length, 'bytes');

  const asrUrl = `https://nls-gateway.aliyuncs.com/stream/v1/asr?appkey=${appkey}&token=${token}&format=wav&sample_rate=16000&enable_punctuation=true&enable_inverse_text_normalization=true`;

  const form = new FormData();
  form.append('file', wavBuffer, {
    filename: 'audio.wav',
    contentType: 'audio/wav',
  });

  const headers = {
    ...form.getHeaders(),
  };
  
  console.log('[ASR] Request URL:', asrUrl);
  console.log('[ASR] Request headers:', JSON.stringify(headers));

  try {
    const response = await axios.post(asrUrl, form, {
      headers: headers,
      timeout: 30000,
    });

    console.log('[ASR] Response:', JSON.stringify(response.data));

    if (response.data && (response.data.status === 20000000 || response.data.message === 'SUCCESS')) {
      console.log('[ASR] Recognition successful:', response.data.result);
      return response.data.result || '';
    }

    throw new Error(response.data?.message || 'ASR recognition failed');
  } catch (error: any) {
    console.error('[ASR] Recognition failed:', error.message);
    console.error('[ASR] Error details:', error.response?.data);
    console.error('[ASR] Status:', error.response?.status);
    console.error('[ASR] Headers:', error.response?.headers);
    
    if (error.response?.status === 401) {
      console.log('[ASR] Token expired, clearing cache...');
      cachedToken = null;
    }
    
    throw error;
  }
}

export async function transcribeAudio(audioBuffer: Buffer, format: string = 'webm'): Promise<AsrResult> {
  const isMock = process.env.ALIYUN_ASR_MOCK === 'true';

  if (isMock) {
    console.log('[ASR] Running in MOCK mode');
    return {
      success: true,
      text: '入库5瓶农夫山泉',
      message: 'mock asr',
    };
  }

  try {
    const text = await callAliyunAsr(audioBuffer, format);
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
