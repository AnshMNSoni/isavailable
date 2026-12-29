import { pathToFileURL } from 'node:url';
import { createPhase1Checkers } from '../checkers/index.ts';
import { normalizeProjectName } from '../core/normalizer.ts';
import { CheckOrchestrator } from '../core/orchestrator.ts';
import type { AvailabilityStatus, CheckResult } from '../core/types.ts';

export interface ParsedCliArgs {
  names: string[];
  json: boolean;
  help: boolean;
  timeoutMs: number;
}

export interface NameCheckReport {
  query: string;
  slug: string;
  results: CheckResult[];
}

const DEFAULT_TIMEOUT_MS = 10_000;

const STATUS_LABELS: Record<AvailabilityStatus, string> = {
  taken: 'Taken',
  likely_available: 'Likely Available',
  uncertain: 'Uncertain',
};

export function parseCliArgs(argv: readonly string[]): ParsedCliArgs {
  const names: string[] = [];
  let json = false;
  let help = false;
  let timeoutMs = DEFAULT_TIMEOUT_MS;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg) continue;

    if (arg === '--json') {
      json = true;
    } else if (arg === '-h' || arg === '--help') {
      help = true;
    } else if (arg === '--timeout') {
      const next = argv[i + 1];
      const parsed = next ? Number(next) : Number.NaN;
      if (Number.isFinite(parsed) && parsed > 0) {
        timeoutMs = parsed;
        i++;
      } else {
        throw new Error('Invalid value for --timeout. Expected a positive number (ms).');
      }
    } else if (arg.startsWith('--timeout=')) {
      const parsed = Number(arg.slice('--timeout='.length));
      if (Number.isFinite(parsed) && parsed > 0) {
        timeoutMs = parsed;
      } else {
        throw new Error('Invalid value for --timeout. Expected a positive number (ms).');
      }
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      names.push(arg);
    }
  }

  return { names, json, help, timeoutMs };
}

export function formatMarkdownReport(reports: readonly NameCheckReport[]): string {
  const sections: string[] = [];

  for (const report of reports) {
    const lines: string[] = [
      `## ${report.query} (slug: \`${report.slug}\`)`,
      '',
      '| Platform | Status | Method | Details | Verify |',
      '| :--- | :--- | :--- | :--- | :--- |',
    ];

    for (const r of report.results) {
      const status = STATUS_LABELS[r.status];
      const safeSummary = r.summary.replace(/\|/g, '\\|');
      const link = r.url ? `[Verify](${r.url})` : '—';
      lines.push(
        `| ${r.platformName} | **${status}** | \`${r.method}\` | ${safeSummary} | ${link} |`,
      );
    }

    sections.push(lines.join('\n'));
  }

  sections.push(
    '> Note: **Likely Available** is not a guarantee — reserved, premium, or unindexed names may still be unavailable. Manually verify social handles and trademarks before launching.',
  );

  return sections.join('\n\n');
}

export function getUsageText(): string {
  return [
    'Usage: node check.mjs <name> [name2 ...] [--json] [--timeout <ms>]',
    '',
    'Checks project name availability across domains (RDAP + .io DNS fallback),',
    'GitHub, npm, PyPI, Wikipedia, and provides manual links for social platforms.',
    '',
    'Options:',
    '  --json            Output structured JSON instead of Markdown',
    '  --timeout <ms>    Per-checker timeout in milliseconds (default: 10000)',
    '  -h, --help        Show this help message',
  ].join('\n');
}

export async function runChecksForNames(
  names: readonly string[],
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
  fetchFn?: typeof fetch,
): Promise<NameCheckReport[]> {
  const orchestrator = new CheckOrchestrator(createPhase1Checkers(), {
    timeoutMs,
    fetchFn,
  });

  const reports: NameCheckReport[] = [];
  for (const rawName of names) {
    const normalized = normalizeProjectName(rawName);
    if (!normalized) {
      continue;
    }
    const results = await orchestrator.run(normalized.trimmed);
    reports.push({
      query: normalized.trimmed,
      slug: normalized.slug,
      results,
    });
  }

  return reports;
}

async function main(): Promise<void> {
  let parsed: ParsedCliArgs;
  try {
    parsed = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    console.error('');
    console.error(getUsageText());
    process.exit(1);
  }

  if (parsed.help) {
    console.log(getUsageText());
    return;
  }

  if (parsed.names.length === 0) {
    console.error('Error: Please provide at least one project name.');
    console.error('');
    console.error(getUsageText());
    process.exit(1);
  }

  const reports = await runChecksForNames(parsed.names, parsed.timeoutMs);
  if (reports.length === 0) {
    console.error('Error: No valid project names provided.');
    process.exit(1);
  }

  if (parsed.json) {
    console.log(JSON.stringify(reports, null, 2));
  } else {
    console.log(formatMarkdownReport(reports));
  }
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  void main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
