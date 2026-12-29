import { describe, expect, it, vi } from 'vitest';
import {
  formatMarkdownReport,
  parseCliArgs,
  runChecksForNames,
} from '../../src/cli/check.ts';

describe('parseCliArgs', () => {
  it('parses multiple candidate names and flags', () => {
    expect(
      parseCliArgs(['askless', 'asklessapp', '--json', '--timeout', '5000']),
    ).toEqual({
      names: ['askless', 'asklessapp'],
      json: true,
      help: false,
      timeoutMs: 5000,
    });
  });

  it('supports --timeout=<ms> and --help', () => {
    expect(parseCliArgs(['--help', '--timeout=2500', 'demo'])).toEqual({
      names: ['demo'],
      json: false,
      help: true,
      timeoutMs: 2500,
    });
  });

  it('throws on unknown flags or invalid timeout', () => {
    expect(() => parseCliArgs(['--bogus'])).toThrow(/Unknown option/);
    expect(() => parseCliArgs(['--timeout', '0'])).toThrow(/Invalid value/);
    expect(() => parseCliArgs(['--timeout=abc'])).toThrow(/Invalid value/);
  });
});

describe('formatMarkdownReport', () => {
  it('renders a table with status, method, escaped pipes, links, and honesty disclaimer', () => {
    const md = formatMarkdownReport([
      {
        query: 'askless',
        slug: 'askless',
        results: [
          {
            platformId: 'npm',
            platformName: 'npm',
            status: 'taken',
            method: 'direct_api',
            summary: 'Package "askless" | published',
            url: 'https://www.npmjs.com/package/askless',
            checkedAt: '2026-12-29T00:00:00.000Z',
          },
          {
            platformId: 'reddit',
            platformName: 'Reddit',
            status: 'uncertain',
            method: 'manual_only',
            summary: 'Manual check required.',
            url: null,
            checkedAt: '2026-12-29T00:00:00.000Z',
          },
        ],
      },
    ]);

    expect(md).toContain('## askless (slug: `askless`)');
    expect(md).toContain('**Taken**');
    expect(md).toContain('`direct_api`');
    expect(md).toContain('Package "askless" \\| published');
    expect(md).toContain('[Verify](https://www.npmjs.com/package/askless)');
    expect(md).toContain('| Reddit | **Uncertain** | `manual_only` | Manual check required. | — |');
    expect(md).toContain('**Likely Available** is not a guarantee');
  });
});

describe('runChecksForNames', () => {
  it('skips blank names and returns normalized reports for multiple valid names', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 404 }));

    const reports = await runChecksForNames(
      ['   ', 'First Name', 'second-name'],
      5000,
      fetchFn,
    );

    expect(reports).toHaveLength(2);
    expect(reports[0]?.query).toBe('First Name');
    expect(reports[0]?.slug).toBe('first-name');
    expect(reports[1]?.query).toBe('second-name');
    expect(reports[1]?.slug).toBe('second-name');
    expect(reports[0]?.results.length).toBeGreaterThan(0);
  });
});
