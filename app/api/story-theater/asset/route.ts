import { currentUser } from '@/lib/session';
import { ProxyAssetError, fetchSafeProxyImage } from '@/lib/story-performance-asset';

export const maxDuration = 20;
export const preferredRegion = 'hkg1';

export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) {
    return new Response(null, {
      status: 401,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  }

  const { searchParams } = new URL(req.url);
  const rawUrl = (searchParams.get('url') || '').trim();
  if (!rawUrl || rawUrl.length > 2048) {
    return Response.json(
      { error: 'Missing or invalid image url.' },
      { status: 400, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }

  try {
    const { bytes, contentType } = await fetchSafeProxyImage(rawUrl);
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(bytes.byteLength),
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cache-Control': 'private, max-age=3600',
      },
    });
  } catch (error) {
    const status = error instanceof ProxyAssetError ? error.status : 502;
    const message = error instanceof ProxyAssetError ? error.message : 'Unable to load image.';
    return Response.json(
      { error: message },
      { status, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
}
