import type {
  CheckerContext,
  NormalizedQuery,
  PlatformChecker,
  RawCheckResult,
} from '../core/types.ts';

interface WikiPage {
  pageid?: unknown;
  title?: unknown;
  missing?: unknown;
}

interface WikiSearchItem {
  title?: unknown;
}

export class WikipediaChecker implements PlatformChecker {
  readonly id = 'wikipedia';
  readonly name = 'Wikipedia';
  readonly method = 'search_api' as const;

  async check(
    query: NormalizedQuery,
    context: CheckerContext,
  ): Promise<RawCheckResult> {
    const term = query.trimmed;
    const searchUrl = `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(term)}`;
    const endpoint = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(term)}&list=search&srsearch=${encodeURIComponent(term)}&srlimit=3&format=json&origin=*`;

    const response = await context.fetchFn(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: context.signal,
    });

    if (response.status === 429) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'uncertain',
        method: this.method,
        summary: 'Wikipedia API rate limit exceeded (HTTP 429).',
        url: searchUrl,
      };
    }

    if (response.status !== 200) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'uncertain',
        method: this.method,
        summary: `Unexpected response from Wikipedia API (HTTP ${response.status}).`,
        url: searchUrl,
      };
    }

    let data: {
      query?: {
        pages?: Record<string, WikiPage>;
        search?: WikiSearchItem[];
      };
    };

    try {
      data = (await response.json()) as typeof data;
    } catch {
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'uncertain',
        method: this.method,
        summary: 'Wikipedia API returned malformed JSON.',
        url: searchUrl,
      };
    }

    const pages = data?.query?.pages;
    if (pages && typeof pages === 'object') {
      for (const [key, page] of Object.entries(pages)) {
        if (
          key !== '-1' &&
          page &&
          page.missing === undefined &&
          typeof page.title === 'string'
        ) {
          const articleUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`;
          return {
            platformId: this.id,
            platformName: this.name,
            status: 'taken',
            method: this.method,
            summary: `Wikipedia article "${page.title}" exists.`,
            url: articleUrl,
          };
        }
      }
    }

    const searchHits = Array.isArray(data?.query?.search)
      ? data.query.search
      : [];
    const exactSearchHit = searchHits.find(
      (hit) =>
        typeof hit.title === 'string' &&
        hit.title.toLowerCase() === term.toLowerCase(),
    );

    if (exactSearchHit && typeof exactSearchHit.title === 'string') {
      const articleUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(exactSearchHit.title.replace(/ /g, '_'))}`;
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'taken',
        method: this.method,
        summary: `Wikipedia article "${exactSearchHit.title}" exists.`,
        url: articleUrl,
      };
    }

    if (searchHits.length > 0) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'likely_available',
        method: this.method,
        summary: `No exact Wikipedia article found (${searchHits.length} related search result${searchHits.length === 1 ? '' : 's'}).`,
        url: searchUrl,
      };
    }

    return {
      platformId: this.id,
      platformName: this.name,
      status: 'likely_available',
      method: this.method,
      summary: 'No matching English Wikipedia article found.',
      url: searchUrl,
    };
  }
}
