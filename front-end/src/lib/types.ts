export type ProductType = 'Life' | 'Health' | 'Motor' | 'Travel';
export type PolicyStatus = 'Draft' | 'Active' | 'Cancelled' | 'Expired';

export const PRODUCT_TYPES: ProductType[] = ['Life', 'Health', 'Motor', 'Travel'];
export const POLICY_STATUSES: PolicyStatus[] = ['Draft', 'Active', 'Cancelled', 'Expired'];

export interface Customer {
  id: string;
  nationalId: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  email: string;
  phone?: string | null;
  createdAt: string;
  updatedAt?: string | null;
  isDeleted?: boolean;
}

export interface CustomerRequest {
  nationalId: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  email: string;
  phone?: string | null;
}

export interface Policy {
  id: string;
  customerId: string;
  policyNumber: string;
  productType: ProductType;
  sumInsured: number;
  premium: number;
  startDate: string;
  endDate: string;
  status: PolicyStatus;
  cancelReason?: string | null;
  rowVersion?: string;
}

export interface PolicyRequest {
  customerId: string;
  productType: ProductType;
  startDate: string;
  endDate: string;
  sumInsured: number;
  premium: number;
}

export interface ListResponse<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  errors?: Record<string, string[]>;
  traceId?: string;
}
