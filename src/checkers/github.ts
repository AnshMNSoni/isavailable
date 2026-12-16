import type {
  CheckerContext,
  NormalizedQuery,
  PlatformChecker,
  RawCheckResult,
} from '../core/types.ts';

const GITHUB_USERNAME_RE = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/;

interface GitHubRepoItem {
  name?: unknown;
  full_name?: unknown;
  html_url?: unknown;
}

export class GitHubChecker implements PlatformChecker {
  readonly id = 'github';
  readonly name = 'GitHub';
  readonly method = 'direct_api' as const;

  async check(
    query: NormalizedQuery,
    context: CheckerContext,
  ): Promise<RawCheckResult> {
    const slug = query.slug;
    const searchPageUrl = `https://github.com/search?q=${encodeURIComponent(slug)}&type=repositories`;

    const headers = {
      Accept: 'application/vnd.github+json',
    };

    const userPromise = GITHUB_USERNAME_RE.test(slug)
      ? context.fetchFn(
          `https://api.github.com/users/${encodeURIComponent(slug)}`,
          { method: 'GET', headers, signal: context.signal },
        )
      : Promise.resolve(null);

    const repoPromise = context.fetchFn(
      `https://api.github.com/search/repositories?q=${encodeURIComponent(`${slug} in:name`)}&per_page=5`,
      { method: 'GET', headers, signal: context.signal },
    );

    const [userRes, repoRes] = await Promise.allSettled([
      userPromise,
      repoPromise,
    ]);

    // 1. Check user/org endpoint first
    let userExists = false;
    let userCheckUncertain = false;
    let userRateLimited = false;

    if (userRes.status === 'fulfilled' && userRes.value !== null) {
      const res = userRes.value;
      if (res.status === 200) {
        userExists = true;
      } else if (res.status === 403 || res.status === 429) {
        userRateLimited = true;
        userCheckUncertain = true;
      } else if (res.status !== 404) {
        userCheckUncertain = true;
      }
    } else if (userRes.status === 'rejected') {
      userCheckUncertain = true;
    } else if (!GITHUB_USERNAME_RE.test(slug)) {
      userCheckUncertain = true;
    }

    if (userExists) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'taken',
        method: this.method,
        summary: `GitHub user or organization "${slug}" already exists.`,
        url: `https://github.com/${encodeURIComponent(slug)}`,
      };
    }

    // 2. Check repository search results
    let exactRepo: { fullName: string; url: string } | null = null;
    let repoCheckUncertain = false;
    let repoRateLimited = false;

    if (repoRes.status === 'fulfilled') {
      const res = repoRes.value;
      if (res.status === 200) {
        try {
          const data = (await res.json()) as { items?: unknown };
          if (Array.isArray(data?.items)) {
            const match = (data.items as GitHubRepoItem[]).find(
              (item) =>
                typeof item.name === 'string' &&
                item.name.toLowerCase() === slug.toLowerCase() &&
                typeof item.html_url === 'string',
            );
            if (match) {
              exactRepo = {
                fullName:
                  typeof match.full_name === 'string'
                    ? match.full_name
                    : slug,
                url: match.html_url as string,
              };
            }
          } else {
            repoCheckUncertain = true;
          }
        } catch {
          repoCheckUncertain = true;
        }
      } else if (res.status === 403 || res.status === 429) {
        repoRateLimited = true;
        repoCheckUncertain = true;
      } else {
        repoCheckUncertain = true;
      }
    } else {
      repoCheckUncertain = true;
    }

    if (exactRepo) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'taken',
        method: this.method,
        summary: `Repository "${exactRepo.fullName}" matches this name on GitHub.`,
        url: exactRepo.url,
      };
    }

    if (userRateLimited || repoRateLimited) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'uncertain',
        method: this.method,
        summary:
          'GitHub API rate limit exceeded. Verify manually via GitHub search.',
        url: searchPageUrl,
      };
    }

    if (userCheckUncertain || repoCheckUncertain) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: 'uncertain',
        method: this.method,
        summary:
          'Could not complete all GitHub checks reliably. Verify manually.',
        url: searchPageUrl,
      };
    }

    return {
      platformId: this.id,
      platformName: this.name,
      status: 'likely_available',
      method: this.method,
      summary:
        'No matching GitHub user/org or exact public repository name found.',
      url: searchPageUrl,
    };
  }
}
