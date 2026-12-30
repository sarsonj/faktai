import { API_BASE_URL, ApiError, apiRequest } from './lib-api';
import type { InvoiceDetail, InvoiceListFilter, InvoiceListResponse, InvoiceUpsertInput } from './types';

export type ListInvoicesQuery = {
  status: InvoiceListFilter;
  q: string;
  page: number;
  pageSize: 10 | 20 | 50;
  year: number;
};

export async function listInvoices(query: ListInvoicesQuery): Promise<InvoiceListResponse> {
  const search = new URLSearchParams({
    status: query.status,
    q: query.q,
    page: String(query.page),
    pageSize: String(query.pageSize),
    year: String(query.year),
  });

  return apiRequest<InvoiceListResponse>(`/invoices?${search.toString()}`);
}

export async function getInvoice(invoiceId: string): Promise<InvoiceDetail> {
  return apiRequest<InvoiceDetail>(`/invoices/${invoiceId}`);
}

export async function createInvoice(payload: InvoiceUpsertInput): Promise<InvoiceDetail> {
  return apiRequest<InvoiceDetail>('/invoices', {
    method: 'POST',
    body: payload,
  });
}

export async function reserveInvoiceNumber(issueDate?: string): Promise<{ invoiceNumber: string }> {
  return apiRequest<{ invoiceNumber: string }>('/invoices/reserve-number', {
    method: 'POST',
    body: issueDate ? { issueDate } : {},
  });
}

export async function updateInvoice(invoiceId: string, payload: InvoiceUpsertInput): Promise<InvoiceDetail> {
  return apiRequest<InvoiceDetail>(`/invoices/${invoiceId}`, {
    method: 'PATCH',
    body: payload,
  });
}

export async function copyInvoice(invoiceId: string): Promise<InvoiceDetail> {
  return apiRequest<InvoiceDetail>(`/invoices/${invoiceId}/copy`, {
    method: 'POST',
  });
}

export async function issueInvoice(invoiceId: string): Promise<InvoiceDetail> {
  return apiRequest<InvoiceDetail>(`/invoices/${invoiceId}/issue`, {
    method: 'POST',
  });
}

export async function markInvoicePaid(
  invoiceId: string,
  paidAt: string,
  /** Jak uživatel fakturu viděl; když ji mezitím uhradila platba z banky, API vrátí 409. */
  expectedPaid: boolean,
): Promise<InvoiceDetail> {
  return apiRequest<InvoiceDetail>(`/invoices/${invoiceId}/mark-paid`, {
    method: 'POST',
    body: { paidAt, expectedPaid },
  });
}

/** QR platba vystavené faktury (CR-0062). */
export type InvoicePaymentQr = {
  iban: string;
  bankAccount: string;
  amount: string;
  currency: 'CZK';
  variableSymbol: string;
  dueDate: string;
  paid: boolean;
  spdPayload: string;
  qrSvg: string;
};

export async function getInvoicePaymentQr(invoiceId: string): Promise<InvoicePaymentQr> {
  return apiRequest<InvoicePaymentQr>(`/invoices/${invoiceId}/payment-qr`);
}

export async function markInvoiceUnpaid(invoiceId: string): Promise<InvoiceDetail> {
  return apiRequest<InvoiceDetail>(`/invoices/${invoiceId}/mark-unpaid`, {
    method: 'POST',
  });
}

export async function changeInvoiceNumber(
  invoiceId: string,
  invoiceNumber: string,
  syncVariableSymbol = true,
): Promise<InvoiceDetail> {
  return apiRequest<InvoiceDetail>(`/invoices/${invoiceId}/number`, {
    method: 'PATCH',
    body: {
      invoiceNumber,
      syncVariableSymbol,
    },
  });
}

export async function refreshSupplierSnapshot(invoiceId: string): Promise<InvoiceDetail> {
  return apiRequest<InvoiceDetail>(`/invoices/${invoiceId}/refresh-supplier-snapshot`, {
    method: 'POST',
  });
}

export async function deleteInvoice(invoiceId: string): Promise<void> {
  await apiRequest(`/invoices/${invoiceId}`, {
    method: 'DELETE',
  });
}

export async function downloadInvoicePdf(invoiceId: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/invoices/${invoiceId}/pdf`, {
    credentials: 'include',
  });

  if (!response.ok) {
    const maybeJson = await response
      .json()
      .catch(() => ({ message: `Request failed with ${response.status}` }));
    throw new ApiError(
      response.status,
      maybeJson.message ?? `Request failed with ${response.status}`,
    );
  }

  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') ?? '';
  const matchedName = disposition.match(/filename="([^"]+)"/);
  const fileName = matchedName?.[1] ?? 'invoice.pdf';

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
