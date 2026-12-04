const R2_ACCOUNT_ID_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;

export interface CspOptions {
  isDev?: boolean;
  r2AccountId?: string;
}

/**
 * Builds the single-source Content-Security-Policy header for page requests.
 * Dynamically allows the configured Cloudflare R2 account origin for direct
 * presigned PUT uploads and media/document previews without wildcarding origins.
 */
export function buildPageCspHeader(nonce: string, options: CspOptions = {}): string {
  const isDev = options.isDev ?? process.env.NODE_ENV === 'development';
  const rawR2Id = (options.r2AccountId ?? process.env.R2_ACCOUNT_ID ?? '').trim();
  const r2Origin = R2_ACCOUNT_ID_REGEX.test(rawR2Id)
    ? ` https://${rawR2Id}.r2.cloudflarestorage.com`
    : '';

  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://challenges.cloudflare.com${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${r2Origin}`,
    `media-src 'self' https:${r2Origin}`,
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-src 'self' https://challenges.cloudflare.com${r2Origin}`,
    `connect-src 'self' https://challenges.cloudflare.com${r2Origin}`,
    "frame-ancestors 'none'",
  ].join('; ');
}
