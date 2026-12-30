import type { ApiError, ApiSuccess } from '@spendlog/contracts';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export class ApiClientError extends Error {
  status: number;
  code: string;
  retryable: boolean;
  currentRevision?: number;

  constructor(status: number, body: ApiError['error']) {
    super(body.message);
    this.status = status;
    this.code = body.code;
    this.retryable = body.retryable;
    this.currentRevision = body.currentRevision;
  }
}

let accessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;
let onSessionExpired: (() => void) | null = null;

export function setApiAccessToken(token: string | null) {
  accessToken = token;
}

export function getApiAccessToken(): string | null {
  return accessToken;
}

export function setSessionExpiredHandler(handler: () => void) {
  onSessionExpired = handler;
}

async function refreshAccessTokenSingleFlight(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) return null;
      const json = (await res.json()) as ApiSuccess<{ token: string }>;
      accessToken = json.data.token;
      return accessToken;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  let res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && path !== '/api/v1/auth/google' && !path.includes('/auth/login') && !path.includes('/auth/refresh')) {
    const newToken = await refreshAccessTokenSingleFlight();
    if (newToken) {
      headers.set('Authorization', `Bearer ${newToken}`);
      res = await fetch(url, {
        ...options,
        headers,
        credentials: 'include',
      });
    } else {
      accessToken = null;
      onSessionExpired?.();
    }
  }

  const json = (await res.json().catch(() => null)) as
    | ApiSuccess<T>
    | ApiError
    | { message?: string }
    | null;

  if (!res.ok) {
    if (json && 'error' in json) {
      throw new ApiClientError(res.status, json.error);
    }
    throw new ApiClientError(res.status, {
      code: 'INTERNAL_ERROR',
      message: (json && 'message' in json && json.message) || `Request failed (${res.status})`,
      retryable: res.status >= 500,
    });
  }

  if (json && 'data' in json) {
    return json.data;
  }
  return json as T;
}
