// @vitest-environment node
import { build } from 'vite';
import { describe, expect, it } from 'vitest';

describe('production bundle code splitting', () => {
    it('keeps gameplay, audio synths, solutions, and fflate out of the home entry chunk and lists all chunks in asset-manifest.json', async () => {
        const result = await build({
            logLevel: 'silent',
            build: { write: false },
        });
        const outputs = (Array.isArray(result) ? result : [result]).flatMap(item => ('output' in item ? item.output : []));
        const chunks = outputs.filter(item => item.type === 'chunk');
        const entry = chunks.find(chunk => chunk.isEntry);
        expect(entry).toBeDefined();

        const entryModules = Object.keys(entry!.modules).map(id => id.replace(/\\/g, '/'));
        const forbiddenInEntry = [
            'src/views/game-view.vue',
            'src/views/game-view.ts',
            'src/game/game.ts',
            'src/game/game-resources.ts',
            'webaudio-tinysynth',
            'src/game/solutions/tested-solutions.ts',
            'src/game/solutions/windows-tested-solutions.ts',
            'src/game/resources/sound/DBOPL/db-opl3.ts',
            'node_modules/fflate',
        ];
        for (const forbidden of forbiddenInEntry) {
            expect(entryModules.some(id => id.includes(forbidden)), `Entry chunk must not include ${forbidden}`).toBe(false);
        }

        const lazyChunks = chunks.filter(chunk => !chunk.isEntry);
        const hasLazyChunkWith = (fragment: string) =>
            lazyChunks.some(chunk => Object.keys(chunk.modules).some(id => id.replace(/\\/g, '/').includes(fragment)));

        expect(hasLazyChunkWith('src/views/game-view.vue')).toBe(true);
        expect(hasLazyChunkWith('webaudio-tinysynth')).toBe(true);
        expect(hasLazyChunkWith('src/game/solutions/tested-solutions.ts')).toBe(true);
        expect(hasLazyChunkWith('src/game/resources/sound/DBOPL/db-opl3.ts')).toBe(true);
        expect(hasLazyChunkWith('node_modules/fflate')).toBe(true);

        const manifestAsset = outputs.find(item => item.type === 'asset' && item.fileName === 'asset-manifest.json');
        expect(manifestAsset && manifestAsset.type === 'asset').toBe(true);
        const manifest = JSON.parse(String((manifestAsset as { source: string }).source)) as { build: string; assets: string[] };
        expect(manifest.build).toMatch(/^[0-9a-f]{16}$/);
        const htmlAsset = outputs.find(item => item.type === 'asset' && item.fileName === 'index.html');
        expect(htmlAsset && htmlAsset.type === 'asset').toBe(true);
        expect(String((htmlAsset as { source: string }).source)).toContain(`<meta name="app-shell-build" content="${manifest.build}">`);
        const expectedAssets = outputs
            .map(item => item.fileName)
            .filter(fileName => /\.(?:js|css)$/.test(fileName))
            .sort();
        expect(manifest.assets).toEqual(expectedAssets);
    }, 30_000);
});
