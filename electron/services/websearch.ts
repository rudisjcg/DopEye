import type { WebSearchHit, WebSearchResult } from '@shared/types';

interface CacheEntry {
  result: WebSearchResult;
  expiresAt: number;
}

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const MAX_CACHE_ENTRIES = 60;

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanDdgRedirectUrl(rawUrl: string): string {
  try {
    if (rawUrl.startsWith('//')) rawUrl = `https:${rawUrl}`;
    const u = new URL(rawUrl, 'https://duckduckgo.com');
    const uddg = u.searchParams.get('uddg');
    if (uddg) return decodeURIComponent(uddg);
    return u.toString();
  } catch {
    return rawUrl;
  }
}

export class FastWebSearchService {
  private cache = new Map<string, CacheEntry>();

  public async search(query: string, maxResults = 5): Promise<WebSearchResult> {
    const cleanQuery = query.trim();
    const startMs = Date.now();
    if (!cleanQuery) {
      return { query: '', hits: [], compactContext: '', cached: false, durationMs: 0 };
    }

    const cacheKey = `${cleanQuery.toLowerCase()}::${maxResults}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        ...cached.result,
        cached: true,
        durationMs: Date.now() - startMs,
      };
    }

    const hits: WebSearchHit[] = [];

    // 1. Fast DuckDuckGo Lite HTML (no API key, tiny payload, <600ms)
    try {
      const res = await fetch(
        `https://html.duckduckgo.com/html/?q=${encodeURIComponent(cleanQuery)}`,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
          },
          signal: AbortSignal.timeout(7500),
        }
      );
      if (res.ok) {
        const html = await res.text();
        const linkRx =
          /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
        const snippetRx =
          /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>|<div[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/div>/gi;

        const links: Array<{ url: string; title: string }> = [];
        let lm: RegExpExecArray | null;
        while ((lm = linkRx.exec(html)) !== null && links.length < maxResults) {
          const url = cleanDdgRedirectUrl(lm[1]);
          const title = decodeHtmlEntities(lm[2]);
          if (title && url) links.push({ url, title });
        }

        const snippets: string[] = [];
        let sm: RegExpExecArray | null;
        while ((sm = snippetRx.exec(html)) !== null && snippets.length < maxResults) {
          snippets.push(decodeHtmlEntities(sm[1] || sm[2] || '').slice(0, 200));
        }

        for (let i = 0; i < links.length; i++) {
          hits.push({
            title: links[i].title.slice(0, 100),
            url: links[i].url,
            snippet: snippets[i] || '',
          });
        }
      }
    } catch {
      // fallback to DDG Instant Answer JSON API
    }

    // 2. Fallback: DuckDuckGo Instant Answer API (JSON, ultra-fast)
    if (hits.length === 0) {
      try {
        const res = await fetch(
          `https://api.duckduckgo.com/?q=${encodeURIComponent(cleanQuery)}&format=json&no_html=1&skip_disambig=1`,
          { signal: AbortSignal.timeout(6000) }
        );
        if (res.ok) {
          const data = (await res.json()) as {
            Heading?: string;
            AbstractText?: string;
            AbstractURL?: string;
            RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
          };
          if (data.AbstractText && data.AbstractURL) {
            hits.push({
              title: data.Heading || cleanQuery,
              url: data.AbstractURL,
              snippet: data.AbstractText.slice(0, 220),
            });
          }
          for (const topic of data.RelatedTopics ?? []) {
            if (hits.length >= maxResults) break;
            if (topic.Text && topic.FirstURL) {
              hits.push({
                title: topic.Text.split(' - ')[0].slice(0, 90),
                url: topic.FirstURL,
                snippet: topic.Text.slice(0, 200),
              });
            }
          }
        }
      } catch {
        // ignore
      }
    }

    // Build ultra-compact, token-saving context (~250-400 tokens instead of 10k+)
    const compactContext =
      hits.length > 0
        ? [
            `[Fast Web Search: "${cleanQuery}"]`,
            ...hits.map(
              (h, idx) =>
                `${idx + 1}. ${h.title} (${h.url})${h.snippet ? `\n   ${h.snippet}` : ''}`
            ),
          ].join('\n')
        : '';

    const result: WebSearchResult = {
      query: cleanQuery,
      hits,
      compactContext,
      cached: false,
      durationMs: Date.now() - startMs,
    };

    if (hits.length > 0) {
      this.cache.set(cacheKey, { result, expiresAt: Date.now() + CACHE_TTL_MS });
      if (this.cache.size > MAX_CACHE_ENTRIES) {
        const oldestKey = this.cache.keys().next().value;
        if (oldestKey) this.cache.delete(oldestKey);
      }
    }

    return result;
  }
}
