export interface ThirdPartyMeListItem {
  id: string;
  barCode: string;
  commodityUnit: string;
  sku: string;
  purchaseDecimal: string;
  commodityDecimal: string;
  wholesaleDecimal: string;
  lowDecimal: string;
}

export interface ThirdPartyStockItem {
  id: string;
  name: string;
  initStock: string;
  lowSafeStock: string;
  highSafeStock: string;
}

export interface ThirdPartyCreateProductPayload {
  name: string;
  unit: string;
  mnemonic: string;
  unitId: string;
  meList: ThirdPartyMeListItem[];
  stock: ThirdPartyStockItem[];
  imgName: string;
}

export interface ThirdPartyProductResponse {
  success: boolean;
  message: string;
  data?: {
    productId: string;
    productCode: string;
  };
}

export interface ProductInput {
  productName: string;
  productCode: string;
  unit: string;
  imageName?: string;
}

export const DEFAULT_WAREHOUSES: ThirdPartyStockItem[] = [
  { id: '14', name: '仓库1', initStock: '0', lowSafeStock: '', highSafeStock: '' },
  { id: '15', name: '仓库2', initStock: '0', lowSafeStock: '', highSafeStock: '' },
  { id: '17', name: '仓库3', initStock: '0', lowSafeStock: '', highSafeStock: '' },
];

export const DEFAULT_ME_LIST_ITEM: ThirdPartyMeListItem = {
  id: '',
  barCode: '',
  commodityUnit: '',
  sku: '',
  purchaseDecimal: '100',
  commodityDecimal: '150',
  wholesaleDecimal: '150',
  lowDecimal: '150',
};
