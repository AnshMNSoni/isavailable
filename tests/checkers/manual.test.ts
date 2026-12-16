import { describe, expect, it } from 'vitest';
import { createManualSocialCheckers } from '../../src/checkers/manual.ts';
import { CheckOrchestrator } from '../../src/core/orchestrator.ts';

describe('ManualVerificationChecker', () => {
  it('returns uncertain with direct verification URLs for Reddit, Instagram, X, and TikTok', async () => {
    const checkers = createManualSocialCheckers();
    const results = await new CheckOrchestrator(checkers).run('askless');

    expect(results).toHaveLength(4);
    for (const res of results) {
      expect(res.status).toBe('uncertain');
      expect(res.method).toBe('manual_only');
      expect(res.url).toBeTruthy();
    }

    expect(results.find((r) => r.platformId === 'reddit')?.url).toBe(
      'https://www.reddit.com/search/?q=askless',
    );
    expect(results.find((r) => r.platformId === 'instagram')?.url).toBe(
      'https://www.instagram.com/askless/',
    );
    expect(results.find((r) => r.platformId === 'x')?.url).toBe(
      'https://x.com/askless',
    );
    expect(results.find((r) => r.platformId === 'tiktok')?.url).toBe(
      'https://www.tiktok.com/@askless',
    );
  });
});
