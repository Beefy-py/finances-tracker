export const SOURCES = [
  'SCOM debit card',
  'Hakrinbank Mobile Banking',
  'Mope',
  'Slingbag (cash)',
  'Uni5Pay wallet',
  'Not sure',
] as const;

export const CATEGORIES = [
  'Food & groceries',
  'Water',
  'Electricity',
  'Internet & phone',
  'Household & gas',
  'Home & building',
  'Transport & fuel',
  'Car purchase & repair',
  'Health & care',
  'Clothing & shopping',
  'Subscriptions',
  'Entertainment & tech',
  'Pets',
  'Education & admin',
  'Gifts & for others',
  'Other',
  'Lending',
  'Salary',
  'Side gig',
] as const;

export const TYPES = [
  'Expense',
  'Income',
  'Lent',
  'Repaid to me',
  'Borrowed',
  'Repaid by me',
] as const;

export const CURRENCIES = ['SRD', 'USD'] as const;

export type Currency = (typeof CURRENCIES)[number];

export interface Entry {
  id: string;
  date: string; // YYYY-MM-DD
  what: string;
  amount: number;
  currency: Currency;
  paidFrom: string;
  category: string;
  type: string;
  note: string;
  createdAt: string; // ISO
  updatedAt: string; // ISO, last change on the phone (same as createdAt until edited)
  synced: boolean;
}

export interface Settings {
  url: string;
  token: string;
  lastPaidFrom: string;
}

export const DEFAULT_SETTINGS: Settings = {
  url: '',
  token: '',
  lastPaidFrom: 'Slingbag (cash)',
};
