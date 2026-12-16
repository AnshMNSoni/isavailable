import { describe, expect, it, vi } from 'vitest';
import { PypiChecker, normalizePypiName } from '../../src/checkers/pypi.ts';
import { CheckOrchestrator } from '../../src/core/orchestrator.ts';

describe('normalizePypiName', () => {
  it('applies PEP 503 normalization', () => {
    expect(normalizePypiName('My_Cool..Pkg')).toBe('my-cool-pkg');
  });
});

describe('PypiChecker', () => {
  it('returns taken when PyPI returns 200 with valid info.name', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ info: { name: 'requests' } }), {
        status: 200,
      }),
    );
    const orchestrator = new CheckOrchestrator([new PypiChecker()], {
      fetchFn,
    });

    const [result] = await orchestrator.run('requests');
    expect(result?.status).toBe('taken');
    expect(result?.url).toBe('https://pypi.org/project/requests/');
  });

  it('queries PEP 503 normalized name', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 404 }));
    const orchestrator = new CheckOrchestrator([new PypiChecker()], {
      fetchFn,
    });

    const [result] = await orchestrator.run('ask_less');
    expect(fetchFn).toHaveBeenCalledWith(
      'https://pypi.org/pypi/ask-less/json',
      expect.any(Object),
    );
    expect(result?.status).toBe('likely_available');
  });

  it('returns uncertain on malformed JSON or unexpected 200 shape', async () => {
    const fetchMalformed = vi
      .fn()
      .mockResolvedValue(new Response('not-json', { status: 200 }));
    const [resMalformed] = await new CheckOrchestrator([new PypiChecker()], {
      fetchFn: fetchMalformed,
    }).run('askless');
    expect(resMalformed?.status).toBe('uncertain');

    const fetchUnexpected = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    const [resUnexpected] = await new CheckOrchestrator([new PypiChecker()], {
      fetchFn: fetchUnexpected,
    }).run('askless');
    expect(resUnexpected?.status).toBe('uncertain');
  });

  it('returns uncertain on 429 rate limit', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 429 }));
    const [result] = await new CheckOrchestrator([new PypiChecker()], {
      fetchFn,
    }).run('askless');
    expect(result?.status).toBe('uncertain');
  });

  it('returns uncertain for invalid PyPI names without fetching', async () => {
    const fetchFn = vi.fn();
    const [result] = await new CheckOrchestrator([new PypiChecker()], {
      fetchFn,
    }).run('-invalid-');
    expect(result?.status).toBe('uncertain');
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
