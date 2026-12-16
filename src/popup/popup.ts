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
  dns: 'DNS',
  search_api: 'Search API',
  manual_only: 'Manual',
};

const checkers = createPhase1Checkers();
const orchestrator = new CheckOrchestrator(checkers);

const form = document.getElementById('search-form') as HTMLFormElement;
const input = document.getElementById('name-input') as HTMLInputElement;
const cancelBtn = document.getElementById('cancel-btn') as HTMLButtonElement;
const copyBtn = document.getElementById('copy-btn') as HTMLButtonElement;
const statusBar = document.getElementById('status-bar') as HTMLDivElement;
const resultsEl = document.getElementById('results') as HTMLElement;

const rowElements = new Map<string, HTMLDivElement>();
const currentResults = new Map<string, CheckResult>();
let activeRunId = 0;
let lastQuery = '';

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

function cancelCurrentSearch(): void {
  activeRunId++;
  orchestrator.cancelActive();
  cancelBtn.hidden = true;
}

cancelBtn.addEventListener('click', () => {
  cancelCurrentSearch();
  statusBar.hidden = false;
  statusBar.textContent = 'Search cancelled.';
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !cancelBtn.hidden) {
    cancelCurrentSearch();
    statusBar.hidden = false;
    statusBar.textContent = 'Search cancelled.';
  }
});

copyBtn.addEventListener('click', async () => {
  if (currentResults.size === 0) return;
  const lines = [`# isavailable: ${lastQuery}`, ''];
  for (const checker of checkers) {
    const res = currentResults.get(checker.id);
    if (!res) continue;
    const status = STATUS_LABELS[res.status];
    const linkPart = res.url ? ` (${res.url})` : '';
    lines.push(`- **${res.platformName}**: ${status} — ${res.summary}${linkPart}`);
  }
  try {
    await navigator.clipboard.writeText(lines.join('\n'));
    copyBtn.textContent = 'Copied!';
    setTimeout(() => {
      copyBtn.textContent = 'Copy summary';
    }, 1500);
  } catch {
    copyBtn.textContent = 'Copy failed';
  }
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const normalized = normalizeProjectName(input.value);
  if (!normalized) {
    statusBar.hidden = false;
    statusBar.textContent = 'Enter a valid project name to check.';
    copyBtn.hidden = true;
    cancelBtn.hidden = true;
    resultsEl.replaceChildren();
    return;
  }

  const runId = ++activeRunId;
  lastQuery = normalized.trimmed;
  cancelBtn.hidden = false;
  copyBtn.hidden = true;
  renderPendingRows();
  updateStatusBar();

  void orchestrator
    .run(normalized.trimmed, {
      onResult(result) {
        if (runId !== activeRunId) return;
        currentResults.set(result.platformId, result);
        renderResultRow(result);
        updateStatusBar();
        copyBtn.hidden = currentResults.size === 0;
      },
    })
    .finally(() => {
      if (runId === activeRunId) {
        cancelBtn.hidden = true;
      }
    });
});
