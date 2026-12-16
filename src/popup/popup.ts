import { createPhase1Checkers } from '../checkers/index.ts';
import { normalizeProjectName } from '../core/normalizer.ts';
import { CheckOrchestrator } from '../core/orchestrator.ts';
import type { AvailabilityStatus, CheckMethod, CheckResult } from '../core/types.ts';

const STATUS_LABELS: Record<AvailabilityStatus, string> = {
  taken: 'Taken',
  likely_available: 'Likely Available',
  uncertain: 'Uncertain',
};

const METHOD_LABELS: Record<CheckMethod, string> = {
  direct_api: 'Direct API',
  rdap: 'RDAP',
  search_api: 'Search API',
  manual_only: 'Manual',
};

const checkers = createPhase1Checkers();
const orchestrator = new CheckOrchestrator(checkers);

const form = document.getElementById('search-form') as HTMLFormElement;
const input = document.getElementById('name-input') as HTMLInputElement;
const statusBar = document.getElementById('status-bar') as HTMLDivElement;
const resultsEl = document.getElementById('results') as HTMLElement;

const rowElements = new Map<string, HTMLDivElement>();
const currentResults = new Map<string, CheckResult>();
let activeRunId = 0;

function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
}

function updateStatusBar(): void {
  const total = checkers.length;
  let taken = 0;
  let available = 0;
  let uncertain = 0;

  for (const res of currentResults.values()) {
    if (res.status === 'taken') taken++;
    else if (res.status === 'likely_available') available++;
    else uncertain++;
  }

  const pending = total - currentResults.size;
  statusBar.hidden = false;
  statusBar.textContent =
    `Taken: ${taken}  •  Likely Available: ${available}  •  Uncertain: ${uncertain}` +
    (pending > 0 ? `  •  Checking: ${pending}` : '');
}

function renderPendingRows(): void {
  resultsEl.replaceChildren();
  rowElements.clear();
  currentResults.clear();

  for (const checker of checkers) {
    const row = document.createElement('div');
    row.className = 'row';

    const top = document.createElement('div');
    top.className = 'row-top';

    const nameSpan = document.createElement('span');
    nameSpan.className = 'platform-name';
    nameSpan.textContent = checker.name;

    const badge = document.createElement('span');
    badge.className = 'badge badge-checking';
    badge.textContent = 'Checking…';

    top.append(nameSpan, badge);

    const summary = document.createElement('div');
    summary.className = 'row-summary';
    summary.textContent = 'Waiting for response…';

    row.append(top, summary);
    resultsEl.append(row);
    rowElements.set(checker.id, row);
  }
}

function renderResultRow(result: CheckResult): void {
  const row = rowElements.get(result.platformId);
  if (!row) return;

  row.replaceChildren();

  const top = document.createElement('div');
  top.className = 'row-top';

  const nameSpan = document.createElement('span');
  nameSpan.className = 'platform-name';
  nameSpan.textContent = result.platformName;

  const badge = document.createElement('span');
  badge.className = `badge badge-${result.status}`;
  badge.textContent = STATUS_LABELS[result.status];

  top.append(nameSpan, badge);

  const summary = document.createElement('div');
  summary.className = 'row-summary';
  summary.textContent = result.summary;

  const meta = document.createElement('div');
  meta.className = 'row-meta';

  const infoSpan = document.createElement('span');
  const timeStr = formatTime(result.checkedAt);
  infoSpan.textContent = `${METHOD_LABELS[result.method]}${timeStr ? ` • ${timeStr}` : ''}`;

  meta.append(infoSpan);

  if (result.url) {
    const link = document.createElement('a');
    link.href = result.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Verify ↗';
    meta.append(link);
  }

  row.append(top, summary, meta);
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const normalized = normalizeProjectName(input.value);
  if (!normalized) {
    statusBar.hidden = false;
    statusBar.textContent = 'Enter a valid project name to check.';
    resultsEl.replaceChildren();
    return;
  }

  const runId = ++activeRunId;
  renderPendingRows();
  updateStatusBar();

  void orchestrator.run(normalized.trimmed, {
    onResult(result) {
      if (runId !== activeRunId) return;
      currentResults.set(result.platformId, result);
      renderResultRow(result);
      updateStatusBar();
    },
  });
});
