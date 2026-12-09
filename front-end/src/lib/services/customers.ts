import { apiFetch } from '../api';
import { Customer, CustomerRequest, ListResponse } from '../types';

export function getCustomers(params?: { page?: number; pageSize?: number; search?: string }) {
  const q = new URLSearchParams();
  if (params?.page) q.set('page', String(params.page));
  if (params?.pageSize) q.set('pageSize', String(params.pageSize));
  if (params?.search) q.set('search', params.search);
  const qs = q.toString();
  return apiFetch<ListResponse<Customer>>(`/api/v1/customers${qs ? `?${qs}` : ''}`);
}

export function getCustomer(id: string) {
  return apiFetch<Customer>(`/api/v1/customers/${id}`);
}

export function createCustomer(data: CustomerRequest) {
  return apiFetch<Customer>('/api/v1/customers', { method: 'POST', body: JSON.stringify(data) });
}

export function updateCustomer(id: string, data: CustomerRequest) {
  return apiFetch<Customer>(`/api/v1/customers/${id}`, { method: 'PUT', body: JSON.stringify(data) });
}

export function deleteCustomer(id: string) {
  return apiFetch<void>(`/api/v1/customers/${id}`, { method: 'DELETE' });
}
