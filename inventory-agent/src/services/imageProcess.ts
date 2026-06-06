import { OpenAI } from 'openai';
import { detectBarcode } from '../utils/barcode';
import { collectSearchTerms, rankProductInfos, scoreProductMatch } from '../utils/productMatching';
import { queryProductByBarcode, queryProductByName, queryProductMock } from './material';
import type { ProductInfo } from '../types';

const LLM_API_URL = import.meta.env.VITE_LLM_API_URL || '';
const LLM_API_KEY = import.meta.env.VITE_LLM_API_KEY || '';
const LLM_MODEL = import.meta.env.VITE_LLM_MODEL || 'mimo-v2.5';
const ERP_MOCK = import.meta.env.VITE_ERP_MOCK === 'true';

export interface ProductMatchCandidate extends ProductInfo {
  similarity: number;
  matchedQuery: string;
  purchasePrice?: number;
  salePrice?: number;
}

export interface ImageProcessResult {
  isBarcode: boolean;
  barcode?: string;
  productName?: string;
  rawText?: string;
  foundProduct?: ProductInfo | null;
  candidates?: ProductMatchCandidate[];
}

interface VisualRecognitionResult {
  productName: string;
  rawText: string;
  unit?: string;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function normalizeText(value: string): string {
  return (value || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function simplify(value: string): string {
  return normalizeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');
}

function isLikelyProductName(name: string): boolean {
  const normalized = normalizeText(name);
  if (!normalized) return false;

  const chineseCount = (normalized.match(/[\u4e00-\u9fa5]/g) || []).length;
  const latinCount = (normalized.match(/[a-zA-Z]/g) || []).length;
  const digitCount = (normalized.match(/\d/g) || []).length;

  if (chineseCount >= 2) return true;
  if (latinCount >= 4) return true;
  if (latinCount >= 3 && digitCount >= 1) return true;

  return false;
}

function inferNameFromRawText(rawText: string): string {
  const normalized = normalizeText(rawText);
  if (!normalized) return '';

  const candidates = normalized
    .split(/[\s,/|()[\]{}<>:]+/)
    .map((token) => token.trim())
    .filter(Boolean)
    .filter((token) => token.length >= 2)
    .filter((token) => !/^\d+$/.test(token))
    .filter((token) => !/^(ml|g|kg|mg|l|pack|pcs|pc|box)$/i.test(token))
    .filter((token) => {
      const letters = (token.match(/[a-zA-Z]/g) || []).length;
      const chinese = (token.match(/[\u4e00-\u9fa5]/g) || []).length;
      return letters >= 2 || chinese >= 2;
    });

  if (candidates.length === 0) return '';

  return [...candidates].sort((a, b) => b.length - a.length)[0];
}

function dedupeCandidates(candidates: ProductMatchCandidate[]): ProductMatchCandidate[] {
  const map = new Map<string, ProductMatchCandidate>();

  for (const candidate of candidates) {
    const key = candidate.id || candidate.barCode || candidate.name;
    const existing = map.get(key);
    if (!existing || candidate.similarity > existing.similarity) {
      map.set(key, candidate);
    }
  }

  return Array.from(map.values());
}

async function getProductsByQuery(query: string): Promise<ProductInfo[]> {
  if (ERP_MOCK) {
    const product = await queryProductMock(undefined, query);
    return product ? [product] : [];
  }

  return queryProductByName(query);
}

async function findCandidatesByQueries(queries: string[]): Promise<ProductMatchCandidate[]> {
  const allCandidates: ProductMatchCandidate[] = [];

  for (const query of queries) {
    const products = await getProductsByQuery(query);
    for (const product of products) {
      allCandidates.push({
        ...product,
        similarity: scoreProductMatch(query, product.name, query),
        matchedQuery: query,
      });
    }
  }

  const deduped = dedupeCandidates(allCandidates);
  const ranked = rankProductInfos(queries[0] || '', deduped, queries.join(' ')).slice(0, 5);

  console.log('[ImageProcess] ERP candidate hits:', {
    queries,
    resultCount: ranked.length,
    names: ranked.map((item) => item.name),
  });

  return ranked.map((product) => {
    const existing = deduped.find((item) => {
      const key = item.id || item.barCode || item.name;
      const productKey = product.id || product.barCode || product.name;
      return key === productKey;
    });

    return {
      ...product,
      similarity: existing?.similarity ?? scoreProductMatch(queries[0] || '', product.name, queries.join(' ')),
      matchedQuery: existing?.matchedQuery ?? queries[0] ?? '',
    };
  });
}

function buildMimoPrompt(strictMode: boolean) {
  return [
    'You only do visual product recognition. OCR is forbidden. Return Chinese product names only when possible, and do not transcribe text character by character.',
    'Use only what is visible in the image: package appearance, brand mark, layout, and clearly visible packaging text. If the product is a foreign brand, translate it into the Chinese ERP product name format.',
    'Return strict JSON only, in this shape:',
    '{"productName":"full product name","unit":"unit","rawText":"visible visual cues"}',
    'Rules:',
    '1. productName must be a full Chinese product name or brand/category name. Do not return a single character, fragment, or uncertain word.',
    '2. If the brand/category is clear, return the complete Chinese product name, for example 瑞幸咖啡, 可口可乐, 康师傅冰红茶.',
    '3. If uncertain, leave productName empty and put only visible visual cues into rawText.',
    '4. rawText must only contain directly visible visual cues, not OCR-style transcription.',
    strictMode
      ? '5. This is the second pass. Focus on the main product and return the most likely full product name.'
      : '5. Prefer the most likely full product name, but do not over-guess.',
  ].join('\n');
}

function parseMimoJson(content: string): VisualRecognitionResult | null {
  const text = normalizeText(content);
  if (!text) return null;

  const candidates = [text, text.match(/\{[\s\S]*\}/)?.[0]].filter(Boolean) as string[];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      return {
        productName: normalizeText(parsed.productName || ''),
        unit: normalizeText(parsed.unit || ''),
        rawText: normalizeText(parsed.rawText || ''),
      };
    } catch {
      // continue
    }
  }

  return null;
}

async function recognizeProductWithMimo(file: File, strictMode = false): Promise<VisualRecognitionResult | null> {
  try {
    const openai = new OpenAI({
      baseURL: LLM_API_URL,
      apiKey: LLM_API_KEY,
      dangerouslyAllowBrowser: true,
    });

    const base64 = await fileToBase64(file);
    const response = await openai.chat.completions.create({
      model: LLM_MODEL,
      messages: [
        {
          role: 'system',
          content: 'You are a visual product recognition engine. OCR is forbidden. Return JSON only.',
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: buildMimoPrompt(strictMode),
            },
            {
              type: 'image_url',
              image_url: { url: base64 },
            },
          ],
        },
      ],
      temperature: 0,
      max_completion_tokens: 200,
      response_format: { type: 'json_object' },
    });

    const text = response.choices?.[0]?.message?.content || '';
    console.log('[ImageProcess] MIMO response:', text);

    const parsed = parseMimoJson(text);
    if (!parsed) {
      console.warn('[ImageProcess] MIMO response could not be parsed as JSON.');
      return null;
    }

    return parsed;
  } catch (error) {
    console.warn('[ImageProcess] MIMO product recognition failed:', error);
    return null;
  }
}

async function recognizeProduct(file: File): Promise<VisualRecognitionResult | null> {
  const firstPass = await recognizeProductWithMimo(file, false);
  if (firstPass && isLikelyProductName(firstPass.productName)) {
    return firstPass;
  }

  const secondPass = await recognizeProductWithMimo(file, true);
  if (secondPass) {
    const refinedName = secondPass.productName || inferNameFromRawText(secondPass.rawText);
    if (isLikelyProductName(refinedName)) {
      return {
        productName: refinedName,
        rawText: secondPass.rawText,
        unit: secondPass.unit,
      };
    }
  }

  return null;
}

export async function findProductByBarcode(barcode: string): Promise<ProductInfo | null> {
  if (ERP_MOCK) {
    return queryProductMock(barcode, undefined);
  }

  return queryProductByBarcode(barcode);
}

export async function findProductByName(name: string): Promise<ProductInfo | null> {
  if (ERP_MOCK) {
    return queryProductMock(undefined, name);
  }

  const results = await queryProductByName(name);
  if (results.length === 0) {
    return null;
  }

  const normalizedQuery = simplify(name);
  const exactMatch = results.find((product) => simplify(product.name) === normalizedQuery);
  if (exactMatch) {
    return exactMatch;
  }

  const containedMatch = results.find((product) => {
    const normalizedName = simplify(product.name);
    return normalizedName.includes(normalizedQuery) || normalizedQuery.includes(normalizedName);
  });
  if (containedMatch) {
    return containedMatch;
  }

  return results[0];
}

export async function processImageInput(file: File): Promise<ImageProcessResult> {
  console.log('[processImageInput] Starting image recognition...');

  const barcodeResult = await detectBarcode(file);
  if (barcodeResult.success && barcodeResult.barcode) {
    const product = await findProductByBarcode(barcodeResult.barcode);
    return {
      isBarcode: true,
      barcode: barcodeResult.barcode,
      foundProduct: product,
    };
  }

  const visualResult = await recognizeProduct(file);
  if (!visualResult) {
    return {
      isBarcode: false,
      rawText: '',
      foundProduct: null,
      candidates: [],
    };
  }

  const queries = collectSearchTerms(visualResult.productName, visualResult.rawText);
  const candidates = await findCandidatesByQueries(queries);
  const inferredName = visualResult.productName || inferNameFromRawText(visualResult.rawText);

  if (candidates.length > 0) {
    return {
      isBarcode: false,
      productName: inferredName,
      rawText: visualResult.rawText,
      foundProduct: candidates[0],
      candidates,
    };
  }

  return {
    isBarcode: false,
    productName: inferredName,
    rawText: visualResult.rawText,
    foundProduct: null,
    candidates: [],
  };
}
