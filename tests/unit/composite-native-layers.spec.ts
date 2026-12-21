import { describe, expect, it } from 'vitest';
import { compositeNativeLayers, compositeNativeMinimap } from '../../src/game/view/composite-native-layers';

describe('native layer composition', () => {
    it('preserves terrain behind transparent pixels and paints opaque sprites over it', () => {
        const background = new Uint8ClampedArray([10, 20, 30, 255, 1, 2, 3, 0, 40, 50, 60, 255]);
        const foreground = new Uint8ClampedArray([100, 101, 102, 0, 4, 5, 6, 255, 7, 8, 9, 255]);
        const output = new Uint8ClampedArray(background.length);
        compositeNativeLayers(background, foreground, output);
        expect([...output]).toEqual([10, 20, 30, 255, 4, 5, 6, 255, 7, 8, 9, 255]);
        expect([...background]).toEqual([10, 20, 30, 255, 1, 2, 3, 0, 40, 50, 60, 255]);
    });

    it('reuses the output without leaving sprites behind after they move', () => {
        const background = new Uint8ClampedArray([20, 30, 40, 255, 50, 60, 70, 255]);
        const foreground = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0]);
        const output = new Uint8ClampedArray(background.length);
        compositeNativeLayers(background, foreground, output);
        foreground.set([0, 0, 0, 0, 0, 255, 0, 255]);
        compositeNativeLayers(background, foreground, output);
        expect([...output]).toEqual([20, 30, 40, 255, 0, 255, 0, 255]);
    });

    it('blends partially transparent pixels over opaque and transparent backgrounds', () => {
        const background = new Uint8ClampedArray([100, 50, 0, 255, 200, 100, 0, 0]);
        const foreground = new Uint8ClampedArray([0, 50, 100, 128, 10, 20, 30, 128]);
        const output = new Uint8ClampedArray(background.length);
        compositeNativeLayers(background, foreground, output);
        expect([...output]).toEqual([50, 50, 50, 255, 10, 20, 30, 128]);
    });

    it('rejects incompatible or aliased buffers', () => {
        const data = new Uint8ClampedArray(4);
        expect(() => compositeNativeLayers(data, new Uint8ClampedArray(8), new Uint8ClampedArray(4))).toThrow();
        expect(() => compositeNativeLayers(data, new Uint8ClampedArray(4), data)).toThrow();
        expect(() => compositeNativeLayers(data, new Uint8ClampedArray(4), new Uint8ClampedArray(4), { x: 0, y: 0, width: 1, height: 1 }, 0)).toThrow();
        expect(() => compositeNativeLayers(new Uint8ClampedArray(12), new Uint8ClampedArray(12), new Uint8ClampedArray(12), { x: 0, y: 0, width: 1, height: 1 }, 2)).toThrow();
    });

    it('matches full-buffer compositing byte for byte inside a clipped rectangle and leaves outside pixels untouched', () => {
        const width = 8, height = 6;
        const background = new Uint8ClampedArray(width * height * 4);
        const foreground = new Uint8ClampedArray(width * height * 4);
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const i = (y * width + x) * 4;
                background[i] = (x * 31 + y * 17) & 255;
                background[i + 1] = (x * 13 + y * 43) & 255;
                background[i + 2] = (x * 7 + y * 59) & 255;
                background[i + 3] = (x + y) % 3 === 0 ? 0 : (x + y) % 3 === 1 ? 180 : 255;
                const mode = (x * 5 + y * 3) % 4;
                foreground[i] = (x * 29 + 11) & 255;
                foreground[i + 1] = (y * 37 + 23) & 255;
                foreground[i + 2] = ((x + y) * 19 + 5) & 255;
                foreground[i + 3] = mode === 0 ? 0 : mode === 1 ? 255 : mode === 2 ? 128 : 63;
            }
        }
        const fullOutput = new Uint8ClampedArray(background.length);
        compositeNativeLayers(background, foreground, fullOutput);

        const sentinel = 222;
        const clippedOutput = new Uint8ClampedArray(background.length).fill(sentinel);
        const region = { x: 2, y: 1, width: 4, height: 3 };
        compositeNativeLayers(background, foreground, clippedOutput, region, width);

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const i = (y * width + x) * 4;
                const inside = x >= region.x && x < region.x + region.width && y >= region.y && y < region.y + region.height;
                if (inside) {
                    expect(Array.from(clippedOutput.subarray(i, i + 4))).toEqual(Array.from(fullOutput.subarray(i, i + 4)));
                } else {
                    expect(Array.from(clippedOutput.subarray(i, i + 4))).toEqual([sentinel, sentinel, sentinel, sentinel]);
                }
            }
        }
    });

    it('clamps out-of-bounds regions and ignores empty regions', () => {
        const width = 4, height = 3;
        const background = new Uint8ClampedArray(width * height * 4).fill(50);
        const foreground = new Uint8ClampedArray(width * height * 4);
        foreground.set([10, 20, 30, 255], 0);
        const output = new Uint8ClampedArray(background.length).fill(99);
        compositeNativeLayers(background, foreground, output, { x: 10, y: 10, width: 4, height: 4 }, width);
        expect(output[0]).toBe(99);
        compositeNativeLayers(background, foreground, output, { x: -2, y: -1, width: 3, height: 2 }, width);
        expect(Array.from(output.subarray(0, 4))).toEqual([10, 20, 30, 255]);
        expect(output[4]).toBe(99);
    });

    it('downsamples and composites background and foreground accurately for the minimap', () => {
        const srcW = 8, srcH = 4, dstW = 4, dstH = 2;
        const background = new Uint8ClampedArray(srcW * srcH * 4);
        const foreground = new Uint8ClampedArray(srcW * srcH * 4);
        for (let y = 0; y < srcH; y++) {
            for (let x = 0; x < srcW; x++) {
                const i = (y * srcW + x) * 4;
                background[i] = (x * 20 + 10) & 255;
                background[i + 1] = (y * 40 + 20) & 255;
                background[i + 2] = 50;
                background[i + 3] = 255;
                if (x === 2 && y === 0) foreground.set([255, 0, 0, 255], i);
                if (x === 4 && y === 2) foreground.set([0, 50, 100, 128], i);
            }
        }
        const full = new Uint8ClampedArray(background.length);
        compositeNativeLayers(background, foreground, full);

        const minimap = new Uint8ClampedArray(dstW * dstH * 4);
        compositeNativeMinimap(background, foreground, minimap, srcW, srcH, dstW, dstH);

        for (let dy = 0; dy < dstH; dy++) {
            const sy = Math.floor((dy * srcH) / dstH);
            for (let dx = 0; dx < dstW; dx++) {
                const sx = Math.floor((dx * srcW) / dstW);
                const srcIdx = (sy * srcW + sx) * 4;
                const dstIdx = (dy * dstW + dx) * 4;
                expect(Array.from(minimap.subarray(dstIdx, dstIdx + 4)))
                    .toEqual(Array.from(full.subarray(srcIdx, srcIdx + 4)));
            }
        }

        expect(() => compositeNativeMinimap(background, foreground, new Uint8ClampedArray(4), srcW, srcH, dstW, dstH)).toThrow();
        expect(() => compositeNativeMinimap(background, foreground, background, srcW, srcH, srcW, srcH)).toThrow();
    });
});
