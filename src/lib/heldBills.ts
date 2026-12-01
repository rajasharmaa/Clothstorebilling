import { CartItem } from '../types';

export interface HeldBill {
  id: string;
  savedAt: string;
  customerName: string;
  customerMobile: string;
  cart: CartItem[];
  billDiscountType: 'PERCENT' | 'AMOUNT';
  billDiscountValue: number;
}

const KEY = 'tara_held_bills';

export function getHeldBills(): HeldBill[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveHeldBills(bills: HeldBill[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(bills));
  } catch {
    // Ignore storage error
  }
}
