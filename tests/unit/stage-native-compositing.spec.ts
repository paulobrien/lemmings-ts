// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GameTypes } from '../../src/game/game-types';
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
  return {
    canvas,
    putImageData: vi.fn(),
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

    // createdCanvases[0] is DOS game canvas (1600x160), createdCanvases[1] is nativeCanvas (3200x320)
    const dosCanvas = createdCanvases.find(c => c.width === 1600 && c.height === 160)!;
    const nativeCanvas = createdCanvases.find(c => c.width === 3200 && c.height === 320)!;
    const dosCtx = getContextFor(dosCanvas);
    const nativeCtx = getContextFor(nativeCanvas);

    expect(dosCtx.putImageData).not.toHaveBeenCalled();
    expect(compositeSpy).toHaveBeenCalledTimes(1);
    const [, , , region, stride] = compositeSpy.mock.calls[0];
    expect(stride).toBe(3200);
    // Stage is 960x320 playfield at 2x zoom => 480x160 logical => 960x320 native 2x pixels (not 3200x320).
    expect(region).toEqual({ x: 0, y: 0, width: 960, height: 320 });
    // First frame uploads full background once for minimap + 7-arg viewport composite slice.
    expect(nativeCtx.putImageData).toHaveBeenCalledTimes(2);
    expect(nativeCtx.putImageData.mock.calls[0].length).toBe(3);
    expect(nativeCtx.putImageData.mock.calls[1].slice(1)).toEqual([0, 0, 0, 0, 960, 320]);

    // Next simulation tick with no terrain mutation: only the visible 2x slice is composited and uploaded.
    compositeSpy.mockClear();
    nativeCtx.putImageData.mockClear();
    dosCtx.putImageData.mockClear();
    level.render(display);
    display.setPixel(10, 10, 255, 0, 0);
    stage.redraw();

    expect(dosCtx.putImageData).not.toHaveBeenCalled();
    expect(compositeSpy).toHaveBeenCalledTimes(1);
    expect(compositeSpy.mock.calls[0][3]).toEqual({ x: 0, y: 0, width: 960, height: 320 });
    expect(nativeCtx.putImageData).toHaveBeenCalledTimes(1);
    expect(nativeCtx.putImageData.mock.calls[0].slice(1)).toEqual([0, 0, 0, 0, 960, 320]);

    stage.dispose();
  });

  it('performs zero compositing and zero putImageData calls on pan, zoom, and pinch within cached viewport', () => {
    const { stageCanvas, createdCanvases, getContextFor } = setupStageEnv();
    const compositeSpy = vi.spyOn(compositeModule, 'compositeNativeLayers');
    const stage = new Stage(stageCanvas, 2);
    const display = stage.getGameDisplay();
    const { level } = createLevel(1600, 160);

    stage.setMinimapProvider(() => []);
    level.render(display);
    stage.redraw();

    const dosCanvas = createdCanvases.find(c => c.width === 1600 && c.height === 160)!;
    const nativeCanvas = createdCanvases.find(c => c.width === 3200 && c.height === 320)!;
    const dosCtx = getContextFor(dosCanvas);
    const nativeCtx = getContextFor(nativeCanvas);

    compositeSpy.mockClear();
    nativeCtx.putImageData.mockClear();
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
    expect(nativeCtx.putImageData).not.toHaveBeenCalled();
    expect(dosCtx.putImageData).not.toHaveBeenCalled();

    // Now pan outside the cached [0, 960) region on the same frame: only the new visible slice is composited.
    stage.resetZoom();
    compositeSpy.mockClear();
    nativeCtx.putImageData.mockClear();
    stage.panGameBy(400, 0);

    expect(compositeSpy).toHaveBeenCalledTimes(1);
    const [, , , newRegion] = compositeSpy.mock.calls[0];
    expect(newRegion!.width).toBeGreaterThanOrEqual(960);
    expect(newRegion!.width).toBeLessThanOrEqual(961);
    expect(newRegion!.x).toBeGreaterThan(0);
    expect(nativeCtx.putImageData).toHaveBeenCalledTimes(1);
    expect(nativeCtx.putImageData.mock.calls[0].length).toBe(7);
    expect(dosCtx.putImageData).not.toHaveBeenCalled();

    // Panning back into the merged cached region requires zero compositing and zero uploads.
    compositeSpy.mockClear();
    nativeCtx.putImageData.mockClear();
    stage.panGameBy(-100, 0);
    expect(compositeSpy).not.toHaveBeenCalled();
    expect(nativeCtx.putImageData).not.toHaveBeenCalled();

    stage.dispose();
  });

  it('syncs off-viewport terrain changes into nativeCanvas so Stage.drawMinimap stays accurate', () => {
    const { stageCanvas, stageCtx, createdCanvases, getContextFor } = setupStageEnv();
    const stage = new Stage(stageCanvas, 2);
    const display = stage.getGameDisplay();
    const { level } = createLevel(1600, 160);

    stage.setMinimapProvider(() => []);
    level.render(display);
    stage.redraw();

    const nativeCanvas = createdCanvases.find(c => c.width === 3200 && c.height === 320)!;
    const nativeCtx = getContextFor(nativeCanvas);
    nativeCtx.putImageData.mockClear();
    stageCtx.drawImage.mockClear();

    // Modify terrain far outside the visible [0, 480) logical viewport.
    level.clearGroundAt(1400, 80);
    level.setGroundAt(1401, 80, 1);
    level.render(display);
    stage.redraw();

    // First putImageData syncs only the dirty off-viewport terrain rect (2800..2803, 160..161) => 4x2.
    expect(nativeCtx.putImageData).toHaveBeenCalledTimes(2);
    expect(nativeCtx.putImageData.mock.calls[0][0]).toBe(display.getNativeLayers()!.background);
    expect(nativeCtx.putImageData.mock.calls[0].slice(1)).toEqual([0, 0, 2800, 160, 4, 2]);
    // Second putImageData uploads only the visible viewport composite.
    expect(nativeCtx.putImageData.mock.calls[1].slice(1)).toEqual([0, 0, 0, 0, 960, 320]);
    // Minimap draws from nativeCanvas.
    const minimapDraw = stageCtx.drawImage.mock.calls.find(call => call[0] === nativeCanvas && call[3] === 3200 && call[4] === 320);
    expect(minimapDraw).toBeDefined();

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
