export type AvailabilityStatus = 'taken' | 'likely_available' | 'uncertain';

export type CheckMethod =
  | 'direct_api'
  | 'rdap'
  | 'dns'
  | 'search_api'
  | 'manual_only';

export interface RawCheckResult {
  platformId: string;
  platformName: string;
  status: AvailabilityStatus;
  method: CheckMethod;
  summary: string;
  url?: string;
  checkedAt?: string;
}

export interface CheckResult {
  platformId: string;
  platformName: string;
  status: AvailabilityStatus;
  method: CheckMethod;
  summary: string;
  url: string | null;
  checkedAt: string;
}

export interface NormalizedQuery {
  raw: string;
  trimmed: string;
  /** Lowercased slug suitable for package registries, handles, and domain labels. */
  slug: string;
}

export interface CheckerContext {
  signal: AbortSignal;
  fetchFn: typeof fetch;
  timeoutMs: number;
}

export interface PlatformChecker {
  readonly id: string;
  readonly name: string;
  readonly method: CheckMethod;
  check(query: NormalizedQuery, context: CheckerContext): Promise<RawCheckResult>;
}
