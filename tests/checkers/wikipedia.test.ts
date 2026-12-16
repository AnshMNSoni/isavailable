import { describe, expect, it, vi } from 'vitest';
import { WikipediaChecker } from '../../src/checkers/wikipedia.ts';
import { CheckOrchestrator } from '../../src/core/orchestrator.ts';

describe('WikipediaChecker', () => {
  it('returns taken when an exact Wikipedia page exists', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          query: {
            pages: {
              '12345': { pageid: 12345, title: 'TypeScript' },
            },
            search: [],
          },
        }),
        { status: 200 },
      ),
    );

    const [result] = await new CheckOrchestrator([new WikipediaChecker()], {
      fetchFn,
    }).run('TypeScript');

    expect(result?.status).toBe('taken');
    expect(result?.url).toBe('https://en.wikipedia.org/wiki/TypeScript');
  });

  it('returns likely_available when page is missing and no exact search hit', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          query: {
            pages: {
              '-1': { title: 'Askless', missing: '' },
            },
            search: [{ title: 'Ask' }],
          },
        }),
        { status: 200 },
      ),
    );

    const [result] = await new CheckOrchestrator([new WikipediaChecker()], {
      fetchFn,
    }).run('Askless');

    expect(result?.status).toBe('likely_available');
    expect(result?.summary).toContain('1 related search result');
  });

  it('returns uncertain on 429, 500, or malformed JSON', async () => {
    const fetch429 = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 429 }));
    const [res429] = await new CheckOrchestrator([new WikipediaChecker()], {
      fetchFn: fetch429,
    }).run('askless');
    expect(res429?.status).toBe('uncertain');

    const fetchMalformed = vi
      .fn()
      .mockResolvedValue(new Response('not-json', { status: 200 }));
    const [resMalformed] = await new CheckOrchestrator(
      [new WikipediaChecker()],
      { fetchFn: fetchMalformed },
    ).run('askless');
    expect(resMalformed?.status).toBe('uncertain');
  });
});
