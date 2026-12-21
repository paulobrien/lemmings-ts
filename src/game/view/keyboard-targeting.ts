import type { Game } from '../game';
import { Position2D } from '../utilities/position2d';
import type { Stage } from './stage';

export interface GameViewportBounds {
    x: number;
    y: number;
    width: number;
    height: number;
    worldWidth: number;
    worldHeight: number;
}

export const HORIZONTAL_PAN_STEP = 200;
export const VERTICAL_PAN_STEP = 80;
export const VIEWPORT_EDGE_EPSILON = 0.5;
const REPEAT_ANNOUNCE_INTERVAL_MS = 300;

/** Format a concise screen-reader announcement after panning the level view. */
export function describeViewportPan(
    before: GameViewportBounds | null,
    after: GameViewportBounds | null,
    axis: 'horizontal' | 'vertical',
    direction: -1 | 1,
): { message: string; atEdge: boolean } {
    if (!after) {
        if (axis === 'horizontal') {
            return { message: direction < 0 ? 'Moved view left.' : 'Moved view right.', atEdge: false };
        }
        return { message: direction < 0 ? 'Moved view up.' : 'Moved view down.', atEdge: false };
    }
    if (axis === 'horizontal') {
        const maxX = Math.max(0, after.worldWidth - after.width);
        if (maxX <= VIEWPORT_EDGE_EPSILON) {
            return { message: 'Entire level width is already in view.', atEdge: true };
        }
        if (after.x <= VIEWPORT_EDGE_EPSILON) {
            const wasAtEdge = !!before && before.x <= VIEWPORT_EDGE_EPSILON;
            return { message: wasAtEdge ? 'At left edge of level.' : 'Moved to left edge of level.', atEdge: true };
        }
        if (after.x >= maxX - VIEWPORT_EDGE_EPSILON) {
            const wasAtEdge = !!before && before.x >= maxX - VIEWPORT_EDGE_EPSILON;
            return { message: wasAtEdge ? 'At right edge of level.' : 'Moved to right edge of level.', atEdge: true };
        }
        const percent = Math.round((after.x / maxX) * 100);
        return { message: `Moved view ${direction < 0 ? 'left' : 'right'}, ${percent}% across level.`, atEdge: false };
    }
    const maxY = Math.max(0, after.worldHeight - after.height);
    if (maxY <= VIEWPORT_EDGE_EPSILON) {
        return { message: 'Full level height is already in view.', atEdge: true };
    }
    if (after.y <= VIEWPORT_EDGE_EPSILON) {
        const wasAtEdge = !!before && before.y <= VIEWPORT_EDGE_EPSILON;
        return { message: wasAtEdge ? 'At top edge of level.' : 'Moved to top edge of level.', atEdge: true };
    }
    if (after.y >= maxY - VIEWPORT_EDGE_EPSILON) {
        const wasAtEdge = !!before && before.y >= maxY - VIEWPORT_EDGE_EPSILON;
        return { message: wasAtEdge ? 'At bottom edge of level.' : 'Moved to bottom edge of level.', atEdge: true };
    }
    const percent = Math.round((after.y / maxY) * 100);
    return { message: `Moved view ${direction < 0 ? 'up' : 'down'}, ${percent}% down level.`, atEdge: false };
}

/** Keyboard users can cycle live lemmings, assign skills, and pan the level view. */
export class KeyboardTargeting {
    private selectedId: number | null = null;
    private selectedGame: Game | null = null;
    private lastPanAnnouncement = '';
    private lastPanAnnouncementTime = 0;

    constructor(
        private readonly canvas: HTMLCanvasElement,
        private readonly stage: Stage,
        private readonly getGame: () => Game | null,
        private readonly assign: (game: Game, id: number) => void,
        private readonly announce: (message: string) => void,
    ) {
        canvas.addEventListener('keydown', this.onKeyDown);
        canvas.addEventListener('focus', this.onFocus);
        stage.setKeyboardTarget(() => {
            const game = this.getGame();
            if (!game || game !== this.selectedGame || this.selectedId === null) return null;
            const lem = game.getLemmingManager().getLemming(this.selectedId);
            return lem && !lem.removed && !lem.isDisabled() ? new Position2D(lem.x, lem.y) : null;
        });
    }

    public reset(): void {
        this.selectedId = null;
        this.selectedGame = null;
        this.lastPanAnnouncement = '';
        this.lastPanAnnouncementTime = 0;
        this.stage.redraw();
    }

    public dispose(): void {
        this.canvas.removeEventListener('keydown', this.onKeyDown);
        this.canvas.removeEventListener('focus', this.onFocus);
        this.stage.setKeyboardTarget(null);
    }

    private onFocus = (): void => {
        if (!this.getGame()) {
            this.announce('Use left and right arrows, Home, or End to move the level view. Start the level to choose a lemming.');
            return;
        }
        this.announce('Use left and right arrows to choose a lemming, Enter to assign the selected skill, and Shift with arrow keys to move the level view.');
    };

    private announcePan(message: string, repeat: boolean, atEdge: boolean): void {
        const now = Date.now();
        if (repeat) {
            if (message === this.lastPanAnnouncement) return;
            if (!atEdge && now - this.lastPanAnnouncementTime < REPEAT_ANNOUNCE_INTERVAL_MS) return;
        }
        this.lastPanAnnouncement = message;
        this.lastPanAnnouncementTime = now;
        this.announce(message);
    }

    private panViewport(key: string, repeat: boolean): void {
        const before = this.stage.getGameViewport?.() ?? null;
        let axis: 'horizontal' | 'vertical' = 'horizontal';
        let direction: -1 | 1 = 1;
        if (key === 'ArrowLeft') {
            direction = -1;
            this.stage.panGameBy(-HORIZONTAL_PAN_STEP, 0);
        } else if (key === 'ArrowRight') {
            direction = 1;
            this.stage.panGameBy(HORIZONTAL_PAN_STEP, 0);
        } else if (key === 'Home') {
            direction = -1;
            if (before) this.stage.panGameBy(-before.x, 0);
        } else if (key === 'End') {
            direction = 1;
            if (before) {
                const maxX = Math.max(0, before.worldWidth - before.width);
                this.stage.panGameBy(maxX - before.x, 0);
            }
        } else if (key === 'ArrowUp') {
            axis = 'vertical';
            direction = -1;
            this.stage.panGameBy(0, -VERTICAL_PAN_STEP);
        } else if (key === 'ArrowDown') {
            axis = 'vertical';
            direction = 1;
            this.stage.panGameBy(0, VERTICAL_PAN_STEP);
        }
        const after = this.stage.getGameViewport?.() ?? null;
        const { message, atEdge } = describeViewportPan(before, after, axis, direction);
        this.announcePan(message, repeat, atEdge);
    }

    private onKeyDown = (event: KeyboardEvent): void => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.shiftKey) {
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            this.panViewport(event.key, event.repeat);
            return;
        }
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter'].includes(event.key)) return;
        event.preventDefault();
        const game = this.getGame();
        if (!game) {
            if (event.key === 'Enter') {
                this.announce('Start the level to choose a lemming.');
                return;
            }
            this.panViewport(event.key, event.repeat);
            return;
        }
        if (game !== this.selectedGame) {
            this.selectedGame = game;
            this.selectedId = null;
        }
        const lemmings = game.getLemmingManager().getSelectableLemmings();
        if (!lemmings.length) {
            this.selectedId = null;
            this.stage.redraw();
            this.announce('No lemmings are available yet.');
            return;
        }
        const index = lemmings.findIndex(lem => lem.id === this.selectedId);
        if (event.key === 'Enter') {
            if (index < 0) {
                this.selectedId = null;
                this.stage.redraw();
                this.announce('Choose a lemming with the left or right arrow first.');
                return;
            }
            this.assign(game, lemmings[index].id);
            return;
        }
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? lemmings.length - 1
            : index < 0 ? (event.key === 'ArrowRight' ? 0 : lemmings.length - 1)
                : (index + (event.key === 'ArrowRight' ? 1 : -1) + lemmings.length) % lemmings.length;
        const lem = lemmings[next];
        this.selectedId = lem.id;
        this.stage.revealGamePosition(lem.x, lem.y);
        const direction = lem.lookRight ? 'right' : 'left';
        this.announce(`Lemming ${next + 1} of ${lemmings.length}, ${lem.action?.getActionName() || 'active'}, facing ${direction}.`);
    };
}
