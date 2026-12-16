import type { CheckResult, NormalizedQuery, RawCheckResult } from './types.ts';

/**
 * Normalizes a raw user-entered project name into a trimmed form and a
 * lowercased slug (replacing whitespace with hyphens).
 * Returns null if the input is empty after trimming.
 */
export function normalizeProjectName(raw: string): NormalizedQuery | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const slug = trimmed
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9._-]/g, '');

  if (!slug) {
    return null;
  }

  return {
    raw,
    trimmed,
    slug,
  };
}

/**
 * Validates that a URL string is an http/https URL; returns null otherwise.
 */
export function sanitizeUrl(url: string | undefined): string | null {
  if (!url) {
    return null;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Normalizes a raw checker output into a consistent CheckResult.
 */
export function normalizeResult(raw: RawCheckResult): CheckResult {
  return {
    platformId: raw.platformId,
    platformName: raw.platformName,
    status: raw.status,
    method: raw.method,
    summary: raw.summary.trim() || 'No details provided.',
    url: sanitizeUrl(raw.url),
    checkedAt: raw.checkedAt ?? new Date().toISOString(),
  };
}

/**
 * Converts an unexpected error or timeout from a checker into a safe
 * 'uncertain' CheckResult so failures never masquerade as availability.
 */
export function normalizeCheckerError(
  platformId: string,
  platformName: string,
  method: RawCheckResult['method'],
  error: unknown,
  fallbackUrl?: string,
): CheckResult {
  const isTimeout =
    error instanceof DOMException && error.name === 'TimeoutError';
  const isAbort =
    error instanceof DOMException && error.name === 'AbortError';

  let summary: string;
  if (isTimeout) {
    summary = 'Request timed out before the platform responded.';
  } else if (isAbort) {
    summary = 'Check was cancelled.';
  } else if (error instanceof Error && error.message) {
    summary = `Check failed: ${error.message}`;
  } else {
    summary = 'Check failed due to an unexpected error.';
  }

  return normalizeResult({
    platformId,
    platformName,
    status: 'uncertain',
    method,
    summary,
    url: fallbackUrl,
  });
}
