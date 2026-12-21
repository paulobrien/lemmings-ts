import { describe, expect, it, vi } from 'vitest';
import { DisplayImage } from '../../src/game/view/display-image';
import type { Stage } from '../../src/game/view/stage';
import { Position2D } from '../../src/game/utilities/position2d';
import { Frame } from '../../src/game/resources/frame';

function display(width = 4, height = 4) {
  const data = new Uint8ClampedArray(width * height * 4);
  const stage = {
    createImage: () => ({ width, height, data }),
    onGraphicsError: { trigger: vi.fn() },
  } as unknown as Stage;
  const image = new DisplayImage(stage);
  image.initSize(width, height);
  return { image, data };
}

describe('game display pixels', () => {
  it('draws explosion particles visibly over transparent map pixels', () => {
    const { image, data } = display();
    image.setBackground(new Uint8ClampedArray(data.length));
    image.setPixel(1, 2, 20, 40, 60);
    expect(Array.from(data.subarray(36, 40))).toEqual([20, 40, 60, 255]);
  });

  it('clips particles outside the map instead of drawing on another row', () => {
    const { image, data } = display();
    const original = data.slice();
    for (const [x, y] of [[-1, 2], [4, 1], [0, -1], [0, 4]]) image.setPixel(x, y, 255, 255, 255);
    expect(data).toEqual(original);
  });

  it('does not add debug pixels when the player clicks the game', () => {
    const { image, data } = display();
    const original = data.slice();
    image.onMouseDown.trigger(new Position2D(1, 2));
    expect(data).toEqual(original);
  });

  it('clears the actual display buffer to opaque black', () => {
    const { image, data } = display();
    data.fill(255);
    image.clear();
    expect(Array.from(data)).toEqual(Array.from({ length: 16 }, () => [0, 0, 0, 255]).flat());
  });

  it('tracks frame revision across buffer mutations and clears only the dirty foreground region', () => {
    vi.stubGlobal('ImageData', function ImageDataStub(a: Uint8ClampedArray | number, b: number, c?: number) {
      if (typeof a === 'number') {
        return { width: a, height: b, data: new Uint8ClampedArray(a * b * 4), colorSpace: 'srgb' };
      }
      return { width: b, height: c!, data: a, colorSpace: 'srgb' };
    });
    try {
      const { image } = display(10, 10);
      const rev0 = image.getFrameRevision();
      const nativeBg = new Uint8ClampedArray(20 * 20 * 4);
      image.setNativeBackground(nativeBg, 20, 20);
      expect(image.getFrameRevision()).toBeGreaterThan(rev0);

      const layers = image.getNativeLayers()!;
      // Place a sentinel outside the region we will draw to verify setBackground does not zero the whole buffer.
      const sentinelIndex = (18 * 20 + 18) * 4;
      layers.foreground.data.set([11, 22, 33, 255], sentinelIndex);

      const revBeforeDraw = image.getFrameRevision();
      image.setPixel(2, 3, 100, 150, 200);
      expect(image.getFrameRevision()).toBe(revBeforeDraw + 1);
      expect(image.getNativeForegroundDirtyBounds()).toEqual({ x: 4, y: 6, width: 2, height: 2 });

      const sprite = new Frame(1, 1);
      sprite.setPixel(0, 0, 0xff00ff00);
      image.setNativeSprites(new Map([[sprite, {
        width: 2, height: 2, offsetX: 0, offsetY: 0,
        pixels: new Uint32Array([0xff00ff00, 0xff00ff00, 0xff00ff00, 0xff00ff00]),
      }]]));
      image.drawFrame(sprite, 4, 5);
      expect(image.getNativeForegroundDirtyBounds()).toEqual({ x: 4, y: 6, width: 6, height: 6 });

      const revBeforeBg = image.getFrameRevision();
      image.setBackground(new Uint8ClampedArray(10 * 10 * 4));
      expect(image.getFrameRevision()).toBe(revBeforeBg + 1);
      expect(image.getNativeForegroundDirtyBounds()).toBeNull();

      // Pixels inside the previously dirtied region are cleared to 0.
      const clearedIndex = (6 * 20 + 4) * 4;
      expect(Array.from(layers.foreground.data.subarray(clearedIndex, clearedIndex + 4))).toEqual([0, 0, 0, 0]);
      const spriteClearedIndex = (10 * 20 + 8) * 4;
      expect(Array.from(layers.foreground.data.subarray(spriteClearedIndex, spriteClearedIndex + 4))).toEqual([0, 0, 0, 0]);
      // Sentinel outside the dirty bounding box was not touched.
      expect(Array.from(layers.foreground.data.subarray(sentinelIndex, sentinelIndex + 4))).toEqual([11, 22, 33, 255]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
