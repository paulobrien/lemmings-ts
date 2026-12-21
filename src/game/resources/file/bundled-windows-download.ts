const DEFAULT_MAX_FILE_BYTES = 1024 * 1024;

/** Fetch a small, fixed list of bundle files with bounded concurrency and size. */
export async function downloadBundleFiles(
  names: readonly string[],
  directory: URL,
  options: RequestInit,
  maxTotal: number,
  maxFileBytes = DEFAULT_MAX_FILE_BYTES,
): Promise<File[]> {
  const result = new Array<File>(names.length);
  let next = 0;
  let total = 0;
  let failed = false;
  const worker = async () => {
    try {
      while (!failed) {
        options.signal?.throwIfAborted();
        const index = next++;
        if (index >= names.length) return;
        const name = names[index];
        const response = await fetch(new URL(name, directory), options);
        const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (!response.ok || type === 'text/html' || type === 'application/json' || !response.body) {
          await response.body?.cancel().catch(() => {});
          throw new Error('Invalid bundle file response.');
        }
        const length = response.headers.get('content-length');
        if (length && (!/^\d+$/.test(length) || Number(length) > maxFileBytes || Number(length) > maxTotal || total + Number(length) > maxTotal)) {
          await response.body.cancel().catch(() => {});
          throw new Error('Bundle file is too large.');
        }
        const reader = response.body.getReader();
        const parts: Uint8Array[] = [];
        let size = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.length;
            total += value.length;
            if (size > maxFileBytes || total > maxTotal) throw new Error('Bundle is too large.');
            parts.push(value);
          }
        } catch (error) { await reader.cancel().catch(() => {}); throw error; }
        finally { reader.releaseLock(); }
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const part of parts) { bytes.set(part, offset); offset += part.length; }
        result[index] = new File([bytes], name);
      }
    } catch (error) {
      failed = true;
      throw error;
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, names.length) }, worker));
  return result;
}

/** Fetch a small, fixed list of Windows bundle files with bounded concurrency and size. */
export function downloadWindowsBundleFiles(
  names: readonly string[],
  directory: URL,
  options: RequestInit,
  maxTotal: number,
  maxFileBytes = DEFAULT_MAX_FILE_BYTES,
): Promise<File[]> {
  return downloadBundleFiles(names, directory, options, maxTotal, maxFileBytes);
}
