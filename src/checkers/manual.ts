import type {
  CheckerContext,
  NormalizedQuery,
  PlatformChecker,
  RawCheckResult,
} from '../core/types.ts';

export interface ManualPlatformSpec {
  id: string;
  name: string;
  buildUrl: (query: NormalizedQuery) => string;
  summary: string;
}

export class ManualVerificationChecker implements PlatformChecker {
  readonly id: string;
  readonly name: string;
  readonly method = 'manual_only' as const;
  private readonly spec: ManualPlatformSpec;

  constructor(spec: ManualPlatformSpec) {
    this.id = spec.id;
    this.name = spec.name;
    this.spec = spec;
  }

  async check(
    query: NormalizedQuery,
    _context: CheckerContext,
  ): Promise<RawCheckResult> {
    return {
      platformId: this.id,
      platformName: this.name,
      status: 'uncertain',
      method: this.method,
      summary: this.spec.summary,
      url: this.spec.buildUrl(query),
    };
  }
}

export const PHASE1_MANUAL_PLATFORMS: readonly ManualPlatformSpec[] = [
  {
    id: 'reddit',
    name: 'Reddit',
    buildUrl: (q) =>
      `https://www.reddit.com/search/?q=${encodeURIComponent(q.trimmed)}`,
    summary:
      'Manual check required: unauthenticated Reddit API requests are restricted.',
  },
  {
    id: 'instagram',
    name: 'Instagram',
    buildUrl: (q) =>
      `https://www.instagram.com/${encodeURIComponent(q.slug)}/`,
    summary:
      'Manual check required: Instagram blocks unauthenticated profile verification.',
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    buildUrl: (q) => `https://x.com/${encodeURIComponent(q.slug)}`,
    summary:
      'Manual check required: X restricts unauthenticated account lookups.',
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    buildUrl: (q) => `https://www.tiktok.com/@${encodeURIComponent(q.slug)}`,
    summary:
      'Manual check required: TikTok restricts unauthenticated profile checks.',
  },
];

export function createManualSocialCheckers(): ManualVerificationChecker[] {
  return PHASE1_MANUAL_PLATFORMS.map(
    (spec) => new ManualVerificationChecker(spec),
  );
}
