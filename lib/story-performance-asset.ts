import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export const MAX_PROXY_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const DEFAULT_ALLOWED_HOSTS = [
  'fal.media',
  'fal.ai',
  'volces.com',
  'volccdn.com',
  'bytecdn.cn',
];

export function isPublicIpAddress(ip: string): boolean {
  if (ip.includes(':')) {
    return !/^(?:::|fc|fd|fe80|ff)/i.test(ip) && !ip.includes('::ffff:');
  }
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

export function getAllowedImageHosts(): string[] {
  const hosts = [
    ...DEFAULT_ALLOWED_HOSTS,
    ...(process.env.VIDEO_MEDIA_HOSTS || '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  ];
  const appBase = (process.env.APP_BASE_URL || '').trim();
  if (appBase) {
    try {
      hosts.push(new URL(appBase).hostname.toLowerCase());
    } catch {
      // Ignore malformed APP_BASE_URL
    }
  }
  return Array.from(new Set(hosts));
}

export function validateProxyImageUrl(rawUrl: string, allowedHosts = getAllowedImageHosts()): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || isIP(hostname)) return null;
  const hostAllowed = allowedHosts.some(
    (allowed) => hostname === allowed || hostname.endsWith(`.${allowed}`),
  );
  if (!hostAllowed) return null;
  return parsed;
}

export function sniffRasterImageMime(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  // GIF: GIF87a or GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'image/gif';
  }
  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export class ProxyAssetError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ProxyAssetError';
    this.status = status;
  }
}

export async function fetchSafeProxyImage(
  rawUrl: string,
  options?: {
    maxBytes?: number;
    allowedHosts?: string[];
    resolveHost?: (hostname: string) => Promise<Array<{ address: string }>>;
    fetchImpl?: typeof fetch;
  },
): Promise<{ bytes: Uint8Array; contentType: string }> {
  const maxBytes = options?.maxBytes ?? MAX_PROXY_IMAGE_BYTES;
  const parsed = validateProxyImageUrl(rawUrl, options?.allowedHosts);
  if (!parsed) {
    throw new ProxyAssetError('Image URL host or protocol is not allowed.', 400);
  }

  const resolver =
    options?.resolveHost ?? ((hostname: string) => lookup(hostname, { all: true }));
  let addresses: Array<{ address: string }>;
  try {
    addresses = await resolver(parsed.hostname);
  } catch {
    throw new ProxyAssetError('Could not resolve image host.', 502);
  }
  if (!addresses.length || addresses.some((entry) => !isPublicIpAddress(entry.address))) {
    throw new ProxyAssetError('Image host is not public.', 403);
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  let upstream: Response;
  try {
    upstream = await fetchFn(parsed.toString(), {
      redirect: 'error',
      signal: AbortSignal.timeout(12_000),
      headers: {
        Accept: 'image/webp,image/png,image/jpeg,image/gif',
      },
    });
  } catch {
    throw new ProxyAssetError('Upstream image fetch failed or redirected.', 502);
  }

  if (!upstream.ok || !upstream.body) {
    throw new ProxyAssetError('Upstream image unavailable.', 502);
  }

  const headerMime = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (headerMime && !ALLOWED_IMAGE_MIME_TYPES.has(headerMime)) {
    throw new ProxyAssetError('Unsupported image MIME type.', 415);
  }

  const contentLength = Number(upstream.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new ProxyAssetError('Image exceeds maximum size limit.', 413);
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = upstream.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new ProxyAssetError('Image exceeds maximum size limit.', 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const sniffed = sniffRasterImageMime(combined);
  if (!sniffed || !ALLOWED_IMAGE_MIME_TYPES.has(sniffed)) {
    throw new ProxyAssetError('Response is not a supported raster image.', 415);
  }

  return { bytes: combined, contentType: sniffed };
}
