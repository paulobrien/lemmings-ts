// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { downloadBundleFiles, downloadWindowsBundleFiles } from '../../src/game/resources/file/bundled-windows-download';

afterEach(() => vi.unstubAllGlobals());

it('rejects an already cancelled download instead of returning an incomplete file array', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const signal = AbortSignal.abort();
  await expect(downloadBundleFiles(['a'], new URL('https://example.test/'), { signal }, 5))
    .rejects.toMatchObject({ name: 'AbortError' });
  expect(fetch).not.toHaveBeenCalled();
});

it('enforces the total download limit across concurrent files', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array(3))));
  await expect(downloadWindowsBundleFiles(['a', 'b'], new URL('https://example.test/'), {}, 5)).rejects.toThrow('too large');
});

it('validates content-length against both maxFileBytes and maxTotal before streaming', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { headers: { 'content-length': '11' } })));
  await expect(downloadBundleFiles(['a'], new URL('https://example.test/'), {}, 100, 10)).rejects.toThrow('too large');
  await expect(downloadBundleFiles(['a'], new URL('https://example.test/'), {}, 10, 100)).rejects.toThrow('too large');
});

it('allows files larger than 1 MiB when a higher maxFileBytes is supplied', async () => {
  const payload = new Uint8Array(1024 * 1024 + 1).fill(7);
  vi.stubGlobal('fetch', vi.fn(async () => new Response(payload, { headers: { 'content-length': String(payload.length) } })));
  await expect(downloadWindowsBundleFiles(['a'], new URL('https://example.test/'), {}, 8 * 1024 * 1024)).rejects.toThrow('too large');
  const files = await downloadBundleFiles(['a'], new URL('https://example.test/'), {}, 8 * 1024 * 1024, 8 * 1024 * 1024);
  expect(files).toHaveLength(1);
  expect(files[0].size).toBe(payload.length);
});
