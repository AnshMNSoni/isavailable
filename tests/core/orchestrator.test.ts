import { describe, expect, it } from 'vitest';
import { CheckOrchestrator } from '../../src/core/orchestrator.ts';
import type { PlatformChecker } from '../../src/core/types.ts';

describe('CheckOrchestrator', () => {
  it('runs checkers concurrently and emits results progressively as each settles', async () => {
    const emittedOrder: string[] = [];

    const slowChecker: PlatformChecker = {
      id: 'slow',
      name: 'Slow Platform',
      method: 'direct_api',
      async check(query) {
        await new Promise((r) => setTimeout(r, 40));
        return {
          platformId: 'slow',
          platformName: 'Slow Platform',
          status: 'taken',
          method: 'direct_api',
          summary: `Found ${query.slug}`,
          url: `https://example.com/${query.slug}`,
        };
      },
    };

    const fastChecker: PlatformChecker = {
      id: 'fast',
      name: 'Fast Platform',
      method: 'direct_api',
      async check(query) {
        await new Promise((r) => setTimeout(r, 5));
        return {
          platformId: 'fast',
          platformName: 'Fast Platform',
          status: 'likely_available',
          method: 'direct_api',
          summary: `Not found ${query.slug}`,
        };
      },
    };

    const orchestrator = new CheckOrchestrator([slowChecker, fastChecker]);
    const results = await orchestrator.run('askless', {
      onResult(result) {
        emittedOrder.push(result.platformId);
      },
    });

    expect(emittedOrder).toEqual(['fast', 'slow']);
    expect(results).toHaveLength(2);
  });

  it('converts thrown errors into uncertain results', async () => {
    const failingChecker: PlatformChecker = {
      id: 'broken',
      name: 'Broken',
      method: 'direct_api',
      async check() {
        throw new Error('500 Internal Server Error');
      },
    };

    const orchestrator = new CheckOrchestrator([failingChecker]);
    const results = await orchestrator.run('askless');

    expect(results).toHaveLength(1);
    expect(results[0]?.status).toBe('uncertain');
    expect(results[0]?.summary).toContain('500 Internal Server Error');
  });

  it('enforces per-checker timeout and reports uncertain', async () => {
    const hangingChecker: PlatformChecker = {
      id: 'hanging',
      name: 'Hanging',
      method: 'direct_api',
      check(_query, context) {
        return new Promise((_resolve, reject) => {
          context.signal.addEventListener(
            'abort',
            () => reject(context.signal.reason),
            { once: true },
          );
        });
      },
    };

    const orchestrator = new CheckOrchestrator([hangingChecker], {
      timeoutMs: 25,
    });
    const results = await orchestrator.run('askless');

    expect(results[0]?.status).toBe('uncertain');
    expect(results[0]?.summary).toContain('timed out');
  });

  it('cancels the previous search when a new search starts', async () => {
    const emittedForFirst: string[] = [];
    const emittedForSecond: string[] = [];

    const delayedChecker: PlatformChecker = {
      id: 'delayed',
      name: 'Delayed',
      method: 'direct_api',
      check(query, context) {
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            resolve({
              platformId: 'delayed',
              platformName: 'Delayed',
              status: 'likely_available',
              method: 'direct_api',
              summary: `Checked ${query.slug}`,
            });
          }, 40);

          context.signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              reject(context.signal.reason);
            },
            { once: true },
          );
        });
      },
    };

    const orchestrator = new CheckOrchestrator([delayedChecker]);

    const firstRun = orchestrator.run('first-name', {
      onResult: (r) => emittedForFirst.push(r.summary),
    });

    await new Promise((r) => setTimeout(r, 10));

    const secondRun = orchestrator.run('second-name', {
      onResult: (r) => emittedForSecond.push(r.summary),
    });

    const [firstResults, secondResults] = await Promise.all([
      firstRun,
      secondRun,
    ]);

    expect(emittedForFirst).toEqual([]);
    expect(firstResults[0]?.status).toBe('uncertain');
    expect(emittedForSecond).toEqual(['Checked second-name']);
    expect(secondResults[0]?.summary).toBe('Checked second-name');
  });

  it('returns empty array for blank input', async () => {
    const orchestrator = new CheckOrchestrator([]);
    expect(await orchestrator.run('   ')).toEqual([]);
  });
});
