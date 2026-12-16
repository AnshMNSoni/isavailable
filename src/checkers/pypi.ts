import type {
  CheckerContext,
  NormalizedQuery,
  PlatformChecker,
  RawCheckResult,
} from '../core/types.ts';

const PYPI_NAME_RE = /^[a-z0-9]([a-z0-9._-]*[a-z0-9])?$/;

/**
 * Normalizes a package name according to PEP 503:
 * runs of '-', '_', and '.' are collapsed to a single '-'.
 */
export function normalizePypiName(name: string): string {
  return name.toLowerCase().replace(/[-_.]+/g, '-');
}

export class PypiChecker implements PlatformChecker {
  readonly id = 'pypi';
  readonly name = 'PyPI';
  readonly method = 'direct_api' as const;

  async check(
    query: NormalizedQuery,
    context: CheckerContext,
  ): Promise<RawCheckResult> {
    const rawSlug = query.slug;
    const searchUrl = `https://pypi.org/search/?q=${encodeURIComponent(rawSlug)}`;

    if (!PYPI_NAME_RE.test(rawSlug)) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'uncertain',
        method: this.method,
        summary: `"${rawSlug}" is not a valid PyPI project name.`,
        url: searchUrl,
      };
    }

    const normalized = normalizePypiName(rawSlug);
    const endpoint = `https://pypi.org/pypi/${encodeURIComponent(normalized)}/json`;
    const response = await context.fetchFn(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: context.signal,
    });

    if (response.status === 200) {
      let projectName = normalized;
      try {
        const data = (await response.json()) as {
          info?: { name?: unknown };
        };
        if (typeof data?.info?.name === 'string' && data.info.name) {
          projectName = data.info.name;
        } else {
          return {
            platformId: this.id,
            platformName: this.name,
            status: 'uncertain',
            method: this.method,
            summary: 'PyPI returned HTTP 200 with an unexpected JSON shape.',
            url: `https://pypi.org/project/${encodeURIComponent(normalized)}/`,
          };
        }
      } catch {
        return {
          platformId: this.id,
          platformName: this.name,
          status: 'uncertain',
          method: this.method,
          summary: 'PyPI returned HTTP 200 with malformed JSON.',
          url: searchUrl,
        };
      }

      return {
        platformId: this.id,
        platformName: this.name,
        status: 'taken',
        method: this.method,
        summary: `Project "${projectName}" is published on PyPI.`,
        url: `https://pypi.org/project/${encodeURIComponent(projectName)}/`,
      };
    }

    if (response.status === 404) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'likely_available',
        method: this.method,
        summary:
          'No project found on PyPI (HTTP 404). Reserved or prohibited names may still be blocked.',
        url: searchUrl,
      };
    }

    if (response.status === 429) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'uncertain',
        method: this.method,
        summary: 'PyPI rate limit exceeded (HTTP 429).',
        url: searchUrl,
      };
    }

    return {
      platformId: this.id,
      platformName: this.name,
      status: 'uncertain',
      method: this.method,
      summary: `Unexpected response from PyPI (HTTP ${response.status}).`,
      url: searchUrl,
    };
  }
}
