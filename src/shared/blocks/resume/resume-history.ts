export const RESUME_HISTORY_STORAGE_KEY = 'resumefit.history.v1';
const MAX_HISTORY_ITEMS = 10;

export interface ResumeHistoryEntry {
  id: string;
  createdAt: number;
  targetRole: string;
  score?: number;
  originalResume: string;
  optimizedResume?: string;
  summary?: string;
}

export type DiffLineKind = 'same' | 'removed' | 'added';

export interface DiffLine {
  kind: DiffLineKind;
  text: string;
}

const EMPTY_HISTORY: ResumeHistoryEntry[] = [];
const historyListeners = new Set<() => void>();
let cachedRaw: string | null | undefined = undefined;
let cachedSnapshot: ResumeHistoryEntry[] = EMPTY_HISTORY;

function notifyHistoryListeners(): void {
  cachedRaw = undefined;
  for (const listener of historyListeners) {
    listener();
  }
}

export function subscribeResumeHistory(listener: () => void): () => void {
  historyListeners.add(listener);
  return () => {
    historyListeners.delete(listener);
  };
}

export function getResumeHistoryServerSnapshot(): ResumeHistoryEntry[] {
  return EMPTY_HISTORY;
}

export function getResumeHistorySnapshot(): ResumeHistoryEntry[] {
  if (typeof window === 'undefined') return EMPTY_HISTORY;
  try {
    const raw = window.localStorage.getItem(RESUME_HISTORY_STORAGE_KEY);
    if (raw === cachedRaw) return cachedSnapshot;
    cachedRaw = raw;
    cachedSnapshot = loadResumeHistory();
    return cachedSnapshot;
  } catch {
    return EMPTY_HISTORY;
  }
}

export function loadResumeHistory(): ResumeHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RESUME_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ResumeHistoryEntry =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.createdAt === 'number' &&
          typeof item.originalResume === 'string'
      )
      .slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

function persistHistory(entries: ResumeHistoryEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      RESUME_HISTORY_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_HISTORY_ITEMS))
    );
    notifyHistoryListeners();
  } catch {
    // Ignore storage quota errors
  }
}

export function saveResumeHistoryEntry(
  input: Omit<ResumeHistoryEntry, 'id' | 'createdAt'>
): ResumeHistoryEntry[] {
  const existing = loadResumeHistory();
  const normalizedOriginal = input.originalResume.trim();
  const normalizedOptimized = input.optimizedResume?.trim() || undefined;
  if (!normalizedOriginal) return existing;

  // Deduplicate if the most recent entry has identical content
  const latest = existing[0];
  if (
    latest &&
    latest.targetRole === input.targetRole &&
    latest.originalResume === normalizedOriginal &&
    latest.optimizedResume === normalizedOptimized &&
    latest.score === input.score
  ) {
    return existing;
  }

  const entry: ResumeHistoryEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
    targetRole: input.targetRole.trim(),
    score: input.score,
    originalResume: normalizedOriginal,
    optimizedResume: normalizedOptimized,
    summary: input.summary?.trim() || undefined,
  };

  const next = [entry, ...existing].slice(0, MAX_HISTORY_ITEMS);
  persistHistory(next);
  return next;
}

export function deleteResumeHistoryEntry(id: string): ResumeHistoryEntry[] {
  const next = loadResumeHistory().filter((item) => item.id !== id);
  persistHistory(next);
  return next;
}

export function clearResumeHistory(): ResumeHistoryEntry[] {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(RESUME_HISTORY_STORAGE_KEY);
      notifyHistoryListeners();
    } catch {
      // Ignore
    }
  }
  return [];
}

function splitNonEmptyLines(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0);
}

/**
 * Lightweight line-based LCS diff for before/after resume comparison.
 * Caps DP matrix size for very large inputs to stay fast in the browser.
 */
export function computeLineDiff(beforeText: string, afterText: string): DiffLine[] {
  const a = splitNonEmptyLines(beforeText);
  const b = splitNonEmptyLines(afterText);

  if (a.length === 0 && b.length === 0) return [];
  if (a.length === 0) return b.map((text) => ({ kind: 'added', text }));
  if (b.length === 0) return a.map((text) => ({ kind: 'removed', text }));

  // Fallback for unusually long texts (> 250 lines) to avoid O(N*M) memory spikes
  if (a.length * b.length > 62500) {
    const bSet = new Set(b);
    const aSet = new Set(a);
    const result: DiffLine[] = [];
    for (const line of a) {
      result.push({ kind: bSet.has(line) ? 'same' : 'removed', text: line });
    }
    for (const line of b) {
      if (!aSet.has(line)) {
        result.push({ kind: 'added', text: line });
      }
    }
    return result;
  }

  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const diff: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      diff.push({ kind: 'same', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      diff.push({ kind: 'removed', text: a[i] });
      i++;
    } else {
      diff.push({ kind: 'added', text: b[j] });
      j++;
    }
  }
  while (i < m) {
    diff.push({ kind: 'removed', text: a[i++] });
  }
  while (j < n) {
    diff.push({ kind: 'added', text: b[j++] });
  }

  return diff;
}
