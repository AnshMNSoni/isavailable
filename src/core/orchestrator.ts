import {
  normalizeCheckerError,
  normalizeProjectName,
  normalizeResult,
} from './normalizer.ts';
import type {
  CheckerContext,
  CheckResult,
  NormalizedQuery,
  PlatformChecker,
} from './types.ts';

export interface OrchestratorOptions {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export interface RunChecksOptions {
  onResult?: (result: CheckResult) => void;
}

const DEFAULT_TIMEOUT_MS = 10_000;

/**
 * Coordinates parallel execution of independent PlatformCheckers,
 * handles cancellation of superseded searches, enforces per-checker
 * timeouts, and emits normalized results progressively as each settles.
 */
export class CheckOrchestrator {
  private readonly checkers: PlatformChecker[];
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;
  private activeController: AbortController | null = null;

  constructor(checkers: PlatformChecker[], options: OrchestratorOptions = {}) {
    this.checkers = [...checkers];
    this.fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis);
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  getCheckers(): readonly PlatformChecker[] {
    return this.checkers;
  }

  cancelActive(): void {
    if (this.activeController) {
      this.activeController.abort();
      this.activeController = null;
    }
  }

  async run(
    rawInput: string,
    options: RunChecksOptions = {},
  ): Promise<CheckResult[]> {
    const query = normalizeProjectName(rawInput);
    if (!query) {
      return [];
    }

    this.cancelActive();
    const runController = new AbortController();
    this.activeController = runController;

    const tasks = this.checkers.map((checker) =>
      this.executeSingleChecker(checker, query, runController.signal).then(
        (result) => {
          if (!runController.signal.aborted) {
            options.onResult?.(result);
          }
          return result;
        },
      ),
    );

    const results = await Promise.all(tasks);

    if (this.activeController === runController) {
      this.activeController = null;
    }

    return results;
  }

  private async executeSingleChecker(
    checker: PlatformChecker,
    query: NormalizedQuery,
    parentSignal: AbortSignal,
  ): Promise<CheckResult> {
    const timeoutController = new AbortController();
    const timer = setTimeout(() => {
      timeoutController.abort(new DOMException('Timed out', 'TimeoutError'));
    }, this.timeoutMs);

    const onParentAbort = () => {
      timeoutController.abort(
        parentSignal.reason ?? new DOMException('Aborted', 'AbortError'),
      );
    };

    if (parentSignal.aborted) {
      clearTimeout(timer);
      return normalizeCheckerError(
        checker.id,
        checker.name,
        checker.method,
        new DOMException('Aborted', 'AbortError'),
      );
    }

    parentSignal.addEventListener('abort', onParentAbort, { once: true });

    const context: CheckerContext = {
      signal: timeoutController.signal,
      fetchFn: this.fetchFn,
      timeoutMs: this.timeoutMs,
    };

    try {
      const raw = await checker.check(query, context);
      return normalizeResult(raw);
    } catch (error) {
      const reason = timeoutController.signal.aborted
        ? timeoutController.signal.reason
        : error;
      return normalizeCheckerError(
        checker.id,
        checker.name,
        checker.method,
        reason ?? error,
      );
    } finally {
      clearTimeout(timer);
      parentSignal.removeEventListener('abort', onParentAbort);
    }
  }
}
