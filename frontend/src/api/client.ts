import type { ApiFailure, ApiSuccess, Paginated } from '../types/api';

const BASE_URL = import.meta.env.VITE_API_URL ?? '';
/**
 * Authentication is an httpOnly session cookie that JavaScript cannot read (so an XSS bug cannot
 * steal it). The only value we handle is the per-session CSRF token, which the server also sets
 * as a readable cookie; it is echoed in a header on every state-changing request.
 */
const CSRF_COOKIES = ['__Host-gih_csrf', 'gih_csrf'];

function readCsrfToken(): string | null {
  for (const part of document.cookie.split('; ')) {
    const eq = part.indexOf('=');
    if (CSRF_COOKIES.includes(part.slice(0, eq))) return decodeURIComponent(part.slice(eq + 1));
  }
  return null;
}

/** Error carrying the server's error code so UI can react to e.g. ROOM_UNAVAILABLE. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  query?: Query;
  body?: unknown;
  headers?: Record<string, string>;
}

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

function buildUrl(path: string, query?: Query): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const qs = params.toString();
  return `${BASE_URL}/api${path}${qs ? `?${qs}` : ''}`;
}

async function send<T>(path: string, options: RequestOptions = {}): Promise<ApiSuccess<T>> {
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  const method = options.method ?? 'GET';
  if (method !== 'GET') {
    const csrf = readCsrfToken();
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), {
      method,
      headers,
      credentials: 'include', // send the session cookie (also when the API is on another origin)
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection and try again.');
  }

  const payload = (await response.json().catch(() => null)) as ApiSuccess<T> | ApiFailure | null;
  if (!response.ok || !payload || payload.success !== true) {
    if (response.status === 401 && path !== '/auth/me' && path !== '/auth/login') onUnauthorized?.();
    const error = payload?.success === false ? payload.error : undefined;
    throw new ApiError(response.status, error?.code ?? 'UNKNOWN', error?.message ?? `Request failed (${response.status})`, error?.details);
  }
  return payload;
}

export const http = {
  async get<T>(path: string, query?: Query): Promise<T> {
    return (await send<T>(path, { query })).data;
  },
  /** For list endpoints: returns the page plus server pagination metadata. */
  async getPage<T>(path: string, query?: Query): Promise<Paginated<T>> {
    const res = await send<T[]>(path, { query });
    if (!res.meta) throw new ApiError(500, 'BAD_RESPONSE', 'Missing pagination metadata');
    return { items: res.data, meta: res.meta };
  },
  async post<T>(path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
    return (await send<T>(path, { method: 'POST', body: body ?? {}, headers })).data;
  },
  async patch<T>(path: string, body: unknown): Promise<T> {
    return (await send<T>(path, { method: 'PATCH', body })).data;
  },
};

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Something went wrong';
}
