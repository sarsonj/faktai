import { apiRequest } from './lib-api';
import type { Customer, CustomerInput, Product, ProductInput } from './types';

// Adresář odběratelů (CR-0066) a katalog produktů (CR-0067).

export const CUSTOMERS_QUERY_KEY = ['customers'] as const;
export const PRODUCTS_QUERY_KEY = ['products'] as const;

export async function listCustomers(): Promise<Customer[]> {
  return (await apiRequest<{ items: Customer[] }>('/customers')).items;
}

export function createCustomer(payload: CustomerInput) {
  return apiRequest<Customer>('/customers', { method: 'POST', body: payload });
}

export function updateCustomer(id: string, payload: CustomerInput) {
  return apiRequest<Customer>(`/customers/${id}`, { method: 'PATCH', body: payload });
}

export function deleteCustomer(id: string) {
  return apiRequest<void>(`/customers/${id}`, { method: 'DELETE' });
}

export async function listProducts(): Promise<Product[]> {
  return (await apiRequest<{ items: Product[] }>('/products')).items;
}

export function createProduct(payload: ProductInput) {
  return apiRequest<Product>('/products', { method: 'POST', body: payload });
}

export function updateProduct(id: string, payload: ProductInput) {
  return apiRequest<Product>(`/products/${id}`, { method: 'PATCH', body: payload });
}

export function deleteProduct(id: string) {
  return apiRequest<void>(`/products/${id}`, { method: 'DELETE' });
}
