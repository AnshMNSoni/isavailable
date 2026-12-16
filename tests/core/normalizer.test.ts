import { describe, expect, it } from 'vitest';
import {
  normalizeCheckerError,
  normalizeProjectName,
  normalizeResult,
  sanitizeUrl,
} from '../../src/core/normalizer.ts';

describe('normalizeProjectName', () => {
  it('trims whitespace and creates a lowercase hyphenated slug', () => {
    expect(normalizeProjectName('  My Cool App  ')).toEqual({
      raw: '  My Cool App  ',
      trimmed: 'My Cool App',
      slug: 'my-cool-app',
    });
  });

  it('strips unsupported characters from the slug while keeping dots, hyphens, and underscores', () => {
    expect(normalizeProjectName('ask_less.io!')).toEqual({
      raw: 'ask_less.io!',
      trimmed: 'ask_less.io!',
      slug: 'ask_less.io',
    });
  });

  it('returns null for empty or symbol-only input', () => {
    expect(normalizeProjectName('   ')).toBeNull();
    expect(normalizeProjectName('!!!')).toBeNull();
  });
});

describe('sanitizeUrl', () => {
  it('allows http and https URLs', () => {
    expect(sanitizeUrl('https://github.com/askless')).toBe(
      'https://github.com/askless',
    );
    expect(sanitizeUrl('http://example.com')).toBe('http://example.com/');
  });

  it('rejects javascript: and invalid URLs', () => {
    expect(sanitizeUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeUrl('not a url')).toBeNull();
    expect(sanitizeUrl(undefined)).toBeNull();
  });
});

describe('normalizeResult', () => {
  it('fills default timestamp and trims summary', () => {
    const res = normalizeResult({
      platformId: 'npm',
      platformName: 'npm',
      status: 'taken',
      method: 'direct_api',
      summary: '  Package exists  ',
      url: 'https://www.npmjs.com/package/react',
    });

    expect(res.summary).toBe('Package exists');
    expect(res.url).toBe('https://www.npmjs.com/package/react');
    expect(() => new Date(res.checkedAt).toISOString()).not.toThrow();
  });
});

describe('normalizeCheckerError', () => {
  it('maps TimeoutError to uncertain with timeout message', () => {
    const res = normalizeCheckerError(
      'npm',
      'npm',
      'direct_api',
      new DOMException('Timed out', 'TimeoutError'),
      'https://www.npmjs.com/package/foo',
    );

    expect(res.status).toBe('uncertain');
    expect(res.summary).toContain('timed out');
    expect(res.url).toBe('https://www.npmjs.com/package/foo');
  });

  it('maps generic errors to uncertain', () => {
    const res = normalizeCheckerError(
      'pypi',
      'PyPI',
      'direct_api',
      new Error('Network down'),
    );

    expect(res.status).toBe('uncertain');
    expect(res.summary).toContain('Network down');
  });
});
