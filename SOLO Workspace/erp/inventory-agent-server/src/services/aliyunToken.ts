import crypto from 'crypto';
import https from 'https';

interface TokenInfo {
  token: string;
  expireTime: number;
}

let cachedToken: TokenInfo | null = null;

const TOKEN_HOST = 'nls-gateway.aliyuncs.com';
const TOKEN_PATH = '/';

interface AliyunTokenResponse {
  Token?: {
    Id: string;
    ExpireTime: string;
  };
  Message?: string;
  Code?: string;
}

export async function getAliyunToken(): Promise<string> {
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

  console.log('[Token] Requesting new token from Aliyun...');

  return new Promise((resolve, reject) => {
    const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const params = {
      Action: 'CreateToken',
      Version: '2019-02-28',
      Format: 'JSON',
      AccessKeyId: accessKeyId,
      SignatureMethod: 'HMAC-SHA1',
      Timestamp: timestamp,
      SignatureVersion: '1.0',
      SignatureNonce: Math.random().toString(36).substring(2),
    };

    const sortedParams = Object.keys(params).sort().map(key => `${key}=${encodeURIComponent(params[key as keyof typeof params])}`).join('&');
    const stringToSign = `GET&${encodeURIComponent('/')}&${encodeURIComponent(sortedParams)}`;
    const signature = crypto.createHmac('sha1', accessKeySecret + '&').update(stringToSign).digest('base64');

    const queryString = sortedParams + '&Signature=' + encodeURIComponent(signature);
    const fullPath = TOKEN_PATH + '?' + queryString;

    const options = {
      hostname: TOKEN_HOST,
      port: 443,
      path: fullPath,
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        try {
          console.log('[Token] Response status:', res.statusCode);
          console.log('[Token] Response body:', data.substring(0, 200));
          
          const jsonData: AliyunTokenResponse = JSON.parse(data);
          if (jsonData.Token && jsonData.Token.Id) {
            cachedToken = {
              token: jsonData.Token.Id,
              expireTime: parseInt(jsonData.Token.ExpireTime) * 1000,
            };
            console.log('[Token] Token obtained successfully, expires at:', new Date(cachedToken.expireTime).toISOString());
            resolve(cachedToken.token);
          } else {
            const errorMsg = jsonData.Message || JSON.stringify(jsonData);
            console.error('[Token] Failed to get token:', errorMsg);
            reject(new Error('Failed to get token from Aliyun: ' + errorMsg));
          }
        } catch (error: any) {
          console.error('[Token] Failed to parse response:', error.message);
          reject(new Error('Failed to parse Aliyun response: ' + error.message));
        }
      });
    });

    req.on('error', (error) => {
      console.error('[Token] Request error:', error.message);
      reject(new Error('Failed to obtain Aliyun token: ' + error.message));
    });

    req.end();
  });
}

export function clearTokenCache(): void {
  cachedToken = null;
  console.log('[Token] Token cache cleared');
}
