import { describe, expect, it, vi } from 'vitest';
import {
  RdapBootstrapResolver,
  RdapDomainChecker,
  parseIanaBootstrap,
} from '../../src/checkers/rdap.ts';
import { CheckOrchestrator } from '../../src/core/orchestrator.ts';

const MOCK_BOOTSTRAP = {
  services: [
    [['com', 'net'], ['https://rdap.verisign.com/com/v1/']],
    [['org'], ['https://rdap.publicinterestregistry.org/rdap/']],
  ],
};

describe('parseIanaBootstrap', () => {
  it('maps TLDs to normalized HTTPS base URLs', () => {
    const map = parseIanaBootstrap(MOCK_BOOTSTRAP);
    expect(map.get('com')).toBe('https://rdap.verisign.com/com/v1');
    expect(map.get('org')).toBe('https://rdap.publicinterestregistry.org/rdap');
    expect(map.get('ai')).toBeUndefined();
  });
});

describe('RdapDomainChecker', () => {
  it('returns taken when authoritative RDAP returns 200 with domain object', async () => {
    const fetchFn = vi.fn().mockImplementation((url: string) => {
      if (url.includes('data.iana.org')) {
        return Promise.resolve(
          new Response(JSON.stringify(MOCK_BOOTSTRAP), { status: 200 }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({ objectClassName: 'domain', ldhName: 'example.com' }),
          { status: 200 },
        ),
      );
    });

    const checker = new RdapDomainChecker('com', new RdapBootstrapResolver());
    const [result] = await new CheckOrchestrator([checker], { fetchFn }).run(
      'example',
    );

    expect(result?.status).toBe('taken');
    expect(result?.url).toContain('example.com');
  });

  it('returns likely_available when authoritative RDAP returns 404', async () => {
    const fetchFn = vi.fn().mockImplementation((url: string) => {
      if (url.includes('data.iana.org')) {
        return Promise.resolve(
          new Response(JSON.stringify(MOCK_BOOTSTRAP), { status: 200 }),
        );
      }
      return Promise.resolve(new Response(null, { status: 404 }));
    });

    const checker = new RdapDomainChecker('org', new RdapBootstrapResolver());
    const [result] = await new CheckOrchestrator([checker], { fetchFn }).run(
      'askless',
    );

    expect(result?.status).toBe('likely_available');
  });

  it('returns uncertain when TLD is missing from IANA bootstrap', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(MOCK_BOOTSTRAP), { status: 200 }),
    );

    const checker = new RdapDomainChecker('ai', new RdapBootstrapResolver());
    const [result] = await new CheckOrchestrator([checker], { fetchFn }).run(
      'askless',
    );

    expect(result?.status).toBe('uncertain');
    expect(result?.summary).toContain('No authoritative RDAP service');
  });

  it('returns uncertain on invalid DNS label without fetching', async () => {
    const fetchFn = vi.fn();
    const checker = new RdapDomainChecker('com', new RdapBootstrapResolver());
    const [result] = await new CheckOrchestrator([checker], { fetchFn }).run(
      'ask_less',
    );

    expect(result?.status).toBe('uncertain');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('returns uncertain on RDAP 429 or malformed JSON', async () => {
    const fetch429 = vi.fn().mockImplementation((url: string) => {
      if (url.includes('data.iana.org')) {
        return Promise.resolve(
          new Response(JSON.stringify(MOCK_BOOTSTRAP), { status: 200 }),
        );
      }
      return Promise.resolve(new Response(null, { status: 429 }));
    });

    const checker1 = new RdapDomainChecker('com', new RdapBootstrapResolver());
    const [res429] = await new CheckOrchestrator([checker1], {
      fetchFn: fetch429,
    }).run('askless');
    expect(res429?.status).toBe('uncertain');

    const fetchBadJson = vi.fn().mockImplementation((url: string) => {
      if (url.includes('data.iana.org')) {
        return Promise.resolve(
          new Response(JSON.stringify(MOCK_BOOTSTRAP), { status: 200 }),
        );
      }
      return Promise.resolve(new Response('not-json', { status: 200 }));
    });

    const checker2 = new RdapDomainChecker('com', new RdapBootstrapResolver());
    const [resBad] = await new CheckOrchestrator([checker2], {
      fetchFn: fetchBadJson,
    }).run('askless');
    expect(resBad?.status).toBe('uncertain');
  });
});
