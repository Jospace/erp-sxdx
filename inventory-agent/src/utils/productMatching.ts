import type { ProductInfo } from '../types';

export type ProductCategory = 'coffee' | 'tea' | 'cola';

const CATEGORY_KEYWORDS: Record<ProductCategory, string[]> = {
  coffee: [
    '咖啡',
    'coffee',
    'costa',
    '瑞幸',
    'luckin',
    '星巴克',
    'starbucks',
    '拿铁',
    '美式',
    '摩卡',
    '卡布奇诺',
    '黑咖',
    '浓缩',
    '速溶',
    '三合一',
    '现磨',
    'illy',
    'lavazza',
  ],
  tea: [
    '茶',
    'tea',
    '红茶',
    '绿茶',
    '乌龙',
    '奶茶',
    '冰红茶',
    '茉莉',
    '果茶',
    '青茶',
    '冷泡',
    '茶派',
    '茶π',
  ],
  cola: [
    '可乐',
    'cola',
    '汽水',
    '苏打',
    '百事',
    '可口可乐',
    '雪碧',
    '芬达',
    '碳酸',
  ],
};

export function normalizeProductText(value: string) {
  return (value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '');
}

function hasAnyKeyword(text: string, keywords: string[]) {
  return keywords.some((keyword) => keyword && text.includes(normalizeProductText(keyword)));
}

function inferCategories(text: string): Set<ProductCategory> {
  const normalized = normalizeProductText(text);
  const categories = new Set<ProductCategory>();

  if (hasAnyKeyword(normalized, CATEGORY_KEYWORDS.coffee)) {
    categories.add('coffee');
  }
  if (hasAnyKeyword(normalized, CATEGORY_KEYWORDS.tea)) {
    categories.add('tea');
  }
  if (hasAnyKeyword(normalized, CATEGORY_KEYWORDS.cola)) {
    categories.add('cola');
  }

  return categories;
}

function categoryScore(cueCategories: Set<ProductCategory>, productCategories: Set<ProductCategory>) {
  let score = 0;

  if (cueCategories.has('coffee')) {
    if (productCategories.has('coffee')) score += 120;
    if (productCategories.has('tea')) score -= 90;
    if (productCategories.has('cola')) score -= 60;
  }

  if (cueCategories.has('tea')) {
    if (productCategories.has('tea')) score += 100;
    if (productCategories.has('coffee')) score -= 50;
    if (productCategories.has('cola')) score -= 20;
  }

  if (cueCategories.has('cola')) {
    if (productCategories.has('cola')) score += 100;
    if (productCategories.has('coffee')) score -= 40;
    if (productCategories.has('tea')) score -= 20;
  }

  return score;
}

export function isExactProductNameMatch(query: string, productName: string) {
  const normalizedQuery = normalizeProductText(query);
  const normalizedProduct = normalizeProductText(productName);
  return !!normalizedQuery && normalizedQuery === normalizedProduct;
}

export function scoreProductMatch(query: string, productName: string, visualHint = '') {
  const normalizedQuery = normalizeProductText(query);
  const normalizedProduct = normalizeProductText(productName);
  const normalizedVisual = normalizeProductText(visualHint);

  if (!normalizedQuery || !normalizedProduct) {
    return 0;
  }

  let score = 0;

  if (normalizedQuery === normalizedProduct) {
    score += 200;
  }

  if (normalizedQuery.includes(normalizedProduct) || normalizedProduct.includes(normalizedQuery)) {
    score += 110 + Math.min(normalizedQuery.length, normalizedProduct.length) * 2;
  }

  if (
    normalizedVisual &&
    (normalizedVisual.includes(normalizedProduct) || normalizedProduct.includes(normalizedVisual))
  ) {
    score += 90 + Math.min(normalizedVisual.length, normalizedProduct.length);
  }

  const productChars = new Set(normalizedProduct.split(''));
  for (const char of new Set(normalizedQuery.split(''))) {
    if (productChars.has(char)) {
      score += 3;
    }
  }
  for (const char of new Set(normalizedVisual.split(''))) {
    if (productChars.has(char)) {
      score += 2;
    }
  }

  const queryCategories = inferCategories(normalizedQuery);
  const visualCategories = inferCategories(normalizedVisual);
  const productCategories = inferCategories(normalizedProduct);

  score += categoryScore(queryCategories, productCategories);
  score += Math.round(categoryScore(visualCategories, productCategories) * 0.85);

  if (visualCategories.has('coffee') && productCategories.has('coffee')) score += 30;
  if (visualCategories.has('tea') && productCategories.has('tea')) score += 15;
  if (visualCategories.has('cola') && productCategories.has('cola')) score += 15;

  return score;
}

function pushCategoryTerms(target: Set<string>, categories: Set<ProductCategory>) {
  if (categories.has('coffee')) {
    [
      '咖啡',
      'coffee',
      'costa',
      '瑞幸',
      'luckin',
      '星巴克',
      '拿铁',
      '美式',
      '摩卡',
      '卡布奇诺',
      '黑咖',
      '现磨咖啡',
    ].forEach((term) => target.add(term));
  }

  if (categories.has('tea')) {
    ['茶', 'tea', '红茶', '绿茶', '乌龙茶', '奶茶', '冰红茶', '果茶', '茶π', '茶派'].forEach((term) =>
      target.add(term)
    );
  }

  if (categories.has('cola')) {
    ['可乐', 'cola', '汽水', '苏打', '百事可乐', '可口可乐'].forEach((term) => target.add(term));
  }
}

export function collectSearchTerms(primaryInput: string, visualHint = '') {
  const terms = new Set<string>();
  const seeds = [primaryInput, visualHint].map((value) => (value || '').trim()).filter(Boolean);

  for (const seed of seeds) {
    const normalized = normalizeProductText(seed);
    if (!normalized) {
      continue;
    }

    terms.add(seed);
    terms.add(normalized);

    const categories = inferCategories(seed);
    pushCategoryTerms(terms, categories);

    const chineseParts = seed.match(/[\u4e00-\u9fa5]{2,}/g) || [];
    chineseParts.forEach((part) => terms.add(part));

    const singleChineseParts = seed.match(/[\u4e00-\u9fa5]/g) || [];
    if (seed.length <= 4) {
      singleChineseParts.forEach((part) => terms.add(part));
    }

    const asciiParts = seed.match(/[a-zA-Z0-9]{2,}/g) || [];
    asciiParts.forEach((part) => terms.add(part));

    const lastChinese = chineseParts[chineseParts.length - 1];
    if (lastChinese) {
      terms.add(lastChinese);
    }
  }

  return Array.from(terms).filter(Boolean).slice(0, 16);
}

export function rankProductInfos(query: string, products: ProductInfo[], visualHint = '') {
  return [...products]
    .map((item) => ({
      item,
      exact: isExactProductNameMatch(query, item.name) ? 1 : 0,
      score: scoreProductMatch(query, item.name, visualHint),
      stock: Number(item.stock || 0),
    }))
    .filter((entry) => entry.exact === 1 || entry.score > 0)
    .sort((a, b) => {
      if (b.exact !== a.exact) return b.exact - a.exact;
      if (b.score !== a.score) return b.score - a.score;
      if (b.stock !== a.stock) return b.stock - a.stock;
      return a.item.name.localeCompare(b.item.name, 'zh-CN');
    })
    .map((entry) => entry.item);
}

export function isChineseProductName(value: string): boolean {
  return /[\u4e00-\u9fa5]/.test((value || '').trim());
}
