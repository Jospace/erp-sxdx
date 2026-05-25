import axios from 'axios';
import type { SupplierInfo } from '../types';

const SUPPLIER_API_URL = import.meta.env.VITE_SUPPLIER_API_URL || '';

export async function getSupplierList(): Promise<SupplierInfo[]> {
  if (!SUPPLIER_API_URL) {
    await new Promise(resolve => setTimeout(resolve, 300));
    return [
      { id: '1', name: '供应商A' },
      { id: '2', name: '供应商B' },
      { id: '3', name: '供应商C' },
    ];
  }

  const response = await axios.get(`${SUPPLIER_API_URL}/suppliers`);
  return response.data;
}

export async function getSupplierById(supplierId: string): Promise<SupplierInfo | null> {
  if (!SUPPLIER_API_URL) {
    await new Promise(resolve => setTimeout(resolve, 200));
    const mockSuppliers: Record<string, SupplierInfo> = {
      '1': { id: '1', name: '供应商A' },
      '2': { id: '2', name: '供应商B' },
      '3': { id: '3', name: '供应商C' },
    };
    return mockSuppliers[supplierId] || null;
  }

  const response = await axios.get(`${SUPPLIER_API_URL}/suppliers/${supplierId}`);
  return response.data;
}
