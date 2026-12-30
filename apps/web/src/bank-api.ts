import { apiRequest } from './lib-api';

// Napojení na Fio a platby k potvrzení (CR-0070).

export type BankConnection = {
  accountNumber: string;
  bankCode: string;
  tokenHint: string;
  status: 'active' | 'token_invalid';
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  matchesInvoiceAccount: boolean;
};

export type BankConnectionInfo = { available: boolean; connection: BankConnection | null };

export type BankPaymentInvoice = {
  id: string;
  invoiceNumber: string | null;
  customerName: string;
  description: string;
  totalWithVat: string;
  variableSymbolMatches: boolean;
  alreadyPaid: boolean;
  /** Platba minus částka faktury. */
  difference: string;
};

export type BankPaymentSuggestion = {
  id: string;
  date: string;
  amount: string;
  counterAccount: string | null;
  counterName: string | null;
  variableSymbol: string | null;
  message: string | null;
  /** `choose` = vybrat jednu fakturu, `all` = platba hradí všechny. */
  mode: 'choose' | 'all';
  invoices: BankPaymentInvoice[];
};

export const BANK_CONNECTION_KEY = ['bank-connection'] as const;
export const BANK_PAYMENTS_KEY = ['bank-payments'] as const;

export function getBankConnection(): Promise<BankConnectionInfo> {
  return apiRequest<BankConnectionInfo>('/bank-connection');
}

export function connectBank(token: string): Promise<BankConnectionInfo> {
  return apiRequest<BankConnectionInfo>('/bank-connection', { method: 'PUT', body: { token } });
}

export function disconnectBank(): Promise<void> {
  return apiRequest<void>('/bank-connection', { method: 'DELETE' });
}

export function syncBank(): Promise<{ paid: number; suggested: number }> {
  return apiRequest('/bank-connection/sync', { method: 'POST' });
}

export async function listBankPayments(): Promise<BankPaymentSuggestion[]> {
  return (await apiRequest<{ items: BankPaymentSuggestion[] }>('/bank-payments')).items;
}

export function confirmBankPayment(paymentId: string, invoiceIds: string[]): Promise<void> {
  return apiRequest<void>(`/bank-payments/${paymentId}/confirm`, { method: 'POST', body: { invoiceIds } });
}

export function rejectBankPayment(paymentId: string, invoiceIds: string[]): Promise<void> {
  return apiRequest<void>(`/bank-payments/${paymentId}/reject`, { method: 'POST', body: { invoiceIds } });
}
