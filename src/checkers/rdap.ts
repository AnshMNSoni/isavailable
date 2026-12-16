import type {
  CheckerContext,
  NormalizedQuery,
  PlatformChecker,
  RawCheckResult,
} from '../core/types.ts';

export const DEFAULT_DOMAIN_TLDS = ['com', 'org', 'net', 'dev', 'io', 'ai'] as const;

const IANA_RDAP_BOOTSTRAP_URL = 'https://data.iana.org/rdap/dns.json';
const DOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

interface IanaRdapBootstrap {
  services?: unknown;
}

/**
 * Parses IANA RDAP dns.json into a TLD -> authoritative base URL map.
 */
export function parseIanaBootstrap(data: unknown): Map<string, string> {
  const map = new Map<string, string>();
  if (!data || typeof data !== 'object') {
    return map;
  }

  const services = (data as IanaRdapBootstrap).services;
  if (!Array.isArray(services)) {
    return map;
  }

  for (const entry of services) {
    if (!Array.isArray(entry) || entry.length < 2) {
      continue;
    }
    const [tlds, urls] = entry as [unknown, unknown];
    if (!Array.isArray(tlds) || !Array.isArray(urls)) {
      continue;
    }
    const baseUrl = urls.find(
      (u): u is string => typeof u === 'string' && u.startsWith('https://'),
    ) ?? urls.find((u): u is string => typeof u === 'string' && u.startsWith('http://'));

    if (!baseUrl) {
      continue;
    }

    for (const tld of tlds) {
      if (typeof tld === 'string' && tld) {
        map.set(tld.toLowerCase(), baseUrl.replace(/\/+$/, ''));
      }
    }
  }

  return map;
}

/**
 * Shared loader/cache for IANA RDAP bootstrap data so concurrent TLD checkers
 * only fetch dns.json once.
 */
export class RdapBootstrapResolver {
  private cachedMap: Map<string, string> | null = null;
  private inflight: Promise<Map<string, string>> | null = null;

  async getServiceUrl(
    tld: string,
    fetchFn: typeof fetch,
    signal: AbortSignal,
  ): Promise<string | null> {
    if (this.cachedMap) {
      return this.cachedMap.get(tld.toLowerCase()) ?? null;
    }

    if (!this.inflight) {
      this.inflight = this.load(fetchFn, signal).finally(() => {
        this.inflight = null;
      });
    }

    const map = await this.inflight;
    return map.get(tld.toLowerCase()) ?? null;
  }

  private async load(
    fetchFn: typeof fetch,
    signal: AbortSignal,
  ): Promise<Map<string, string>> {
    const response = await fetchFn(IANA_RDAP_BOOTSTRAP_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (response.status !== 200) {
      throw new Error(`IANA RDAP bootstrap returned HTTP ${response.status}`);
    }

    const json: unknown = await response.json();
    const map = parseIanaBootstrap(json);
    if (map.size === 0) {
      throw new Error('IANA RDAP bootstrap contained no valid services');
    }

    this.cachedMap = map;
    return map;
  }
}

export class RdapDomainChecker implements PlatformChecker {
  readonly id: string;
  readonly name: string;
  readonly method = 'rdap' as const;
  private readonly tld: string;
  private readonly resolver: RdapBootstrapResolver;

  constructor(tld: string, resolver: RdapBootstrapResolver) {
    this.tld = tld.toLowerCase().replace(/^\./, '');
    this.id = `domain-${this.tld}`;
    this.name = `Domain (.${this.tld})`;
    this.resolver = resolver;
  }

  async check(
    query: NormalizedQuery,
    context: CheckerContext,
  ): Promise<RawCheckResult> {
    const label = query.slug;
    const domain = `${label}.${this.tld}`;
    const icannLookupUrl = `https://lookup.icann.org/en/lookup?name=${encodeURIComponent(domain)}`;

    if (!DOMAIN_LABEL_RE.test(label)) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'uncertain',
        method: this.method,
        summary: `"${label}" is not a valid DNS label for .${this.tld}.`,
        url: icannLookupUrl,
      };
    }

    let baseUrl: string | null;
    try {
      baseUrl = await this.resolver.getServiceUrl(
        this.tld,
        context.fetchFn,
        context.signal,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bootstrap load failed';
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'uncertain',
        method: this.method,
        summary: `Unable to resolve authoritative RDAP server (${msg}).`,
        url: icannLookupUrl,
      };
    }

    if (!baseUrl) {
      return this.checkViaDnsFallback(domain, icannLookupUrl, context);
    }

    const endpoint = `${baseUrl}/domain/${encodeURIComponent(domain)}`;
    const response = await context.fetchFn(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/rdap+json, application/json' },
      signal: context.signal,
    });

    if (response.status === 200) {
      try {
        const data = (await response.json()) as {
          objectClassName?: unknown;
          ldhName?: unknown;
        };
        if (
          data &&
          (data.objectClassName === 'domain' || typeof data.ldhName === 'string')
        ) {
          return {
            platformId: this.id,
            platformName: this.name,
            status: 'taken',
            method: this.method,
            summary: `${domain} is registered (RDAP record found).`,
            url: icannLookupUrl,
          };
        }
      } catch {
        return {
          platformId: this.id,
          platformName: this.name,
          status: 'uncertain',
          method: this.method,
          summary: `RDAP server returned HTTP 200 with malformed JSON for ${domain}.`,
          url: icannLookupUrl,
        };
      }

      return {
        platformId: this.id,
        platformName: this.name,
        status: 'uncertain',
        method: this.method,
        summary: `RDAP server returned HTTP 200 with an unexpected payload for ${domain}.`,
        url: icannLookupUrl,
      };
    }

    if (response.status === 404) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'likely_available',
        method: this.method,
        summary: `No RDAP record found for ${domain} (HTTP 404). Reserved or premium names may still be unavailable.`,
        url: icannLookupUrl,
      };
    }

    if (response.status === 429 || response.status === 403) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'uncertain',
        method: this.method,
        summary: `RDAP server rate-limited or blocked the request (HTTP ${response.status}).`,
        url: icannLookupUrl,
      };
    }

    return {
      platformId: this.id,
      platformName: this.name,
      status: 'uncertain',
      method: this.method,
      summary: `Ambiguous RDAP response for ${domain} (HTTP ${response.status}).`,
      url: icannLookupUrl,
    };
  }

  private async checkViaDnsFallback(
    domain: string,
    icannLookupUrl: string,
    context: CheckerContext,
  ): Promise<RawCheckResult> {
    const dohUrl = `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=NS`;
    try {
      const res = await context.fetchFn(dohUrl, {
        method: 'GET',
        headers: { Accept: 'application/dns-json' },
        signal: context.signal,
      });

      if (res.status === 200) {
        const data = (await res.json()) as {
          Status?: unknown;
          Answer?: unknown;
        };
        if (
          data?.Status === 0 &&
          Array.isArray(data.Answer) &&
          data.Answer.length > 0
        ) {
          return {
            platformId: this.id,
            platformName: this.name,
            status: 'taken',
            method: 'dns',
            summary: `${domain} has active DNS NS records (RDAP unavailable for .${this.tld}).`,
            url: icannLookupUrl,
          };
        }
      }
    } catch {
      // Fall through to uncertain
    }

    return {
      platformId: this.id,
      platformName: this.name,
      status: 'uncertain',
      method: 'dns',
      summary: `No authoritative RDAP service for .${this.tld}, and no active DNS NS records observed. Verify manually.`,
      url: icannLookupUrl,
    };
  }
}

export function createDefaultDomainCheckers(): RdapDomainChecker[] {
  const resolver = new RdapBootstrapResolver();
  return DEFAULT_DOMAIN_TLDS.map(
    (tld) => new RdapDomainChecker(tld, resolver),
  );
}
