import { describe, expect, it, vi } from 'vitest';
import { GameGui } from '../../src/game/view/game-gui';
import { EventHandler } from '../../src/game/utilities/event-handler';
import { Level } from '../../src/game/resources/level';
import { SolidLayer } from '../../src/game/resources/solid-layer';
import { Mask } from '../../src/game/resources/mask';
import { ColorPalette } from '../../src/game/resources/lemmings/color-palette';
import { LevelProperties } from '../../src/game/resources/lemmings/level-properties';
import { GameTypes } from '../../src/game/game-types';
import { GameStateTypes } from '../../src/game/game-state-types';
import type { Game } from '../../src/game/game';
import type { GameSkills } from '../../src/game/game-play/game-skills';
import type { GameTimer } from '../../src/game/game-play/game-timer';
import type { GameVictoryCondition } from '../../src/game/game-play/game-victory-condition';
import type { SkillPanelSprites } from '../../src/game/resources/skill-panel-sprites';
import type { DisplayImage } from '../../src/game/view/display-image';

function createLevel(width = 1600, height = 160, fillSolid?: (x: number, y: number) => boolean): Level {
    const mask = new Int8Array(width * height);
    if (fillSolid) {
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                if (fillSolid(x, y)) mask[x + y * width] = 1;
            }
        }
    }
    const palette = new ColorPalette();
    palette.setMainColors();
    const props = new LevelProperties();
    props.levelName = 'Test';
    return new Level(
        width,
        height,
        GameTypes.LEMMINGS,
        0,
        0,
        props,
        0,
        false,
        new Uint8ClampedArray(width * height * 4),
        new SolidLayer(width, height, mask),
        palette,
        palette,
    );
}

function createGui(level: Level) {
    const event = () => new EventHandler();
    const lemmings: { x: number; y: number }[] = [{ x: 160, y: 100 }];
    const game = {
        level,
        queueCommand: vi.fn(),
        getGameState: () => GameStateTypes.RUNNING,
        getLemmingManager: () => ({ getSelectableLemmings: () => lemmings }),
    };
    const skills = { onCountChanged: event(), onSelectionChanged: event(), getSkill: () => 5, getSelectedSkill: () => 1 };
    const timer = { onGameTick: new EventHandler<void>(), getGameLeftTimeString: () => '5-00' };
    const victory = {
        getReleaseCount: () => 10, getNeedCount: () => 5, getOutCount: () => 1, getSurvivorPercentage: () => 0,
        getMinReleaseRate: () => 50, getCurrentReleaseRate: () => 50,
    };
    const sprite = { width: 16, height: 16 };
    const panelSprites = {
        getPanelSprite: () => ({ width: 320, height: 40, getData: () => new Uint8ClampedArray(320 * 40 * 4) }),
        getLetterSprite: () => null, getNumberSpriteLeft: () => sprite, getNumberSpriteRight: () => sprite, getNumberSpriteEmpty: () => sprite,
    };
    const display = {
        onMouseDown: event(), onMouseUp: event(), onMouseMove: event(), onDoubleClick: event(),
        initSize: vi.fn(), setBackground: vi.fn(), drawFrameCovered: vi.fn(), drawFrame: vi.fn(), drawRect: vi.fn(),
        fillRect: vi.fn(), setPixel: vi.fn(), drawHorizontalLine: vi.fn(), drawVerticalLine: vi.fn(),
    };
    const gui = new GameGui(
        game as unknown as Game,
        panelSprites as unknown as SkillPanelSprites,
        skills as unknown as GameSkills,
        timer as unknown as GameTimer,
        victory as unknown as GameVictoryCondition,
    );
    gui.setGuiDisplay(display as unknown as DisplayImage);
    gui.setViewportProvider(() => ({ x: 0, y: 0, width: 320, height: 160 }));
    return { game, gui, display, timer, lemmings };
}

function getMinimapTerrain(gui: GameGui): Uint8Array | null {
    return (gui as unknown as { minimapTerrain: Uint8Array | null }).minimapTerrain;
}

function advanceTicks(timer: { onGameTick: EventHandler<void> }, ticks: number) {
    for (let i = 0; i < ticks; i++) timer.onGameTick.trigger();
}

describe('SolidLayer and Level terrain revision and dirty bounds', () => {
    it('does not increment revision or mark dirty bounds on no-op or out-of-bounds writes', () => {
        const level = createLevel(64, 32, (x, y) => x >= 10 && x < 20 && y >= 10 && y < 20);
        expect(level.getTerrainRevision()).toBe(0);
        expect(level.consumeTerrainDirtyBounds()).toBeNull();

        // No-op set on already solid pixel
        level.setGroundAt(12, 12, 7);
        // No-op clear on already empty pixel
        level.clearGroundAt(2, 2);
        // Out-of-bounds writes
        level.setGroundAt(-1, 5, 7);
        level.setGroundAt(64, 5, 7);
        level.clearGroundAt(5, -1);
        level.clearGroundAt(5, 32);
        // No-op mask clear over empty region
        const fullMask = new Mask(4, 4, 0, 0, new Int8Array(16).fill(1));
        level.clearGroundWithMask(fullMask, 0, 0);

        expect(level.getTerrainRevision()).toBe(0);
        expect(level.consumeTerrainDirtyBounds()).toBeNull();
    });

    it('tracks revision and expands inclusive dirty bounds on real edits until consumed', () => {
        const level = createLevel(64, 32, (_x, y) => y >= 20);
        level.setGroundAt(15, 10, 7);
        level.clearGroundAt(25, 22);
        const mask = new Mask(3, 2, -1, -1, new Int8Array([1, 0, 1, 1, 1, 0]));
        // Active clear pixels in mask: (0,0), (2,0), (0,1), (1,1) relative to (30-1, 24-1) = (29, 23)
        // => (29,23), (31,23), (29,24), (30,24)
        level.clearGroundWithMask(mask, 30, 24);

        expect(level.getTerrainRevision()).toBe(6);
        expect(level.consumeTerrainDirtyBounds()).toEqual({ minX: 15, minY: 10, maxX: 31, maxY: 24 });
        expect(level.consumeTerrainDirtyBounds()).toBeNull();
    });
});

describe('DOS minimap incremental updates', () => {
    it('skips terrain sampling across 200 four-tick refreshes when terrain is unchanged and reuses buffer', () => {
        const level = createLevel(1600, 160, (_x, y) => y >= 120);
        const { gui, timer, lemmings, display } = createGui(level);
        const hasGroundSpy = vi.spyOn(level, 'hasGroundAt');

        gui.render();
        const initialBuffer = getMinimapTerrain(gui);
        expect(initialBuffer).not.toBeNull();
        expect(hasGroundSpy).toHaveBeenCalled();

        hasGroundSpy.mockClear();
        for (let refresh = 0; refresh < 200; refresh++) {
            lemmings[0] = { x: (refresh * 7) % 1600, y: 50 };
            advanceTicks(timer, 4);
            gui.render();
        }

        expect(hasGroundSpy).not.toHaveBeenCalled();
        expect(getMinimapTerrain(gui)).toBe(initialBuffer);
        expect(display.setPixel).toHaveBeenCalled();
    });

    it('resamples only dirty cells for builder, basher, digger, miner, and bomber edits with byte-identical output', () => {
        const level = createLevel(1600, 160, (x, y) => y >= 120 || (x >= 320 && x < 420 && y >= 60 && y < 120));
        const { gui, timer } = createGui(level);

        gui.render();
        const bufferRef = getMinimapTerrain(gui);
        const hasGroundSpy = vi.spyOn(level, 'hasGroundAt');

        const assertMatchesFullRescan = () => {
            const { gui: freshGui } = createGui(level);
            freshGui.render();
            expect(Array.from(getMinimapTerrain(gui)!)).toEqual(Array.from(getMinimapTerrain(freshGui)!));
            expect(getMinimapTerrain(gui)).toBe(bufferRef);
        };

        // 1. Builder: 6x1 brick at (160..165, 118) -> single cell (10, 14)
        hasGroundSpy.mockClear();
        for (let i = 0; i < 6; i++) level.setGroundAt(160 + i, 118, 7);
        advanceTicks(timer, 4);
        gui.render();
        expect(hasGroundSpy.mock.calls.length).toBeLessThanOrEqual(16 * 8);
        for (const [x, y] of hasGroundSpy.mock.calls) {
            expect(Math.floor(x / 16)).toBe(10);
            expect(Math.floor(y / 8)).toBe(14);
        }
        assertMatchesFullRescan();

        // 2. Digger: 9x1 row at (500..508, 120) -> cells x=31, y=15
        hasGroundSpy.mockClear();
        for (let x = 500; x < 509; x++) level.clearGroundAt(x, 120);
        advanceTicks(timer, 4);
        gui.render();
        expect(hasGroundSpy.mock.calls.length).toBeLessThanOrEqual(16 * 8);
        for (const [x, y] of hasGroundSpy.mock.calls) {
            expect(Math.floor(x / 16)).toBe(31);
            expect(Math.floor(y / 8)).toBe(15);
        }
        assertMatchesFullRescan();

        // 3. Basher: 16x10 mask clearing wall at (330, 80)
        hasGroundSpy.mockClear();
        const bashMask = new Mask(16, 10, -8, -10, new Int8Array(16 * 10).fill(1));
        level.clearGroundWithMask(bashMask, 330, 80);
        advanceTicks(timer, 4);
        gui.render();
        expect(hasGroundSpy.mock.calls.length).toBeLessThan(1000);
        assertMatchesFullRescan();

        // 4. Miner: 16x13 mask clearing diagonal tunnel at (360, 100)
        hasGroundSpy.mockClear();
        const mineMask = new Mask(16, 13, -8, -13, new Int8Array(16 * 13).fill(1));
        level.clearGroundWithMask(mineMask, 360, 100);
        advanceTicks(timer, 4);
        gui.render();
        expect(hasGroundSpy.mock.calls.length).toBeLessThan(1000);
        assertMatchesFullRescan();

        // 5. Bomber: 16x22 mask clearing crater at (400, 120)
        hasGroundSpy.mockClear();
        const bombMask = new Mask(16, 22, -8, -14, new Int8Array(16 * 22).fill(1));
        level.clearGroundWithMask(bombMask, 400, 120);
        advanceTicks(timer, 4);
        gui.render();
        expect(hasGroundSpy.mock.calls.length).toBeLessThan(1500);
        assertMatchesFullRescan();

        // 6. Coalesced edits across 4 ticks + clearing the single builder brick completely
        hasGroundSpy.mockClear();
        for (let i = 0; i < 6; i++) level.clearGroundAt(160 + i, 118);
        advanceTicks(timer, 2);
        gui.render();
        expect(hasGroundSpy).not.toHaveBeenCalled(); // waits for 4-tick cadence
        advanceTicks(timer, 2);
        gui.render();
        expect(hasGroundSpy.mock.calls.length).toBeLessThanOrEqual(16 * 8);
        assertMatchesFullRescan();
    });

    it('triggers a full rescan into the reused buffer when switching to a different Level instance with matching dimensions and revision', () => {
        const levelA = createLevel(1600, 160, (_x, y) => y >= 120);
        const levelB = createLevel(1600, 160, (_x, y) => y < 40);
        expect(levelA.getTerrainRevision()).toBe(0);
        expect(levelB.getTerrainRevision()).toBe(0);

        const { game, gui } = createGui(levelA);
        gui.render();
        const bufferRef = getMinimapTerrain(gui)!;
        expect(bufferRef[19 * 100 + 10]).toBe(1);
        expect(bufferRef[0 * 100 + 10]).toBe(0);

        // Switch level instance without advancing 4 ticks
        game.level = levelB;
        gui.render();
        expect(getMinimapTerrain(gui)).toBe(bufferRef);
        expect(bufferRef[19 * 100 + 10]).toBe(0);
        expect(bufferRef[0 * 100 + 10]).toBe(1);
    });
});
