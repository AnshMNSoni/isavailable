import type {
  CheckerContext,
  NormalizedQuery,
  PlatformChecker,
  RawCheckResult,
} from '../core/types.ts';

const NPM_PACKAGE_NAME_RE = /^[a-z0-9][a-z0-9._-]{0,213}$/;

export class NpmChecker implements PlatformChecker {
  readonly id = 'npm';
  readonly name = 'npm';
  readonly method = 'direct_api' as const;

  async check(
    query: NormalizedQuery,
    context: CheckerContext,
  ): Promise<RawCheckResult> {
    const pkgName = query.slug;
    const searchUrl = `https://www.npmjs.com/search?q=${encodeURIComponent(pkgName)}`;

    if (!NPM_PACKAGE_NAME_RE.test(pkgName)) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'uncertain',
        method: this.method,
        summary: `"${pkgName}" is not a valid unscoped npm package name.`,
        url: searchUrl,
      };
    }

    const endpoint = `https://registry.npmjs.org/${encodeURIComponent(pkgName)}`;
    const response = await context.fetchFn(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: context.signal,
    });

    if (response.status === 200) {
      let packageDisplayName = pkgName;
      try {
        const data = (await response.json()) as { name?: unknown };
        if (typeof data?.name === 'string' && data.name) {
          packageDisplayName = data.name;
        }
      } catch {
        // HTTP 200 from registry already confirms package existence, but note parse issue if needed.
      }
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'taken',
        method: this.method,
        summary: `Package "${packageDisplayName}" is published on npm.`,
        url: `https://www.npmjs.com/package/${encodeURIComponent(pkgName)}`,
      };
    }

    if (response.status === 404) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'likely_available',
        method: this.method,
        summary:
          'No package found on npm (HTTP 404). Similar or reserved names may still be blocked.',
        url: searchUrl,
      };
    }

    if (response.status === 429) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'uncertain',
        method: this.method,
        summary: 'npm registry rate limit exceeded (HTTP 429).',
        url: searchUrl,
      };
    }

    return {
      platformId: this.id,
      platformName: this.name,
      status: 'uncertain',
      method: this.method,
      summary: `Unexpected response from npm registry (HTTP ${response.status}).`,
      url: searchUrl,
    };
  }
}
