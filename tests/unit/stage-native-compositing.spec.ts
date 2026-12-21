// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GameTypes } from '../../src/game/game-types';
import { DrawProperties } from '../../src/game/resources/draw-properties';
import { Frame } from '../../src/game/resources/frame';
import { Level } from '../../src/game/resources/level';
import { ColorPalette } from '../../src/game/resources/lemmings/color-palette';
import { LevelProperties } from '../../src/game/resources/lemmings/level-properties';
import { SolidLayer } from '../../src/game/resources/solid-layer';
import { WindowsTerrainLayer } from '../../src/game/resources/windows-terrain-layer';
import * as compositeModule from '../../src/game/view/composite-native-layers';
import { Stage } from '../../src/game/view/stage';

type MockContext = {
  canvas: HTMLCanvasElement;
  putImageData: ReturnType<typeof vi.fn>;
  getImageData: (x: number, y: number, w: number, h: number) => ImageData;
  drawImage: ReturnType<typeof vi.fn>;
  fillRect: ReturnType<typeof vi.fn>;
  clearRect: ReturnType<typeof vi.fn>;
  save: ReturnType<typeof vi.fn>;
  restore: ReturnType<typeof vi.fn>;
  beginPath: ReturnType<typeof vi.fn>;
  rect: ReturnType<typeof vi.fn>;
  clip: ReturnType<typeof vi.fn>;
  moveTo: ReturnType<typeof vi.fn>;
  lineTo: ReturnType<typeof vi.fn>;
  fill: ReturnType<typeof vi.fn>;
  strokeRect: ReturnType<typeof vi.fn>;
  fillText: ReturnType<typeof vi.fn>;
  createImageData: (w: number, h: number) => ImageData;
  imageSmoothingEnabled: boolean;
  globalAlpha: number;
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  filter: string;
};

function makeImageData(dataOrWidth: Uint8ClampedArray | number, width: number, height?: number): ImageData {
  if (typeof dataOrWidth === 'number') {
    return {
      width: dataOrWidth,
      height: width,
      data: new Uint8ClampedArray(dataOrWidth * width * 4),
      colorSpace: 'srgb',
    } as ImageData;
  }
  return {
    width,
    height: height!,
    data: dataOrWidth,
    colorSpace: 'srgb',
  } as ImageData;
}

function makeMockContext(canvas: HTMLCanvasElement): MockContext {
  let backing: Uint8ClampedArray = new Uint8ClampedArray(0);
  let backingWidth = 0;
  let backingHeight = 0;

  const ensureBacking = () => {
    if (backingWidth !== canvas.width || backingHeight !== canvas.height) {
      backingWidth = canvas.width;
      backingHeight = canvas.height;
      backing = new Uint8ClampedArray(backingWidth * backingHeight * 4);
    }
  };

  const putImageData = vi.fn((
    img: ImageData,
    dx: number,
    dy: number,
    dirtyX = 0,
    dirtyY = 0,
    dirtyWidth = img.width,
    dirtyHeight = img.height,
  ) => {
    ensureBacking();
    const x1 = Math.max(0, dirtyX);
    const y1 = Math.max(0, dirtyY);
    const x2 = Math.min(img.width, dirtyX + dirtyWidth);
    const y2 = Math.min(img.height, dirtyY + dirtyHeight);
    for (let sy = y1; sy < y2; sy++) {
      const ty = dy + sy;
      if (ty < 0 || ty >= backingHeight) continue;
      for (let sx = x1; sx < x2; sx++) {
        const tx = dx + sx;
        if (tx < 0 || tx >= backingWidth) continue;
        const srcIdx = (sy * img.width + sx) * 4;
        const dstIdx = (ty * backingWidth + tx) * 4;
        backing[dstIdx] = img.data[srcIdx];
        backing[dstIdx + 1] = img.data[srcIdx + 1];
        backing[dstIdx + 2] = img.data[srcIdx + 2];
        backing[dstIdx + 3] = img.data[srcIdx + 3];
      }
    }
  });

  const getImageData = (x: number, y: number, w: number, h: number): ImageData => {
    ensureBacking();
    const out = new Uint8ClampedArray(w * h * 4);
    for (let row = 0; row < h; row++) {
      const sy = y + row;
      if (sy < 0 || sy >= backingHeight) continue;
      for (let col = 0; col < w; col++) {
        const sx = x + col;
        if (sx < 0 || sx >= backingWidth) continue;
        const srcIdx = (sy * backingWidth + sx) * 4;
        const dstIdx = (row * w + col) * 4;
        out[dstIdx] = backing[srcIdx];
        out[dstIdx + 1] = backing[srcIdx + 1];
        out[dstIdx + 2] = backing[srcIdx + 2];
        out[dstIdx + 3] = backing[srcIdx + 3];
      }
    }
    return makeImageData(out, w, h);
  };

  return {
    canvas,
    putImageData,
    getImageData,
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    fill: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    createImageData: (w: number, h: number) => makeImageData(w, h),
    imageSmoothingEnabled: false,
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    filter: 'none',
  };
}

function setupStageEnv() {
  const contexts = new WeakMap<HTMLCanvasElement, MockContext>();
  const createdCanvases: HTMLCanvasElement[] = [];

  const attachMockContext = (canvas: HTMLCanvasElement) => {
    const ctx = makeMockContext(canvas);
    contexts.set(canvas, ctx);
    canvas.getContext = vi.fn(() => ctx) as unknown as typeof canvas.getContext;
    return ctx;
  };

  const origCreateElement = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation(((tagName: string, options?: ElementCreationOptions) => {
    const el = origCreateElement(tagName, options);
    if (tagName.toLowerCase() === 'canvas') {
      const c = el as HTMLCanvasElement;
      attachMockContext(c);
      createdCanvases.push(c);
    }
    return el;
  }) as typeof document.createElement);

  const stageCanvas = origCreateElement('canvas') as HTMLCanvasElement;
  stageCanvas.width = 960;
  stageCanvas.height = 440;
  stageCanvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 960, height: 440 } as DOMRect);
  const stageCtx = attachMockContext(stageCanvas);

  return { stageCanvas, stageCtx, createdCanvases, getContextFor: (c: HTMLCanvasElement) => contexts.get(c)! };
}

function createLevel(width = 1600, height = 160) {
  const palette = new ColorPalette();
  palette.setColorRGB(1, 180, 120, 60);
  const groundImage = new Uint8ClampedArray(width * height * 4);
  const mask = new SolidLayer(width, height, new Int8Array(width * height));
  const level = new Level(width, height, GameTypes.LEMMINGS, 0, 0, new LevelProperties(), 0, false,
    groundImage, mask, palette, palette);
  const terrain = new WindowsTerrainLayer(width, height, [], [], new Uint32Array([0]));
  level.setWindowsTerrain(terrain);
  return { level, terrain };
}

function pointerEvent(type: string, x: number, y: number, pointerId: number): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { clientX: x, clientY: y, pointerId, pointerType: 'touch', button: 0 });
  return event;
}

describe('Stage native 2x compositing and dirty-flag caching', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal('ImageData', function ImageDataStub(a: Uint8ClampedArray | number, b: number, c?: number) {
      return makeImageData(a, b, c);
    });
  });

  it('skips DOS putImageData uploads and composites only the visible 2x viewport slice per tick', () => {
    const { stageCanvas, createdCanvases, getContextFor } = setupStageEnv();
    const compositeSpy = vi.spyOn(compositeModule, 'compositeNativeLayers');
    const stage = new Stage(stageCanvas, 2);
    const display = stage.getGameDisplay();
    const { level } = createLevel(1600, 160);

    stage.setMinimapProvider(() => []);
    level.render(display);
    stage.redraw();

    // createdCanvases contains DOS game canvas (1600x160), nativeCanvas (3200x320), and nativeMinimapCanvas (320x76)
    const dosCanvas = createdCanvases.find(c => c.width === 1600 && c.height === 160)!;
    const nativeCanvas = createdCanvases.find(c => c.width === 3200 && c.height === 320)!;
    const minimapCanvas = createdCanvases.find(c => c.width === 320 && c.height === 76)!;
    const dosCtx = getContextFor(dosCanvas);
    const nativeCtx = getContextFor(nativeCanvas);
    const minimapCtx = getContextFor(minimapCanvas);

    expect(dosCtx.putImageData).not.toHaveBeenCalled();
    expect(compositeSpy).toHaveBeenCalledTimes(1);
    const [, , , region, stride] = compositeSpy.mock.calls[0];
    expect(stride).toBe(3200);
    // Stage is 960x320 playfield at 2x zoom => 480x160 logical => 960x320 native 2x pixels (not 3200x320).
    expect(region).toEqual({ x: 0, y: 0, width: 960, height: 320 });
    // First frame uploads only the 7-arg viewport composite slice to nativeCanvas and updates the 320x76 minimap source.
    expect(nativeCtx.putImageData).toHaveBeenCalledTimes(1);
    expect(nativeCtx.putImageData.mock.calls[0].slice(1)).toEqual([0, 0, 0, 0, 960, 320]);
    expect(minimapCtx.putImageData).toHaveBeenCalledTimes(1);

    // Next simulation tick with no terrain mutation: only the visible 2x slice is composited and uploaded.
    compositeSpy.mockClear();
    nativeCtx.putImageData.mockClear();
    minimapCtx.putImageData.mockClear();
    dosCtx.putImageData.mockClear();
    level.render(display);
    display.setPixel(10, 10, 255, 0, 0);
    stage.redraw();

    expect(dosCtx.putImageData).not.toHaveBeenCalled();
    expect(compositeSpy).toHaveBeenCalledTimes(1);
    expect(compositeSpy.mock.calls[0][3]).toEqual({ x: 0, y: 0, width: 960, height: 320 });
    expect(nativeCtx.putImageData).toHaveBeenCalledTimes(1);
    expect(nativeCtx.putImageData.mock.calls[0].slice(1)).toEqual([0, 0, 0, 0, 960, 320]);
    expect(minimapCtx.putImageData).toHaveBeenCalledTimes(1);

    stage.dispose();
  });

  it('performs zero compositing and zero putImageData calls on pan, zoom, and pinch within cached viewport', () => {
    const { stageCanvas, createdCanvases, getContextFor } = setupStageEnv();
    const compositeSpy = vi.spyOn(compositeModule, 'compositeNativeLayers');
    const minimapCompositeSpy = vi.spyOn(compositeModule, 'compositeNativeMinimap');
    const stage = new Stage(stageCanvas, 2);
    const display = stage.getGameDisplay();
    const { level } = createLevel(1600, 160);

    stage.setMinimapProvider(() => []);
    level.render(display);
    stage.redraw();

    const dosCanvas = createdCanvases.find(c => c.width === 1600 && c.height === 160)!;
    const nativeCanvas = createdCanvases.find(c => c.width === 3200 && c.height === 320)!;
    const minimapCanvas = createdCanvases.find(c => c.width === 320 && c.height === 76)!;
    const dosCtx = getContextFor(dosCanvas);
    const nativeCtx = getContextFor(nativeCanvas);
    const minimapCtx = getContextFor(minimapCanvas);

    compositeSpy.mockClear();
    minimapCompositeSpy.mockClear();
    nativeCtx.putImageData.mockClear();
    minimapCtx.putImageData.mockClear();
    dosCtx.putImageData.mockClear();

    // Zoom in within the cached [0, 960) x [0, 320) region.
    stage.zoomGame(2);
    // Pan slightly inside the already-composited [0, 960) region.
    stage.panGameBy(20, 0);
    stage.panGameBy(-10, 0);
    // Pinch zoom inside the cached viewport.
    stageCanvas.dispatchEvent(pointerEvent('pointerdown', 100, 100, 1));
    stageCanvas.dispatchEvent(pointerEvent('pointerdown', 300, 100, 2));
    stageCanvas.dispatchEvent(pointerEvent('pointermove', 80, 100, 1));
    stageCanvas.dispatchEvent(pointerEvent('pointermove', 320, 100, 2));
    stageCanvas.dispatchEvent(pointerEvent('pointerup', 80, 100, 1));
    stageCanvas.dispatchEvent(pointerEvent('pointerup', 320, 100, 2));

    expect(compositeSpy).not.toHaveBeenCalled();
    expect(minimapCompositeSpy).not.toHaveBeenCalled();
    expect(nativeCtx.putImageData).not.toHaveBeenCalled();
    expect(minimapCtx.putImageData).not.toHaveBeenCalled();
    expect(dosCtx.putImageData).not.toHaveBeenCalled();

    // Now pan outside the cached [0, 960) region on the same frame: only the new visible slice is composited.
    stage.resetZoom();
    compositeSpy.mockClear();
    minimapCompositeSpy.mockClear();
    nativeCtx.putImageData.mockClear();
    minimapCtx.putImageData.mockClear();
    stage.panGameBy(400, 0);

    expect(compositeSpy).toHaveBeenCalledTimes(1);
    const [, , , newRegion] = compositeSpy.mock.calls[0];
    expect(newRegion!.width).toBeGreaterThanOrEqual(960);
    expect(newRegion!.width).toBeLessThanOrEqual(961);
    expect(newRegion!.x).toBeGreaterThan(0);
    expect(nativeCtx.putImageData).toHaveBeenCalledTimes(1);
    expect(nativeCtx.putImageData.mock.calls[0].length).toBe(7);
    expect(minimapCompositeSpy).not.toHaveBeenCalled();
    expect(minimapCtx.putImageData).not.toHaveBeenCalled();
    expect(dosCtx.putImageData).not.toHaveBeenCalled();

    // Panning back into the merged cached region requires zero compositing and zero uploads.
    compositeSpy.mockClear();
    minimapCompositeSpy.mockClear();
    nativeCtx.putImageData.mockClear();
    minimapCtx.putImageData.mockClear();
    stage.panGameBy(-100, 0);
    expect(compositeSpy).not.toHaveBeenCalled();
    expect(minimapCompositeSpy).not.toHaveBeenCalled();
    expect(nativeCtx.putImageData).not.toHaveBeenCalled();
    expect(minimapCtx.putImageData).not.toHaveBeenCalled();

    stage.dispose();
  });

  it('keeps minimap source pixels accurate for off-viewport terrain, removed foreground pixels, and animated objects after panning away', () => {
    const { stageCanvas, stageCtx, createdCanvases, getContextFor } = setupStageEnv();
    const compositeSpy = vi.spyOn(compositeModule, 'compositeNativeLayers');
    const stage = new Stage(stageCanvas, 2);
    const display = stage.getGameDisplay();
    const { level } = createLevel(1600, 160);

    const makeObjectFrame = (r: number, g: number, b: number) => {
      const frame = new Frame(10, 10);
      const abgr = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
      for (let y = 0; y < 10; y++) {
        for (let x = 0; x < 10; x++) frame.setPixel(x, y, abgr);
      }
      return frame;
    };
    const objFrameA = makeObjectFrame(0, 80, 220);
    const objFrameB = makeObjectFrame(40, 210, 60);
    const offViewportObjFrame = makeObjectFrame(200, 160, 20);
    const drawProps = new DrawProperties(false, false, false, false);

    stage.setMinimapProvider(() => []);

    // Frame 1 at viewport x=0:
    // - temporary red pixel at (10, 10) -> native (20..21, 20..21) -> minimap (2, 5)
    // - animated object at (50, 40) -> native (100..119, 80..99) -> minimap (10, 19)
    // - off-viewport animated object at (1300, 80) -> native (2600..2619, 160..179) -> minimap (260, 38)
    level.render(display);
    display.setPixel(10, 10, 255, 0, 0);
    display.drawFrameFlags(objFrameA, 50, 40, drawProps);
    display.drawFrameFlags(offViewportObjFrame, 1300, 80, drawProps);
    stage.redraw();

    const nativeCanvas = createdCanvases.find(c => c.width === 3200 && c.height === 320)!;
    const minimapCanvas = createdCanvases.find(c => c.width === 320 && c.height === 76)!;
    const nativeCtx = getContextFor(nativeCanvas);
    const minimapCtx = getContextFor(minimapCanvas);

    // Minimap draws from the dedicated 320x76 minimap canvas, not the viewport-clipped nativeCanvas.
    const minimapDraw1 = stageCtx.drawImage.mock.calls.find(call => call[0] === minimapCanvas && call[3] === 320 && call[4] === 76);
    expect(minimapDraw1).toBeDefined();

    const readMinimapPixel = (mx: number, my: number) => Array.from(minimapCtx.getImageData(mx, my, 1, 1).data);
    // Frame 1: red pixel, in-viewport object frame A, and off-viewport object are all present in minimap source.
    expect(readMinimapPixel(2, 5)).toEqual([255, 0, 0, 255]);
    expect(readMinimapPixel(10, 19)).toEqual([0, 80, 220, 255]);
    expect(readMinimapPixel(260, 38)).toEqual([200, 160, 20, 255]);

    // Pan 700 level pixels away (viewport now covers logical [700, 1180) => native [1400, 2360)).
    compositeSpy.mockClear();
    nativeCtx.putImageData.mockClear();
    minimapCtx.putImageData.mockClear();
    stage.panGameBy(700, 0);
    expect(compositeSpy).toHaveBeenCalledTimes(1);
    expect(nativeCtx.putImageData).toHaveBeenCalledTimes(1);
    expect(nativeCtx.putImageData.mock.calls[0].length).toBe(7);
    expect(minimapCtx.putImageData).not.toHaveBeenCalled();

    // Frame 2:
    // - red pixel at (10, 10) is NOT drawn (should revert to background 0 in minimap, NOT stale 255)
    // - off-viewport animated object at (50, 40) advances from frame A (blue) to frame B (green)
    // - off-viewport terrain at (1400, 80) is painted with palette color 1 (180, 120, 60) -> minimap (280, 38)
    compositeSpy.mockClear();
    nativeCtx.putImageData.mockClear();
    minimapCtx.putImageData.mockClear();
    stageCtx.drawImage.mockClear();

    level.setGroundAt(1400, 80, 1);
    level.render(display);
    display.drawFrameFlags(objFrameB, 50, 40, drawProps);
    stage.redraw();

    // Main nativeCanvas only composites and uploads the visible 2x viewport slice (no full-map upload).
    expect(compositeSpy).toHaveBeenCalledTimes(1);
    expect(compositeSpy.mock.calls[0][3]).toEqual({ x: 1400, y: 0, width: 960, height: 320 });
    expect(nativeCtx.putImageData).toHaveBeenCalledTimes(1);
    expect(nativeCtx.putImageData.mock.calls[0].slice(1)).toEqual([0, 0, 1400, 0, 960, 320]);
    // Dedicated minimap canvas receives 1 small 320x76 upload.
    expect(minimapCtx.putImageData).toHaveBeenCalledTimes(1);

    // Check actual minimap source pixels after panning away:
    // 1. Removed red pixel at (10, 10) reverted to background's 0 (no stale red 255).
    expect(readMinimapPixel(2, 5)[0]).toBe(0);
    // 2. Off-viewport animated object at (50, 40) updated to frame B (green), not stale frame A (blue).
    expect(readMinimapPixel(10, 19)).toEqual([40, 210, 60, 255]);
    // 3. Previously drawn off-viewport object at (1300, 80) that was not drawn on frame 2 is cleared.
    expect(readMinimapPixel(260, 38)[0]).toBe(0);
    // 4. Off-viewport terrain mutation at (1400, 80) is reflected in the minimap source.
    expect(readMinimapPixel(280, 38)).toEqual([180, 120, 60, 255]);

    const minimapDraw2 = stageCtx.drawImage.mock.calls.find(call => call[0] === minimapCanvas && call[3] === 320 && call[4] === 76);
    expect(minimapDraw2).toBeDefined();

    stage.dispose();
  });

  it('restores DOS putImageData uploads when native rendering fails and triggers rejectNativeBackground', () => {
    const { stageCanvas, createdCanvases, getContextFor } = setupStageEnv();
    const stage = new Stage(stageCanvas, 2);
    const display = stage.getGameDisplay();
    const { level } = createLevel(1600, 160);
    const onError = vi.fn();
    stage.onGraphicsError.on(onError);

    stage.setMinimapProvider(() => []);
    level.render(display);
    stage.redraw();

    const dosCanvas = createdCanvases.find(c => c.width === 1600 && c.height === 160)!;
    const nativeCanvas = createdCanvases.find(c => c.width === 3200 && c.height === 320)!;
    const dosCtx = getContextFor(dosCanvas);
    const nativeCtx = getContextFor(nativeCanvas);

    expect(dosCtx.putImageData).not.toHaveBeenCalled();

    // Simulate a native putImageData failure on the next tick.
    nativeCtx.putImageData.mockImplementationOnce(() => { throw new Error('GPU context lost'); });
    level.render(display);
    stage.redraw();

    expect(onError).toHaveBeenCalledOnce();
    expect(display.getNativeLayers()).toBeUndefined();
    expect(dosCtx.putImageData).toHaveBeenCalledTimes(1);
    expect(dosCtx.putImageData).toHaveBeenCalledWith(display.getImageData(), 0, 0);

    stage.dispose();
  });
});
