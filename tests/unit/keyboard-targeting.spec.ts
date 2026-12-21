import { describe, expect, it, vi } from 'vitest';
import type { Game } from '../../src/game/game';
import { Lemming } from '../../src/game/game-play/lemming';
import { KeyboardTargeting } from '../../src/game/view/keyboard-targeting';
import type { Stage } from '../../src/game/view/stage';

describe('keyboard lemming targeting', () => {
    it('cycles selectable lemmings, follows them and assigns only the selected target', () => {
        const canvas = document.createElement('canvas');
        canvas.tabIndex = 0;
        document.body.append(canvas);
        const first = new Lemming(24, 30, 0);
        const second = new Lemming(80, 35, 1);
        second.lookRight = false;
        const unavailable = new Lemming(90, 35, 2);
        unavailable.disable();
        const all = [first, second, unavailable];
        const game = { getLemmingManager: () => ({
            getSelectableLemmings: () => all.filter(lem => !lem.removed && !lem.isDisabled()),
            getLemming: (id: number) => all[id],
        }) } as unknown as Game;
        let marker: (() => { x: number; y: number } | null) | null = null;
        const stage = { setKeyboardTarget: (value: typeof marker) => { marker = value; },
            revealGamePosition: vi.fn(), redraw: vi.fn() } as unknown as Stage;
        const assign = vi.fn(), announce = vi.fn();
        const controller = new KeyboardTargeting(canvas, stage, () => game, assign, announce);
        const key = (name: string) => canvas.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
        canvas.focus();
        expect(announce).toHaveBeenLastCalledWith(expect.stringContaining('left and right arrows'));
        key('Enter');
        expect(assign).not.toHaveBeenCalled();
        key('ArrowRight');
        expect(stage.revealGamePosition).toHaveBeenLastCalledWith(24, 30);
        expect(marker!()).toMatchObject({ x: 24, y: 30 });
        key('ArrowRight');
        expect(stage.revealGamePosition).toHaveBeenLastCalledWith(80, 35);
        expect(announce).toHaveBeenLastCalledWith(expect.stringContaining('Lemming 2 of 2'));
        key('Enter');
        expect(assign).toHaveBeenCalledWith(game, 1);
        second.remove();
        key('Enter');
        expect(assign).toHaveBeenCalledTimes(1);
        expect(announce).toHaveBeenLastCalledWith(expect.stringContaining('Choose a lemming'));
        key('ArrowLeft');
        expect(stage.revealGamePosition).toHaveBeenLastCalledWith(24, 30);
        controller.dispose();
        expect(marker).toBeNull();
        canvas.remove();
    });

    it('pans the viewport with plain arrows, Home, and End during level preview', () => {
        const canvas = document.createElement('canvas');
        canvas.tabIndex = 0;
        document.body.append(canvas);
        const viewport = { x: 200, y: 0, width: 400, height: 160, worldWidth: 1600, worldHeight: 160 };
        const stage = {
            setKeyboardTarget: vi.fn(),
            revealGamePosition: vi.fn(),
            redraw: vi.fn(),
            getGameViewport: vi.fn(() => ({ ...viewport })),
            panGameBy: vi.fn((dx: number, dy = 0) => {
                viewport.x = Math.max(0, Math.min(viewport.worldWidth - viewport.width, viewport.x + dx));
                viewport.y = Math.max(0, Math.min(viewport.worldHeight - viewport.height, viewport.y + dy));
            }),
        } as unknown as Stage;
        const assign = vi.fn(), announce = vi.fn();
        const controller = new KeyboardTargeting(canvas, stage, () => null, assign, announce);
        const key = (name: string, init: KeyboardEventInit = {}) =>
            canvas.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));

        canvas.focus();
        expect(announce).toHaveBeenLastCalledWith(expect.stringContaining('move the level view'));

        key('Enter');
        expect(announce).toHaveBeenLastCalledWith('Start the level to choose a lemming.');

        key('ArrowRight');
        expect(stage.panGameBy).toHaveBeenLastCalledWith(200, 0);
        expect(viewport.x).toBe(400);
        expect(announce).toHaveBeenLastCalledWith('Moved view right, 33% across level.');

        key('End');
        expect(viewport.x).toBe(1200);
        expect(announce).toHaveBeenLastCalledWith('Moved to right edge of level.');

        key('ArrowRight');
        expect(announce).toHaveBeenLastCalledWith('At right edge of level.');

        key('Home');
        expect(viewport.x).toBe(0);
        expect(announce).toHaveBeenLastCalledWith('Moved to left edge of level.');

        key('ArrowLeft');
        expect(announce).toHaveBeenLastCalledWith('At left edge of level.');

        controller.dispose();
        canvas.remove();
    });

    it('pans horizontally and vertically with Shift+Arrows during active play while preserving lemming cycling', () => {
        const canvas = document.createElement('canvas');
        canvas.tabIndex = 0;
        document.body.append(canvas);
        const lem = new Lemming(50, 40, 0);
        const game = {
            getLemmingManager: () => ({
                getSelectableLemmings: () => [lem],
                getLemming: () => lem,
            }),
        } as unknown as Game;
        const viewport = { x: 200, y: 0, width: 400, height: 80, worldWidth: 1600, worldHeight: 160 };
        const stage = {
            setKeyboardTarget: vi.fn(),
            revealGamePosition: vi.fn(),
            redraw: vi.fn(),
            getGameViewport: vi.fn(() => ({ ...viewport })),
            panGameBy: vi.fn((dx: number, dy = 0) => {
                viewport.x = Math.max(0, Math.min(viewport.worldWidth - viewport.width, viewport.x + dx));
                viewport.y = Math.max(0, Math.min(viewport.worldHeight - viewport.height, viewport.y + dy));
            }),
        } as unknown as Stage;
        const assign = vi.fn(), announce = vi.fn();
        const controller = new KeyboardTargeting(canvas, stage, () => game, assign, announce);
        const key = (name: string, init: KeyboardEventInit = {}) =>
            canvas.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));

        key('ArrowRight');
        expect(stage.revealGamePosition).toHaveBeenCalledWith(50, 40);
        expect(stage.panGameBy).not.toHaveBeenCalled();

        key('ArrowRight', { shiftKey: true });
        expect(stage.panGameBy).toHaveBeenLastCalledWith(200, 0);
        expect(viewport.x).toBe(400);
        expect(announce).toHaveBeenLastCalledWith('Moved view right, 33% across level.');

        key('ArrowLeft', { shiftKey: true });
        expect(stage.panGameBy).toHaveBeenLastCalledWith(-200, 0);
        expect(viewport.x).toBe(200);

        key('ArrowDown', { shiftKey: true });
        expect(stage.panGameBy).toHaveBeenLastCalledWith(0, 80);
        expect(viewport.y).toBe(80);
        expect(announce).toHaveBeenLastCalledWith('Moved to bottom edge of level.');

        key('ArrowUp', { shiftKey: true });
        expect(stage.panGameBy).toHaveBeenLastCalledWith(0, -80);
        expect(viewport.y).toBe(0);
        expect(announce).toHaveBeenLastCalledWith('Moved to top edge of level.');

        controller.dispose();
        canvas.remove();
    });

    it('throttles and deduplicates pan announcements on key repeat', () => {
        vi.useFakeTimers();
        try {
            const canvas = document.createElement('canvas');
            canvas.tabIndex = 0;
            document.body.append(canvas);
            const viewport = { x: 0, y: 0, width: 400, height: 160, worldWidth: 1600, worldHeight: 160 };
            const stage = {
                setKeyboardTarget: vi.fn(),
                revealGamePosition: vi.fn(),
                redraw: vi.fn(),
                getGameViewport: vi.fn(() => ({ ...viewport })),
                panGameBy: vi.fn((dx: number) => {
                    viewport.x = Math.max(0, Math.min(viewport.worldWidth - viewport.width, viewport.x + dx));
                }),
            } as unknown as Stage;
            const announce = vi.fn();
            const controller = new KeyboardTargeting(canvas, stage, () => null, vi.fn(), announce);
            const pressRight = (repeat: boolean) =>
                canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', repeat, bubbles: true, cancelable: true }));

            pressRight(false);
            expect(announce).toHaveBeenCalledTimes(1);
            vi.advanceTimersByTime(50);
            pressRight(true);
            expect(announce).toHaveBeenCalledTimes(1);
            vi.advanceTimersByTime(300);
            pressRight(true);
            expect(announce).toHaveBeenCalledTimes(2);
            // Reaching the right edge announces immediately, then deduplicates further repeats at the edge.
            viewport.x = 1000;
            vi.advanceTimersByTime(50);
            pressRight(true);
            expect(announce).toHaveBeenCalledTimes(3);
            expect(announce).toHaveBeenLastCalledWith('Moved to right edge of level.');
            pressRight(true);
            expect(announce).toHaveBeenCalledTimes(4);
            expect(announce).toHaveBeenLastCalledWith('At right edge of level.');
            vi.advanceTimersByTime(500);
            pressRight(true);
            expect(announce).toHaveBeenCalledTimes(4);

            controller.dispose();
            canvas.remove();
        } finally {
            vi.useRealTimers();
        }
    });
});
