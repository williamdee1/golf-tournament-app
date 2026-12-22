// One place for requests to the server, so every screen handles a lost connection the same way
export type ApiResult = {
  ok: boolean;
  status: number; // 0 when the server couldn't be reached
  data: any;
  error: string; // ready to show; empty when ok
};

export const NO_CONNECTION = 'No connection. Check your signal and try again.';

export const api = async (url: string, sessionToken?: string, method = 'GET', body?: any): Promise<ApiResult> => {
  try {
    const response = await fetch(url, {
      method,
      headers: {
        ...(sessionToken ? { 'Authorization': `Bearer ${sessionToken}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    const ok = response.ok && !!data.success;
    return { ok, status: response.status, data, error: ok ? '' : data.error || 'Something went wrong. Please try again.' };
  } catch (_) {
    return { ok: false, status: 0, data: {}, error: NO_CONNECTION };
  }
};
