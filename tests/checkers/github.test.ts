import { describe, expect, it, vi } from 'vitest';
import { GitHubChecker } from '../../src/checkers/github.ts';
import { CheckOrchestrator } from '../../src/core/orchestrator.ts';

describe('GitHubChecker', () => {
  it('returns taken when user/org endpoint returns 200', async () => {
    const fetchFn = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/users/')) {
        return Promise.resolve(
          new Response(JSON.stringify({ login: 'vercel' }), { status: 200 }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ items: [] }), { status: 200 }),
      );
    });

    const [result] = await new CheckOrchestrator([new GitHubChecker()], {
      fetchFn,
    }).run('vercel');

    expect(result?.status).toBe('taken');
    expect(result?.url).toBe('https://github.com/vercel');
  });

  it('returns taken when user is 404 but exact repository name matches', async () => {
    const fetchFn = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/users/')) {
        return Promise.resolve(new Response(null, { status: 404 }));
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            items: [
              {
                name: 'askless',
                full_name: 'someone/askless',
                html_url: 'https://github.com/someone/askless',
              },
            ],
          }),
          { status: 200 },
        ),
      );
    });

    const [result] = await new CheckOrchestrator([new GitHubChecker()], {
      fetchFn,
    }).run('askless');

    expect(result?.status).toBe('taken');
    expect(result?.url).toBe('https://github.com/someone/askless');
  });

  it('returns likely_available when user is 404 and no exact repo matches', async () => {
    const fetchFn = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/users/')) {
        return Promise.resolve(new Response(null, { status: 404 }));
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            items: [
              {
                name: 'askless-other',
                full_name: 'x/askless-other',
                html_url: 'https://github.com/x/askless-other',
              },
            ],
          }),
          { status: 200 },
        ),
      );
    });

    const [result] = await new CheckOrchestrator([new GitHubChecker()], {
      fetchFn,
    }).run('askless');

    expect(result?.status).toBe('likely_available');
  });

  it('returns uncertain when GitHub rate limit (403/429) is hit', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 403 }));

    const [result] = await new CheckOrchestrator([new GitHubChecker()], {
      fetchFn,
    }).run('askless');

    expect(result?.status).toBe('uncertain');
    expect(result?.summary).toContain('rate limit');
  });

  it('returns uncertain on malformed repo search JSON', async () => {
    const fetchFn = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/users/')) {
        return Promise.resolve(new Response(null, { status: 404 }));
      }
      return Promise.resolve(new Response('bad-json', { status: 200 }));
    });

    const [result] = await new CheckOrchestrator([new GitHubChecker()], {
      fetchFn,
    }).run('askless');

    expect(result?.status).toBe('uncertain');
  });
});
