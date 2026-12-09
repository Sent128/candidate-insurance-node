import { ProblemDetails } from './types';

const SERVER_API_URL = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';
const CLIENT_API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

export class ApiError extends Error {
  status: number;
  problem?: ProblemDetails;

  constructor(status: number, message: string, problem?: ProblemDetails) {
    super(message);
    this.status = status;
    this.problem = problem;
  }
}

async function parseResponse<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const data = text ? JSON.parse(text) : undefined;
  if (!res.ok) {
    const problem = data as ProblemDetails | undefined;
    const message = problem?.title || problem?.detail || `Request failed (${res.status})`;
    throw new ApiError(res.status, message, problem);
  }
  return data as T;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const base = typeof window === 'undefined' ? SERVER_API_URL : CLIENT_API_URL;
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {})
    },
    cache: 'no-store'
  });
  return parseResponse<T>(res);
}

export function getApiUrl() {
  return typeof window === 'undefined' ? SERVER_API_URL : CLIENT_API_URL;
}
