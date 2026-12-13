'use client';

import { useRef, useState, type ChangeEvent, type ClipboardEvent, type DragEvent } from 'react';
import { ScanLine, UploadCloud } from 'lucide-react';

import { cn } from '@/shared/lib/utils';

import type { ImportCopy } from './import-copy';

/** Formats bytes as KB or MB, the units the 10MB limit is quoted in. */
export function formatFileSize(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** The file in a drop or a paste, or null when there is only text. */
export function droppedFile(data: DataTransfer | null) {
  const file = data?.files?.[0];
  return file && !file.size ? null : (file ?? null);
}

function hasFiles(event: DragEvent) {
  return Array.from(event.dataTransfer.types).includes('Files');
}

/**
 * Call this from the `onPaste` of whatever contains the paste textarea: a
 * copied screenshot or PDF file then starts an import instead of being pasted
 * as text.
 */
export function importPastedFile(
  event: ClipboardEvent<HTMLElement>,
  onFile: (file: File) => void
) {
  const file = droppedFile(event.clipboardData);
  if (!file) return;
  event.preventDefault();
  onFile(file);
}

const ACCEPT = '.pdf,.docx,.png,.jpg,.jpeg,.webp,.bmp,.txt,.md';

/**
 * The file input itself covers the whole area, so the native focus ring
 * belongs to it (`focus-within`) and clicking anywhere opens the picker.
 */
export function ResumeImportDropzone({
  copy,
  disabled = false,
  compact = false,
  onFile,
}: {
  copy: ImportCopy;
  disabled?: boolean;
  compact?: boolean;
  onFile: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  // dragenter/leave fire for every child; a counter keeps the highlight on.
  const depth = useRef(0);
  const [dragging, setDragging] = useState(false);

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file && !disabled) onFile(file);
  }

  return (
    <div
      data-dragging={dragging || undefined}
      onDragEnter={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        depth.current += 1;
        setDragging(true);
      }}
      onDragOver={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
      }}
      onDragLeave={(event) => {
        if (!hasFiles(event)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setDragging(false);
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) return;
        // Also stops the browser from handing the file to the input below.
        event.preventDefault();
        depth.current = 0;
        setDragging(false);
        const file = droppedFile(event.dataTransfer);
        if (file && !disabled) onFile(file);
      }}
      className={cn(
        'focus-within:ring-ring relative rounded-xl border border-dashed text-center transition focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-offset-background',
        compact ? 'p-4' : 'p-6 sm:p-8',
        dragging
          ? 'border-blue-500 bg-blue-50 dark:border-blue-400 dark:bg-blue-950/40'
          : 'border-blue-300 bg-blue-50/40 dark:border-blue-500/30 dark:bg-blue-950/10',
        disabled && 'opacity-80'
      )}
    >
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        disabled={disabled}
        aria-label={`${copy.dropTitle}。${copy.dropHint}`}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        onChange={pick}
      />
      <span aria-hidden="true" className="pointer-events-none flex flex-col items-center gap-3">
        <span className="flex size-12 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
          <UploadCloud className="size-5" />
        </span>
        <span className="space-y-1">
          <span className="block font-semibold">{copy.dropTitle}</span>
          <span className="text-muted-foreground block text-sm">{copy.dropHint}</span>
        </span>
        <span className="inline-flex h-9 items-center gap-2 rounded-md border bg-background px-4 text-sm font-medium shadow-xs dark:bg-input/30 dark:border-input">
          <ScanLine className="size-4" />
          {copy.chooseFile}
        </span>
      </span>
    </div>
  );
}
