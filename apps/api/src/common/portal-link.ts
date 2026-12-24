import type { Env } from '../config/env.js';

/** Link de uma página do portal do tutor; null quando a loja ou o web não têm endereço. */
export function portalUrl(
  env: Pick<Env, 'WEB_URL' | 'CORS_ORIGINS'>,
  slug: string | null,
  path: string,
  query: Record<string, string> = {},
): string | null {
  const base = env.WEB_URL ?? env.CORS_ORIGINS.split(',')[0]?.trim();
  if (!base || !slug) return null;
  const params = new URLSearchParams({ loja: slug, ...query });
  return `${base.replace(/\/+$/, '')}${path}?${params.toString()}`;
}
