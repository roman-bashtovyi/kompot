import type { LinkPreview } from '../shared/types';

/**
 * Reads title and picture from a product page (Open Graph tags), so a wish
 * can be added by pasting a link. Best effort: returns nulls on any failure.
 */
export async function linkPreview(rawUrl: string): Promise<LinkPreview> {
  const empty: LinkPreview = { title: null, image_url: null };
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return empty;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return empty;

  let res: Response;
  try {
    res = await fetch(url, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; TelegramBot (like TwitterBot))', accept: 'text/html' },
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    return empty;
  }
  if (!res.ok || !res.body || !res.headers.get('content-type')?.includes('text/html')) return empty;

  const meta: Record<string, string> = {};
  let titleTag = '';
  await new HTMLRewriter()
    .on('meta', {
      element(el) {
        const key = el.getAttribute('property') ?? el.getAttribute('name');
        const content = el.getAttribute('content');
        if (key && content && !(key in meta)) meta[key] = content;
      },
    })
    .on('title', {
      text(chunk) {
        titleTag += chunk.text;
      },
    })
    .transform(new Response(firstBytes(res.body, MAX_PAGE_BYTES)))
    .arrayBuffer();

  const title = (meta['og:title'] ?? meta['twitter:title'] ?? titleTag).trim() || null;
  const image = meta['og:image'] ?? meta['og:image:url'] ?? meta['twitter:image'];
  let image_url: string | null = null;
  if (image) {
    try {
      image_url = new URL(image, res.url).toString();
    } catch {
      // Ignore broken image URLs.
    }
  }
  return { title: title && decodeEntities(title).slice(0, 200), image_url };
}

/** The tags we need are in <head>; never read more than this of a page. */
const MAX_PAGE_BYTES = 512 * 1024;

function firstBytes(body: ReadableStream<Uint8Array>, limit: number): ReadableStream<Uint8Array> {
  let seen = 0;
  return body.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        if (seen >= limit) return controller.terminate();
        seen += chunk.byteLength;
        controller.enqueue(seen > limit ? chunk.slice(0, chunk.byteLength - (seen - limit)) : chunk);
      },
    }),
  );
}

function decodeEntities(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}
