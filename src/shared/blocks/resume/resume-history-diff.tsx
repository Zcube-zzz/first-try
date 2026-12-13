'use client';

import { useMemo, useState } from 'react';
import { History, RotateCcw, Trash2 } from 'lucide-react';

import { Button } from '@/shared/components/ui/button';
import {
  computeLineDiff,
  type ResumeHistoryEntry,
} from './resume-history';

export function BeforeAfterDiff({
  original,
  optimized,
  locale,
}: {
  original: string;
  optimized: string;
  locale: 'zh' | 'en';
}) {
  const isZh = locale === 'zh';
  const [onlyChanges, setOnlyChanges] = useState(false);

  const lines = useMemo(
    () => computeLineDiff(original, optimized),
    [original, optimized]
  );

  const stats = useMemo(() => {
    let added = 0;
    let removed = 0;
    for (const line of lines) {
      if (line.kind === 'added') added++;
      else if (line.kind === 'removed') removed++;
    }
    return { added, removed };
  }, [lines]);

  const visible = onlyChanges
    ? lines.filter((line) => line.kind !== 'same')
    : lines;

  if (!original.trim() || !optimized.trim()) return null;

  return (
    <div className="mt-6 rounded-xl border bg-slate-50/70 p-4 dark:bg-zinc-900/60">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">
            {isZh ? '改前 / 改后逐行对比' : 'Before / After Comparison'}
          </h3>
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            +{stats.added}
          </span>
          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
            -{stats.removed}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setOnlyChanges((prev) => !prev)}
          className="text-muted-foreground hover:text-foreground text-xs underline"
        >
          {onlyChanges
            ? isZh
              ? '显示全部行'
              : 'Show all lines'
            : isZh
              ? '仅看改动行'
              : 'Show changes only'}
        </button>
      </div>
      {visible.length === 0 ? (
        <p className="text-muted-foreground text-xs">
          {isZh ? '当前改前与改后内容一致。' : 'No line differences detected.'}
        </p>
      ) : (
        <div className="max-h-80 space-y-1 overflow-y-auto rounded-lg border bg-white p-3 font-mono text-xs leading-5 dark:bg-zinc-950">
          {visible.map((line, index) => (
            <div
              key={`${line.kind}-${index}`}
              className={
                line.kind === 'added'
                  ? 'rounded bg-emerald-50 px-2 py-0.5 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200'
                  : line.kind === 'removed'
                    ? 'rounded bg-rose-50 px-2 py-0.5 text-rose-900 line-through decoration-rose-400/70 dark:bg-rose-950/50 dark:text-rose-200'
                    : 'text-muted-foreground px-2 py-0.5'
              }
            >
              <span className="mr-2 select-none font-bold">
                {line.kind === 'added'
                  ? '+'
                  : line.kind === 'removed'
                    ? '-'
                    : ' '}
              </span>
              {line.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ResumeHistoryPanel({
  entries,
  locale,
  onRestore,
  onDelete,
  onClear,
}: {
  entries: ResumeHistoryEntry[];
  locale: 'zh' | 'en';
  onRestore: (entry: ResumeHistoryEntry) => void;
  onDelete: (id: string) => void;
  onClear: () => void;
}) {
  const isZh = locale === 'zh';
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (entries.length === 0) return null;

  return (
    <section className="rounded-xl border bg-white p-6 shadow-xs dark:bg-zinc-950">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <History className="text-muted-foreground size-4" />
          <h2 className="text-base font-semibold">
            {isZh ? '本地历史记录' : 'Local History'}
          </h2>
          <span className="text-muted-foreground text-xs">
            {isZh
              ? '仅保存在当前浏览器，不上传服务器'
              : 'Saved locally in this browser only'}
          </span>
        </div>
        <Button variant="ghost" size="sm" onClick={onClear}>
          <Trash2 className="size-3.5" />
          {isZh ? '清空记录' : 'Clear all'}
        </Button>
      </div>
      <div className="space-y-3">
        {entries.map((entry) => {
          const isExpanded = expandedId === entry.id;
          const timeStr = new Date(entry.createdAt).toLocaleString(
            isZh ? 'zh-CN' : 'en-US',
            {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            }
          );
          return (
            <div
              key={entry.id}
              className="rounded-lg border p-3.5 text-sm dark:border-zinc-800"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    {entry.targetRole || (isZh ? '未命名岗位' : 'Untitled role')}
                  </span>
                  {typeof entry.score === 'number' ? (
                    <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-800 dark:bg-blue-950/60 dark:text-blue-200">
                      {entry.score} / 100
                    </span>
                  ) : null}
                  <span className="text-muted-foreground text-xs">
                    {timeStr}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {entry.optimizedResume ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setExpandedId(isExpanded ? null : entry.id)
                      }
                    >
                      {isExpanded
                        ? isZh
                          ? '收起对比'
                          : 'Hide diff'
                        : isZh
                          ? '改前/改后对比'
                          : 'Compare'}
                    </Button>
                  ) : null}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onRestore(entry)}
                  >
                    <RotateCcw className="size-3.5" />
                    {isZh ? '恢复原文' : 'Restore'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={isZh ? '删除记录' : 'Delete entry'}
                    onClick={() => onDelete(entry.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
              {entry.summary ? (
                <p className="text-muted-foreground mt-1.5 line-clamp-2 text-xs">
                  {entry.summary}
                </p>
              ) : null}
              {isExpanded && entry.optimizedResume ? (
                <BeforeAfterDiff
                  original={entry.originalResume}
                  optimized={entry.optimizedResume}
                  locale={locale}
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
