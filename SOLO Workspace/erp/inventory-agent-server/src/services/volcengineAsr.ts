import WebSocket from 'ws';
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

function buildHeader(messageType: number, flags: number = 0): Buffer {
  const header = Buffer.alloc(4);
  // Protocol version (4 bits) = 1
  // Header size (4 bits) = 1 (4 bytes)
  header[0] = 0x11;
  // Message type (4 bits) | Message type specific flags (4 bits)
  header[1] = (messageType << 4) | flags;
  // Message serialization method (4 bits) = 1 (JSON)
  // Message compression (4 bits) = 0 (no compression)
  header[2] = 0x10;
  // Reserved
  header[3] = 0x00;
  return header;
}

function buildFullClientRequest(payload: object): Buffer {
  const payloadBuffer = Buffer.from(JSON.stringify(payload), 'utf-8');
  const header = buildHeader(0x01); // full client request
  const payloadSize = Buffer.alloc(4);
  payloadSize.writeUInt32BE(payloadBuffer.length, 0);
  return Buffer.concat([header, payloadSize, payloadBuffer]);
}

function buildAudioRequest(audioData: Buffer, isLast: boolean = false, seq: number = 0): Buffer {
  const header = buildHeader(0x02, isLast ? 0x02 : 0x01); // audio only request
  const payloadSize = Buffer.alloc(4);
  payloadSize.writeUInt32BE(audioData.length, 0);

  if (isLast) {
    // Last packet: use negative sequence
    const seqBuffer = Buffer.alloc(4);
    seqBuffer.writeInt32BE(-seq, 0);
    return Buffer.concat([header, seqBuffer, payloadSize, audioData]);
  } else {
    const seqBuffer = Buffer.alloc(4);
    seqBuffer.writeUInt32BE(seq, 0);
    return Buffer.concat([header, seqBuffer, payloadSize, audioData]);
  }
}

async function callVolcengineAsrWebSocket(audioBuffer: Buffer): Promise<string> {
  const appId = process.env.VOLCENGINE_APP_ID;
  const accessToken = process.env.VOLCENGINE_ACCESS_TOKEN;
  const resourceId = process.env.VOLCENGINE_RESOURCE_ID;

  if (!appId || !accessToken || !resourceId) {
    throw new Error('火山引擎ASR配置不完整，请检查环境变量');
  }

  console.log('[ASR] Original audio size:', audioBuffer.length, 'bytes');

  // Convert to wav
  const wavBuffer = await convertAudioToWav(audioBuffer, 'webm');
  console.log('[ASR] Converted to wav, size:', wavBuffer.length, 'bytes');

  // WebSocket URL
  const wsUrl = 'wss://openspeech.bytedance.com/api/v3/sauc/bigmodel';
  const connectId = `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl, {
      headers: {
        'X-Api-App-Key': appId,
        'X-Api-Access-Key': accessToken,
        'X-Api-Resource-Id': resourceId,
        'X-Api-Connect-Id': connectId,
      },
      timeout: 10000,
    });

    let resultText = '';
    let isClosed = false;

    ws.on('open', () => {
      console.log('[ASR] WebSocket connected');

      // Send full client request
      const fullRequest = {
        user: {
          uid: 'user_' + Date.now(),
        },
        audio: {
          format: 'wav',
          rate: 16000,
          bits: 16,
          channel: 1,
          language: 'zh-CN',
        },
        request: {
          model_name: 'bigmodel',
          enable_itn: true,
          enable_punc: true,
          enable_ddc: false,
          result_type: 'single',
        },
      };

      const fullRequestBuffer = buildFullClientRequest(fullRequest);
      ws.send(fullRequestBuffer);
      console.log('[ASR] Sent full client request');

      // Send audio data in chunks (200ms each)
      const chunkSize = 6400; // 16000 * 2 * 0.2 = 6400 bytes for 200ms
      let offset = 0;
      let seq = 1;

      const sendChunk = () => {
        if (offset >= wavBuffer.length) {
          // Send last packet (negative sequence)
          const lastChunk = Buffer.alloc(0);
          const lastPacket = buildAudioRequest(lastChunk, true, seq);
          ws.send(lastPacket);
          console.log('[ASR] Sent last packet');
          return;
        }

        const end = Math.min(offset + chunkSize, wavBuffer.length);
        const chunk = wavBuffer.slice(offset, end);
        const audioPacket = buildAudioRequest(chunk, false, seq);
        ws.send(audioPacket);

        offset = end;
        seq++;

        // Send next chunk after 200ms
        setTimeout(sendChunk, 200);
      };

      // Start sending chunks after a short delay
      setTimeout(sendChunk, 100);
    });

    ws.on('message', (data: Buffer) => {
      try {
        // Parse response
        // Header (4 bytes) + Sequence (4 bytes) + Payload size (4 bytes) + Payload
        if (data.length < 12) return;

        const payloadSize = data.readUInt32BE(8);
        const payload = data.slice(12, 12 + payloadSize);
        const response = JSON.parse(payload.toString('utf-8'));

        console.log('[ASR] WebSocket response:', JSON.stringify(response).substring(0, 200));

        if (response.result && Array.isArray(response.result)) {
          for (const item of response.result) {
            if (item.text) {
              resultText = item.text;
            }
          }
        }

        // Check if it's the final result
        if (response.result && response.result.length > 0) {
          const lastResult = response.result[response.result.length - 1];
          if (lastResult.definite || lastResult.is_final) {
            console.log('[ASR] Final result received:', resultText);
            if (!isClosed) {
              isClosed = true;
              ws.close();
              resolve(resultText);
            }
          }
        }
      } catch (e) {
        console.error('[ASR] Error parsing response:', e);
      }
    });

    ws.on('error', (error) => {
      console.error('[ASR] WebSocket error:', error.message);
      if (!isClosed) {
        isClosed = true;
        reject(error);
      }
    });

    ws.on('close', () => {
      console.log('[ASR] WebSocket closed');
      if (!isClosed) {
        isClosed = true;
        resolve(resultText);
      }
    });

    // Timeout after 30 seconds
    setTimeout(() => {
      if (!isClosed) {
        isClosed = true;
        ws.close();
        resolve(resultText);
      }
    }, 30000);
  });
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
    const text = await callVolcengineAsrWebSocket(audioBuffer);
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
