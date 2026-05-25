import { PRODUCT_PRICE_MAP } from './stock';

export interface ProductCandidate {
  name: string;
  purchasePrice: number;
  salePrice: number;
  barCode: string;
  similarity: number;
}

const STOP_WORDS = new Set(['的', '了', '和', '与', '或', '若干', '几个', '一些', '请', '要', '我想', '我要', '给我', '来', '个', '瓶', '箱', '盒', '袋', '包', '件']);

function tokenize(text: string): string[] {
  return text.split('').filter(char => !STOP_WORDS.has(char) && char.trim() !== '');
}

function getBigrams(tokens: string[]): string[] {
  const bigrams: string[] = [];
  for (let i = 0; i < tokens.length - 1; i++) {
    bigrams.push(tokens[i] + tokens[i + 1]);
  }
  return bigrams;
}

function bm25Score(query: string, document: string): number {
  const queryTokens = tokenize(query);
  const docTokens = tokenize(document);
  const docBigrams = getBigrams(docTokens);
  
  let score = 0;
  for (const token of queryTokens) {
    if (docTokens.includes(token)) {
      score += 1;
    }
  }
  
  const queryBigrams = getBigrams(queryTokens);
  for (const bigram of queryBigrams) {
    if (docBigrams.includes(bigram)) {
      score += 2;
    }
  }
  
  return score;
}

function cosineSimilarity(query: string, productName: string): number {
  const queryTokens = new Set(tokenize(query));
  const productTokens = tokenize(productName);
  
  if (queryTokens.size === 0 || productTokens.length === 0) return 0;
  
  let dotProduct = 0;
  for (const token of queryTokens) {
    if (productTokens.includes(token)) {
      dotProduct += 1;
    }
  }
  
  const queryNorm = Math.sqrt(queryTokens.size);
  const docNorm = Math.sqrt(productTokens.length);
  
  return dotProduct / (queryNorm * docNorm);
}

function exactMatchScore(query: string, productName: string): number {
  const lowerQuery = query.toLowerCase();
  const lowerProduct = productName.toLowerCase();

  if (lowerProduct === lowerQuery) {
    return 1.0;
  }

  if (lowerProduct.includes(lowerQuery)) {
    if (lowerProduct.startsWith(lowerQuery)) {
      return 0.95;
    }
    return 0.9;
  }

  if (lowerQuery.includes(lowerProduct)) {
    return 0.85;
  }

  if (lowerProduct.includes(query) || query.includes(lowerProduct)) {
    const queryChars = new Set(query.toLowerCase());
    const productChars = new Set(lowerProduct);
    let commonChars = 0;
    queryChars.forEach(char => {
      if (productChars.has(char)) commonChars++;
    });
    const coverage = commonChars / queryChars.size;
    if (coverage > 0.5) {
      return 0.5 + coverage * 0.3;
    }
  }

  return 0;
}

export function searchProducts(query: string, topK: number = 3): ProductCandidate[] {
  const products = Object.entries(PRODUCT_PRICE_MAP).map(([name, info]) => ({
    name,
    purchasePrice: info.purchasePrice,
    salePrice: info.salePrice,
    barCode: info.barCode,
  }));
  
  const scored = products.map(product => {
    const exactScore = exactMatchScore(query, product.name);
    const bm25 = bm25Score(query, product.name);
    const cosine = cosineSimilarity(query, product.name);
    
    const finalScore = exactScore * 100 + bm25 * 10 + cosine * 5;
    
    return {
      ...product,
      similarity: finalScore,
    };
  });
  
  scored.sort((a, b) => b.similarity - a.similarity);

  const filtered = scored.filter(p => p.similarity > 0.5);
  
  return filtered.slice(0, topK);
}

export function formatCandidatesMessage(candidates: ProductCandidate[]): string {
  if (candidates.length === 0) {
    return '未找到相关商品，请具体说明商品名称。';
  }
  
  const options = candidates.map((c, i) => `${i + 1}. ${c.name}`).join('\n');
  return `您是想说：\n${options}\n\n请选择或继续输入：`;
}
