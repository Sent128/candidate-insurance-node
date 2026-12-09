import { apiFetch } from '../api';
import { ListResponse, Policy, PolicyRequest } from '../types';

export function getPolicies(params?: {
  page?: number;
  pageSize?: number;
  search?: string;
  customerId?: string;
  productType?: string;
  status?: string;
}) {
  const q = new URLSearchParams();
  if (params?.page) q.set('page', String(params.page));
  if (params?.pageSize) q.set('pageSize', String(params.pageSize));
  if (params?.search) q.set('search', params.search);
  if (params?.customerId) q.set('customerId', params.customerId);
  if (params?.productType) q.set('productType', params.productType);
  if (params?.status) q.set('status', params.status);
  const qs = q.toString();
  return apiFetch<ListResponse<Policy>>(`/api/v1/policies${qs ? `?${qs}` : ''}`);
}

export function getPolicy(id: string) {
  return apiFetch<Policy>(`/api/v1/policies/${id}`);
}

export function createPolicy(data: PolicyRequest) {
  return apiFetch<Policy>('/api/v1/policies', { method: 'POST', body: JSON.stringify(data) });
}

export function updatePolicy(id: string, data: PolicyRequest) {
  return apiFetch<Policy>(`/api/v1/policies/${id}`, { method: 'PUT', body: JSON.stringify(data) });
}

export function deletePolicy(id: string) {
  return apiFetch<void>(`/api/v1/policies/${id}`, { method: 'DELETE' });
}

export function activatePolicy(id: string) {
  return apiFetch<Policy>(`/api/v1/policies/${id}/activate`, { method: 'POST' });
}

export function cancelPolicy(id: string, reason: string) {
  return apiFetch<Policy>(`/api/v1/policies/${id}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ reason })
  });
}
