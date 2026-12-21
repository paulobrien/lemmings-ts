// @vitest-environment node
import { type Dirent, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REQUIRED_LEMMINGS_FILES } from '../../src/game/resources/file/dos-file-names';
import { syntheticDosData } from '../helpers/synthetic-dos';
// @ts-expect-error Build-only ESM helper has no declaration file.
import { packageLocalGame } from '../../scripts/package-local.mjs';

vi.mock('node:fs', async importOriginal => {
  const fs = await importOriginal<typeof import('node:fs')>();
  return { ...fs, readdirSync: vi.fn(fs.readdirSync) };
});

describe('private game package', () => {
  let root: string;
  let source: string;
  let build: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'lemmings-local-package-'));
    source = join(root, 'private');
    build = join(root, 'dist');
    mkdirSync(source); mkdirSync(build);
    REQUIRED_LEMMINGS_FILES.forEach((name, index) => writeFileSync(join(source, name.toLowerCase()), syntheticDosData(name, index + 1)));
    writeFileSync(join(source, 'not-a-game-file.txt'), 'excluded');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('packages only validated, canonical files and the fixed manifest', () => {
    const path = packageLocalGame(source, build);
    const expected = REQUIRED_LEMMINGS_FILES.map(name => name.toLowerCase());
    expect(JSON.parse(readFileSync(join(path, 'manifest.json'), 'utf8'))).toEqual({ version: 1, files: expected });
    expect(readdirSync(path).sort()).toEqual([...expected, 'manifest.json'].sort());
    expect(readFileSync(join(path, 'main.dat'))).toEqual(Buffer.from(syntheticDosData('MAIN.DAT', 2)));
  });

  it('rejects missing files before creating a package', () => {
    rmSync(join(source, 'main.dat'));
    expect(() => packageLocalGame(source, build)).toThrow('Missing game files: MAIN.DAT');
    expect(existsSync(join(build, 'data', 'local-game'))).toBe(false);
  });

  it('rejects case-insensitive duplicates before creating a package', () => {
    // Simulate a case-sensitive directory even when the host cannot store both names.
    writeFileSync(join(build, 'MAIN.DAT'), syntheticDosData('MAIN.DAT', 2));
    const entries = [source, build].flatMap(dir => readdirSync(dir, { withFileTypes: true }));
    const readEntries: (path: string, options: { withFileTypes: true }) => Dirent[] = readdirSync;
    vi.mocked(readEntries).mockReturnValueOnce(entries);
    expect(() => packageLocalGame(source, build)).toThrow('Duplicate game file: MAIN.DAT');
    expect(existsSync(join(build, 'data', 'local-game'))).toBe(false);
  });

  it('rejects corrupt files before creating a package', () => {
    writeFileSync(join(source, 'main.dat'), 'broken');
    expect(() => packageLocalGame(source, build)).toThrow('MAIN.DAT is damaged or incompatible');
    expect(existsSync(join(build, 'data', 'local-game'))).toBe(false);
  });

  it('rejects symlinks before creating a package', () => {
    rmSync(join(source, 'main.dat'));
    if (process.platform === 'win32') symlinkSync(build, join(source, 'main.dat'), 'junction');
    else symlinkSync(join(source, 'adlib.dat'), join(source, 'main.dat'));
    expect(() => packageLocalGame(source, build)).toThrow('must be a regular file');
    expect(existsSync(join(build, 'data', 'local-game'))).toBe(false);
  });

  it('leaves an existing package untouched when a second package is requested', () => {
    const path = packageLocalGame(source, build);
    const before = readFileSync(join(path, 'main.dat'));
    expect(() => packageLocalGame(source, build)).toThrow('already exists');
    expect(readFileSync(join(path, 'main.dat'))).toEqual(before);
    expect(readdirSync(join(build, 'data'))).toEqual(['local-game']);
  });
});
