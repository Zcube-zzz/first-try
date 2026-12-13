'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { createResumeImportApi } from './import-client';
import {
  createImportRunner,
  type ImportRunner,
  type ResumeImportSnapshot,
} from './import-runner';

export interface ResumeImportController {
  /** Null when no import is on screen. */
  snapshot: ResumeImportSnapshot | null;
  /** The runner behind `snapshot`; null when no import is on screen. */
  runner: ImportRunner | null;
  start(file: File): void;
  /** Takes the import off the screen and stops whatever it was doing. */
  dismiss(): void;
}

/** Keeps the import state machine in React state. */
export function useResumeImport(locale: 'zh' | 'en'): ResumeImportController {
  const [runner, setRunner] = useState<ImportRunner | null>(null);
  const [snapshot, setSnapshot] = useState<ResumeImportSnapshot | null>(null);
  const active = useRef<ImportRunner | null>(null);

  useEffect(() => {
    if (!runner) return;
    // Only the runner on screen may write state: a replaced runner can still
    // report its cancellation before its subscription is removed.
    return runner.subscribe((next) => {
      if (active.current === runner) setSnapshot(next);
    });
  }, [runner]);

  // Navigating away mid-import must not leave a request running.
  useEffect(
    () => () => {
      active.current?.cancel();
      active.current = null;
    },
    []
  );

  const start = useCallback(
    (file: File) => {
      active.current?.cancel();
      const created = createImportRunner({
        file,
        api: createResumeImportApi(),
        locale,
      });
      active.current = created;
      setSnapshot(null);
      setRunner(created);
      void created.start();
    },
    [locale]
  );

  const dismiss = useCallback(() => {
    active.current?.cancel();
    active.current = null;
    setRunner(null);
    setSnapshot(null);
  }, []);

  return { snapshot, runner, start, dismiss };
}
