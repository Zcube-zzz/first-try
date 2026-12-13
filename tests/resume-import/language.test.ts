import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import { ResumeImportError } from '@/shared/services/resume-import/errors';
import {
  ensureOcrLanguage,
  isGzip,
  OCR_LANGUAGE_MIRRORS,
} from '@/shared/services/resume-import/ocr-language';

const model = gzipSync(randomBytes(300 * 1024));
const temporaryDirs: string[] = [];

async function workspace() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'resume-import-lang-'));
  temporaryDirs.push(root);
  return {
    root,
    cacheDir: path.join(root, 'cache'),
    langPath: path.join(root, 'pinned'),
  };
}

async function reason(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof ResumeImportError, 'a ResumeImportError');
    return error.reason;
  }
  throw new Error('expected the promise to reject');
}

function fakeFetch(
  handler: (url: string, init: RequestInit) => Response | Promise<Response>
) {
  const calls: string[] = [];
  const impl = (async (input: string | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push(url);
    return handler(url, init);
  }) as typeof fetch;
  return { impl, calls };
}

const okModel = () => new Response(model, { status: 200 });

async function main() {
  assert.equal(isGzip(new Uint8Array([0x1f, 0x8b, 0])), true);
  assert.equal(isGzip(new Uint8Array([0x3c, 0x21])), false);
  assert.equal(isGzip(new Uint8Array()), false);

  // Unsupported language never touches the network.
  {
    const fetcher = fakeFetch(okModel);
    const { cacheDir } = await workspace();
    assert.equal(
      await reason(
        ensureOcrLanguage('fra' as never, { cacheDir, fetchImpl: fetcher.impl })
      ),
      'ocr_language_unsupported'
    );
    assert.equal(fetcher.calls.length, 0);
  }

  // An operator-pinned directory works offline and is never downloaded over.
  {
    const fetcher = fakeFetch(okModel);
    const { cacheDir, langPath } = await workspace();
    await writeFile(path.join(langPath, 'chi_sim.traineddata.gz'), model).catch(
      async () => {
        const { mkdir } = await import('node:fs/promises');
        await mkdir(langPath, { recursive: true });
        await writeFile(path.join(langPath, 'chi_sim.traineddata.gz'), model);
      }
    );
    const location = await ensureOcrLanguage('chi_sim', {
      cacheDir,
      langPath,
      fetchImpl: fetcher.impl,
    });
    assert.equal(location.dir, langPath);
    assert.equal(
      await readFile(location.file).then((b) => b.equals(model)),
      true
    );
    assert.equal(fetcher.calls.length, 0);
  }

  // A pinned directory without the model is a configuration error, not a download.
  {
    const fetcher = fakeFetch(okModel);
    const { cacheDir, langPath } = await workspace();
    const { mkdir } = await import('node:fs/promises');
    await mkdir(langPath, { recursive: true });
    assert.equal(
      await reason(
        ensureOcrLanguage('chi_sim', {
          cacheDir,
          langPath,
          fetchImpl: fetcher.impl,
        })
      ),
      'ocr_language_unavailable'
    );
    assert.equal(fetcher.calls.length, 0);
  }

  // First mirror down: fall through to the second, then cache the result.
  {
    const fetcher = fakeFetch((url) =>
      url.includes('cdn.jsdelivr.net')
        ? new Response('bad gateway', { status: 502 })
        : okModel()
    );
    const { cacheDir } = await workspace();
    const location = await ensureOcrLanguage('chi_sim', {
      cacheDir,
      fetchImpl: fetcher.impl,
    });
    assert.equal(location.dir, cacheDir);
    assert.equal(fetcher.calls.length, 2);
    assert.match(
      fetcher.calls[1],
      /^https:\/\/unpkg\.com\/@tesseract\.js-data\/chi_sim\/4\.0\.0_best_int\/chi_sim\.traineddata\.gz$/
    );
    assert.equal((await readFile(location.file)).equals(model), true);
    await ensureOcrLanguage('chi_sim', { cacheDir, fetchImpl: fetcher.impl });
    assert.equal(fetcher.calls.length, 2, 'the second call is a cache hit');
    assert.deepEqual(await readdir(cacheDir), ['chi_sim.traineddata.gz']);
  }

  // A proxy answering 200 with an HTML page is not a model: try every mirror,
  // fail clearly, and leave no partial files behind.
  {
    const fetcher = fakeFetch(
      () => new Response('<html>blocked</html>', { status: 200 })
    );
    const { cacheDir } = await workspace();
    assert.equal(
      await reason(
        ensureOcrLanguage('eng', { cacheDir, fetchImpl: fetcher.impl })
      ),
      'ocr_language_unavailable'
    );
    assert.equal(fetcher.calls.length, OCR_LANGUAGE_MIRRORS.length);
    for (const call of fetcher.calls)
      assert.match(call, /\/eng\.traineddata\.gz$/);
  }

  // A tiny or truncated file in the cache is ignored rather than trusted.
  {
    const fetcher = fakeFetch(okModel);
    const { cacheDir } = await workspace();
    const { mkdir, writeFile: write } = await import('node:fs/promises');
    await mkdir(cacheDir, { recursive: true });
    await write(
      path.join(cacheDir, 'eng.traineddata.gz'),
      model.subarray(0, 500)
    );
    const location = await ensureOcrLanguage('eng', {
      cacheDir,
      fetchImpl: fetcher.impl,
    });
    assert.equal(fetcher.calls.length, 1);
    assert.equal((await readFile(location.file)).length, model.length);
  }

  // A hung mirror is abandoned at the deadline; the next mirror is tried.
  {
    const fetcher = fakeFetch(
      (_url, init) =>
        new Promise<Response>((_, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError'))
          );
        })
    );
    const { cacheDir } = await workspace();
    assert.equal(
      await reason(
        ensureOcrLanguage('chi_sim', {
          cacheDir,
          fetchImpl: fetcher.impl,
          timeoutMs: 40,
        })
      ),
      'ocr_language_unavailable'
    );
    assert.equal(fetcher.calls.length, OCR_LANGUAGE_MIRRORS.length);
    assert.deepEqual(await readdir(cacheDir).catch(() => []), []);
  }

  // A slow first download is shared: two callers, one request.
  {
    const fetcher = fakeFetch(
      () =>
        new Promise<Response>((resolve) =>
          setTimeout(() => resolve(okModel()), 60)
        )
    );
    const { cacheDir } = await workspace();
    const [first, second] = await Promise.all([
      ensureOcrLanguage('eng', { cacheDir, fetchImpl: fetcher.impl }),
      ensureOcrLanguage('eng', { cacheDir, fetchImpl: fetcher.impl }),
    ]);
    assert.equal(fetcher.calls.length, 1);
    assert.equal(first.file, second.file);
  }

  for (const dir of temporaryDirs)
    await rm(dir, { recursive: true, force: true });
  console.log('resume-import language tests passed');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
