import { describe, expect, it, vi } from 'vitest';
import { NpmChecker } from '../../src/checkers/npm.ts';
import { CheckOrchestrator } from '../../src/core/orchestrator.ts';

describe('NpmChecker', () => {
  it('returns taken when registry returns 200', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ name: 'react' }), { status: 200 }),
    );
    const orchestrator = new CheckOrchestrator([new NpmChecker()], {
      fetchFn,
    });

    const [result] = await orchestrator.run('react');
    expect(result?.status).toBe('taken');
    expect(result?.url).toBe('https://www.npmjs.com/package/react');
    expect(result?.summary).toContain('react');
  });

  it('returns likely_available when registry returns 404', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 404 }));
    const orchestrator = new CheckOrchestrator([new NpmChecker()], {
      fetchFn,
    });

    const [result] = await orchestrator.run('definitely-unused-pkg-9999');
    expect(result?.status).toBe('likely_available');
    expect(result?.url).toBe(
      'https://www.npmjs.com/search?q=definitely-unused-pkg-9999',
    );
  });

  it('returns uncertain on 429 rate limit or 500 error', async () => {
    const fetch429 = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 429 }));
    const [res429] = await new CheckOrchestrator([new NpmChecker()], {
      fetchFn: fetch429,
    }).run('askless');
    expect(res429?.status).toBe('uncertain');
    expect(res429?.summary).toContain('429');

    const fetch500 = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 500 }));
    const [res500] = await new CheckOrchestrator([new NpmChecker()], {
      fetchFn: fetch500,
    }).run('askless');
    expect(res500?.status).toBe('uncertain');
    expect(res500?.summary).toContain('500');
  });

  it('returns uncertain for invalid unscoped package names without fetching', async () => {
    const fetchFn = vi.fn();
    const orchestrator = new CheckOrchestrator([new NpmChecker()], {
      fetchFn,
    });

    const [result] = await orchestrator.run('.leading-dot');
    expect(result?.status).toBe('uncertain');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('returns uncertain on network failure', async () => {
    const fetchFn = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    const orchestrator = new CheckOrchestrator([new NpmChecker()], {
      fetchFn,
    });

    const [result] = await orchestrator.run('askless');
    expect(result?.status).toBe('uncertain');
    expect(result?.summary).toContain('ECONNREFUSED');
  });
});
