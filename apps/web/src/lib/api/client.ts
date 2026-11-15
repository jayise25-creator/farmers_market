import { clearStoredTokens, getStoredTokens, setStoredTokens } from './token-storage';
import type { ApiErrorEnvelope, ApiSuccessEnvelope, AuthTokens } from './types';

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details: unknown[] = [],
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export function getApiBaseUrl(): string {
  const configured = (
    process.env.NEXT_PUBLIC_API_BASE_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    'http://localhost:3001/api/v1'
  ).replace(/\/+$/, '');

  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    const isRemoteDevice = host !== 'localhost' && host !== '127.0.0.1';
    const pointsToLocalhost =
      configured.includes('://localhost') || configured.includes('://127.0.0.1');
    if (isRemoteDevice && pointsToLocalhost) {
      return '/api/v1';
    }
  }

  return configured;
}

async function parseErrorResponse(response: Response): Promise<ApiClientError> {
  const fallbackMessage = response.statusText || `Request failed (${response.status})`;
  try {
    const body = (await response.json()) as Partial<ApiErrorEnvelope> & {
      message?: string | string[];
      error?: string | ApiErrorEnvelope['error'];
    };

    if (body.error && typeof body.error === 'object') {
      const rawMessage = body.error.message;
      const message = Array.isArray(rawMessage) ? rawMessage.join(', ') : rawMessage || fallbackMessage;
      return new ApiClientError(
        response.status,
        body.error.code || `HTTP_${response.status}`,
        message,
        body.error.details ?? [],
        body.error.requestId,
      );
    }

    if (body.message) {
      const message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
      return new ApiClientError(response.status, `HTTP_${response.status}`, message);
    }
  } catch {
    // Non-JSON error body
  }

  return new ApiClientError(response.status, `HTTP_${response.status}`, fallbackMessage);
}

let inflightRefresh: Promise<AuthTokens | null> | null = null;

async function rotateTokens(): Promise<AuthTokens | null> {
  const current = getStoredTokens();
  if (!current?.refreshToken) return null;

  if (!inflightRefresh) {
    inflightRefresh = (async () => {
      try {
        const response = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ refreshToken: current.refreshToken }),
        });
        if (!response.ok) {
          clearStoredTokens();
          return null;
        }
        const envelope = (await response.json()) as ApiSuccessEnvelope<AuthTokens>;
        setStoredTokens(envelope.data);
        return envelope.data;
      } catch {
        clearStoredTokens();
        return null;
      } finally {
        inflightRefresh = null;
      }
    })();
  }

  return inflightRefresh;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {},
): Promise<T> {
  const { skipAuthRefresh = false, headers: rawHeaders, ...rest } = options;
  const tokens = getStoredTokens();

  const buildHeaders = (accessToken?: string): Headers => {
    const headers = new Headers(rawHeaders);
    if (rest.body && !headers.has('content-type')) {
      headers.set('content-type', 'application/json');
    }
    if (accessToken) {
      headers.set('authorization', `Bearer ${accessToken}`);
    }
    return headers;
  };

  let response = await fetch(`${getApiBaseUrl()}${path}`, {
    ...rest,
    headers: buildHeaders(tokens?.accessToken),
  });

  if (response.status === 401 && !skipAuthRefresh && !path.startsWith('/auth/')) {
    const rotated = await rotateTokens();
    if (rotated) {
      response = await fetch(`${getApiBaseUrl()}${path}`, {
        ...rest,
        headers: buildHeaders(rotated.accessToken),
      });
    }
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const envelope = (await response.json()) as ApiSuccessEnvelope<T>;
  return envelope.data;
}
