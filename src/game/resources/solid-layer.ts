
/** Axis-aligned inclusive pixel bounds of modified terrain in a SolidLayer. */
export interface TerrainDirtyRect {
    readonly minX: number;
    readonly minY: number;
    readonly maxX: number;
    readonly maxY: number;
}

/** Handles a mask of points for the level background
 *   that defines the solid points of the level */
export class SolidLayer {

    /** the background mask 0=noGround / 1=ground*/
    private groundMask?: Int8Array;

    public width = 0;
    public height = 0;

    private terrainRevision = 0;
    private hasDirtyBounds = false;
    private dirtyMinX = 0;
    private dirtyMinY = 0;
    private dirtyMaxX = -1;
    private dirtyMaxY = -1;


    /** check if a point is solid */
    public hasGroundAt(x: number, y: number): boolean {
        if (!this.groundMask) {
            return false;
        }

        if ((x < 0) || (x >= this.width)) {
            return false;
        }

        if ((y < 0) || (y >= this.height)) {
            return false;
        }

        return (this.groundMask[x + y * this.width] != 0);
    }

    /** clear a point  */
    public clearGroundAt(x: number, y: number) {
        if (x < 0 || x >= this.width || y < 0 || y >= this.height) return;
        if (!this.groundMask) {
            return false;
        }

        const index = x + y * this.width;
        if (this.groundMask[index] === 0) return;

        this.groundMask[index] = 0;
        this.recordMutation(x, y);
    }

    /** set a point  */
    public setGroundAt(x: number, y: number) {
        if (x < 0 || x >= this.width || y < 0 || y >= this.height) return;
        if (!this.groundMask) {
            return false;
        }

        const index = x + y * this.width;
        if (this.groundMask[index] === 1) return;

        const wasSolid = this.groundMask[index] !== 0;
        this.groundMask[index] = 1;
        if (!wasSolid) this.recordMutation(x, y);
    }

    /** Monotonic counter incremented whenever a pixel's solid state changes. */
    public getTerrainRevision(): number {
        return this.terrainRevision;
    }

    /** Return and clear the inclusive pixel bounds modified since the last consume. */
    public consumeDirtyBounds(): TerrainDirtyRect | null {
        if (!this.hasDirtyBounds) return null;

        const rect: TerrainDirtyRect = {
            minX: this.dirtyMinX,
            minY: this.dirtyMinY,
            maxX: this.dirtyMaxX,
            maxY: this.dirtyMaxY,
        };
        this.hasDirtyBounds = false;
        this.dirtyMinX = 0;
        this.dirtyMinY = 0;
        this.dirtyMaxX = -1;
        this.dirtyMaxY = -1;
        return rect;
    }

    private recordMutation(x: number, y: number): void {
        this.terrainRevision++;
        if (!this.hasDirtyBounds) {
            this.dirtyMinX = x;
            this.dirtyMinY = y;
            this.dirtyMaxX = x;
            this.dirtyMaxY = y;
            this.hasDirtyBounds = true;
            return;
        }
        if (x < this.dirtyMinX) this.dirtyMinX = x;
        if (y < this.dirtyMinY) this.dirtyMinY = y;
        if (x > this.dirtyMaxX) this.dirtyMaxX = x;
        if (y > this.dirtyMaxY) this.dirtyMaxY = y;
    }

    constructor(width: number, height: number, mask?: Int8Array) {
        this.width = width;
        this.height = height;
        this.groundMask = mask;
    }

}


