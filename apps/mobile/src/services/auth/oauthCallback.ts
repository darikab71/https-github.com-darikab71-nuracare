export interface ParsedOAuthCallback {
  code: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  error: string | null;
  errorDescription: string | null;
}

export class OAuthFlowError extends Error {
  code: 'cancelled' | 'provider_error' | 'invalid_callback' | 'expired_code' | 'network' | 'unconfigured';

  constructor(
    code: 'cancelled' | 'provider_error' | 'invalid_callback' | 'expired_code' | 'network' | 'unconfigured',
    message: string
  ) {
    super(message);
    this.name = 'OAuthFlowError';
    this.code = code;
  }
}

/**
 * Extracts PKCE authorization codes, implicit tokens, and OAuth error parameters
 * from a deep-link callback URL.
 */
export function parseOAuthCallbackUrl(rawUrl: string): ParsedOAuthCallback {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return {
      code: null,
      accessToken: null,
      refreshToken: null,
      error: null,
      errorDescription: null,
    };
  }

  let queryParams = new URLSearchParams();
  let hashParams = new URLSearchParams();

  try {
    const parsed = new URL(rawUrl);
    queryParams = parsed.searchParams;
    if (parsed.hash && parsed.hash.length > 1) {
      hashParams = new URLSearchParams(parsed.hash.slice(1));
    }
  } catch {
    // Fallback for custom schemes if URL constructor fails in older runtimes
    const [beforeHash, hashPart = ''] = rawUrl.split('#');
    const [, queryPart = ''] = beforeHash.split('?');
    queryParams = new URLSearchParams(queryPart);
    hashParams = new URLSearchParams(hashPart);
  }

  const getParam = (key: string): string | null =>
    queryParams.get(key) ?? hashParams.get(key) ?? null;

  return {
    code: getParam('code'),
    accessToken: getParam('access_token'),
    refreshToken: getParam('refresh_token'),
    error: getParam('error'),
    errorDescription: getParam('error_description'),
  };
}

export interface SupabaseAuthLike {
  auth: {
    exchangeCodeForSession: (authCode: string) => Promise<{ data: { session: any }; error: any }>;
    setSession: (tokens: { access_token: string; refresh_token: string }) => Promise<{ data: { session: any }; error: any }>;
    getSession: () => Promise<{ data: { session: any }; error: any }>;
  };
}

/**
 * Completes a Supabase OAuth callback URL using PKCE code exchange (preferred)
 * or implicit token fallback, and verifies that a real session exists.
 */
export async function completeSupabaseOAuthCallback(
  callbackUrl: string,
  client: SupabaseAuthLike
): Promise<any> {
  const parsed = parseOAuthCallbackUrl(callbackUrl);

  if (parsed.error || parsed.errorDescription) {
    const description = parsed.errorDescription || parsed.error || 'Authentication provider returned an error.';
    throw new OAuthFlowError('provider_error', description.replace(/\+/g, ' '));
  }

  if (parsed.code) {
    const { data, error } = await client.auth.exchangeCodeForSession(parsed.code);
    if (error) {
      const msg = error.message || 'Failed to exchange authorization code.';
      const isExpired = /expired|invalid|code/i.test(msg);
      throw new OAuthFlowError(isExpired ? 'expired_code' : 'network', msg);
    }
    if (!data?.session) {
      throw new OAuthFlowError('invalid_callback', 'Supabase did not return an authenticated session.');
    }
    return data.session;
  }

  if (parsed.accessToken && parsed.refreshToken) {
    const { data, error } = await client.auth.setSession({
      access_token: parsed.accessToken,
      refresh_token: parsed.refreshToken,
    });
    if (error) {
      throw new OAuthFlowError('network', error.message || 'Failed to establish session.');
    }
    if (!data?.session) {
      throw new OAuthFlowError('invalid_callback', 'Session could not be verified.');
    }
    return data.session;
  }

  throw new OAuthFlowError(
    'invalid_callback',
    'Authentication callback was missing an authorization code or session tokens.'
  );
}
