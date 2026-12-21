export interface CompositeRegion {
    x: number;
    y: number;
    width: number;
    height: number;
}

const IS_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 0x04;

/** Composite native RGBA foreground pixels over a background into a reusable
 * buffer. Game artwork is normally either transparent or fully opaque; the
 * remaining case preserves source-over semantics for partially opaque pixels.
 * The three buffers must be distinct and of equal, whole-pixel length.
 * An optional pixel rectangle and full buffer stride restrict work to the
 * visible viewport slice.
 */
export function compositeNativeLayers(background: Uint8ClampedArray, foreground: Uint8ClampedArray,
    output: Uint8ClampedArray, region?: CompositeRegion, stride?: number): void {
    if (background.length !== foreground.length || output.length !== background.length || background.length % 4 !== 0 ||
        output.buffer === foreground.buffer || output.buffer === background.buffer) {
        throw new Error('Native compositing buffers must be distinct and have matching RGBA dimensions.');
    }

    const totalPixels = background.length >>> 2;
    if (totalPixels === 0) return;

    let startX = 0;
    let startY = 0;
    let endX = totalPixels;
    let endY = 1;
    let rowStride = totalPixels;

    if (region !== undefined) {
        if (stride === undefined || !Number.isInteger(stride) || stride <= 0 || totalPixels % stride !== 0) {
            throw new Error('Native compositing region requires a positive integer stride dividing the buffer pixel count.');
        }
        const totalHeight = totalPixels / stride;
        rowStride = stride;
        startX = Math.max(0, Math.floor(region.x));
        startY = Math.max(0, Math.floor(region.y));
        endX = Math.min(stride, Math.ceil(region.x + region.width));
        endY = Math.min(totalHeight, Math.ceil(region.y + region.height));
        if (startX >= endX || startY >= endY) return;
    }

    const canUseUint32 = IS_LITTLE_ENDIAN &&
        (background.byteOffset & 3) === 0 &&
        (foreground.byteOffset & 3) === 0 &&
        (output.byteOffset & 3) === 0;

    if (canUseUint32) {
        const bg32 = new Uint32Array(background.buffer, background.byteOffset, totalPixels);
        const fg32 = new Uint32Array(foreground.buffer, foreground.byteOffset, totalPixels);
        const out32 = new Uint32Array(output.buffer, output.byteOffset, totalPixels);

        if (startX === 0 && endX === rowStride) {
            const firstPixel = startY * rowStride;
            const lastPixel = endY * rowStride;
            out32.set(bg32.subarray(firstPixel, lastPixel), firstPixel);
            for (let p = firstPixel; p < lastPixel; p++) {
                const fgPixel = fg32[p];
                const alpha = fgPixel >>> 24;
                if (alpha === 0) continue;
                if (alpha === 255) {
                    out32[p] = fgPixel;
                    continue;
                }
                const index = p << 2;
                const backgroundAlpha = background[index + 3];
                const backgroundWeight = backgroundAlpha * (255 - alpha) / 255;
                const resultAlpha = alpha + backgroundWeight;
                output[index] = (foreground[index] * alpha + background[index] * backgroundWeight) / resultAlpha;
                output[index + 1] = (foreground[index + 1] * alpha + background[index + 1] * backgroundWeight) / resultAlpha;
                output[index + 2] = (foreground[index + 2] * alpha + background[index + 2] * backgroundWeight) / resultAlpha;
                output[index + 3] = resultAlpha;
            }
            return;
        }

        for (let y = startY; y < endY; y++) {
            const rowOffset = y * rowStride;
            const rowStart = rowOffset + startX;
            const rowEnd = rowOffset + endX;
            out32.set(bg32.subarray(rowStart, rowEnd), rowStart);
            for (let p = rowStart; p < rowEnd; p++) {
                const fgPixel = fg32[p];
                const alpha = fgPixel >>> 24;
                if (alpha === 0) continue;
                if (alpha === 255) {
                    out32[p] = fgPixel;
                    continue;
                }
                const index = p << 2;
                const backgroundAlpha = background[index + 3];
                const backgroundWeight = backgroundAlpha * (255 - alpha) / 255;
                const resultAlpha = alpha + backgroundWeight;
                output[index] = (foreground[index] * alpha + background[index] * backgroundWeight) / resultAlpha;
                output[index + 1] = (foreground[index + 1] * alpha + background[index + 1] * backgroundWeight) / resultAlpha;
                output[index + 2] = (foreground[index + 2] * alpha + background[index + 2] * backgroundWeight) / resultAlpha;
                output[index + 3] = resultAlpha;
            }
        }
        return;
    }

    // Fallback for non-little-endian or unaligned byte offsets.
    for (let y = startY; y < endY; y++) {
        const rowByteOffset = y * rowStride * 4;
        const startByte = rowByteOffset + startX * 4;
        const endByte = rowByteOffset + endX * 4;
        output.set(background.subarray(startByte, endByte), startByte);
        for (let index = startByte; index < endByte; index += 4) {
            const alpha = foreground[index + 3];
            if (alpha === 0) continue;
            if (alpha === 255) {
                output[index] = foreground[index];
                output[index + 1] = foreground[index + 1];
                output[index + 2] = foreground[index + 2];
                output[index + 3] = 255;
                continue;
            }
            const backgroundAlpha = background[index + 3];
            const backgroundWeight = backgroundAlpha * (255 - alpha) / 255;
            const resultAlpha = alpha + backgroundWeight;
            output[index] = (foreground[index] * alpha + background[index] * backgroundWeight) / resultAlpha;
            output[index + 1] = (foreground[index + 1] * alpha + background[index + 1] * backgroundWeight) / resultAlpha;
            output[index + 2] = (foreground[index + 2] * alpha + background[index + 2] * backgroundWeight) / resultAlpha;
            output[index + 3] = resultAlpha;
        }
    }
}

/** Downsample and composite native RGBA foreground over background into a
 * smaller minimap buffer using nearest-neighbor sampling, keeping the full
 * level (terrain and animated objects) accurate without compositing all
 * off-viewport pixels at full 2× resolution.
 */
export function compositeNativeMinimap(
    background: Uint8ClampedArray,
    foreground: Uint8ClampedArray,
    output: Uint8ClampedArray,
    srcWidth: number,
    srcHeight: number,
    dstWidth: number,
    dstHeight: number,
): void {
    const srcPixels = srcWidth * srcHeight;
    const dstPixels = dstWidth * dstHeight;
    if (!Number.isInteger(srcWidth) || !Number.isInteger(srcHeight) || srcWidth <= 0 || srcHeight <= 0 ||
        !Number.isInteger(dstWidth) || !Number.isInteger(dstHeight) || dstWidth <= 0 || dstHeight <= 0 ||
        background.length !== srcPixels * 4 || foreground.length !== srcPixels * 4 ||
        output.length !== dstPixels * 4 ||
        output.buffer === background.buffer || output.buffer === foreground.buffer) {
        throw new Error('Native minimap compositing buffers must be distinct and match their RGBA dimensions.');
    }

    const canUseUint32 = IS_LITTLE_ENDIAN &&
        (background.byteOffset & 3) === 0 &&
        (foreground.byteOffset & 3) === 0 &&
        (output.byteOffset & 3) === 0;

    if (canUseUint32) {
        const bg32 = new Uint32Array(background.buffer, background.byteOffset, srcPixels);
        const fg32 = new Uint32Array(foreground.buffer, foreground.byteOffset, srcPixels);
        const out32 = new Uint32Array(output.buffer, output.byteOffset, dstPixels);

        for (let dy = 0; dy < dstHeight; dy++) {
            const srcRow = Math.floor((dy * srcHeight) / dstHeight) * srcWidth;
            const dstRow = dy * dstWidth;
            for (let dx = 0; dx < dstWidth; dx++) {
                const sp = srcRow + Math.floor((dx * srcWidth) / dstWidth);
                const dp = dstRow + dx;
                const fgPixel = fg32[sp];
                const alpha = fgPixel >>> 24;
                if (alpha === 0) {
                    out32[dp] = bg32[sp];
                    continue;
                }
                if (alpha === 255) {
                    out32[dp] = fgPixel;
                    continue;
                }
                const srcIndex = sp << 2;
                const dstIndex = dp << 2;
                const backgroundAlpha = background[srcIndex + 3];
                const backgroundWeight = backgroundAlpha * (255 - alpha) / 255;
                const resultAlpha = alpha + backgroundWeight;
                output[dstIndex] = (foreground[srcIndex] * alpha + background[srcIndex] * backgroundWeight) / resultAlpha;
                output[dstIndex + 1] = (foreground[srcIndex + 1] * alpha + background[srcIndex + 1] * backgroundWeight) / resultAlpha;
                output[dstIndex + 2] = (foreground[srcIndex + 2] * alpha + background[srcIndex + 2] * backgroundWeight) / resultAlpha;
                output[dstIndex + 3] = resultAlpha;
            }
        }
        return;
    }

    for (let dy = 0; dy < dstHeight; dy++) {
        const srcRow = Math.floor((dy * srcHeight) / dstHeight) * srcWidth;
        const dstRow = dy * dstWidth;
        for (let dx = 0; dx < dstWidth; dx++) {
            const srcIndex = (srcRow + Math.floor((dx * srcWidth) / dstWidth)) << 2;
            const dstIndex = (dstRow + dx) << 2;
            const alpha = foreground[srcIndex + 3];
            if (alpha === 0) {
                output[dstIndex] = background[srcIndex];
                output[dstIndex + 1] = background[srcIndex + 1];
                output[dstIndex + 2] = background[srcIndex + 2];
                output[dstIndex + 3] = background[srcIndex + 3];
                continue;
            }
            if (alpha === 255) {
                output[dstIndex] = foreground[srcIndex];
                output[dstIndex + 1] = foreground[srcIndex + 1];
                output[dstIndex + 2] = foreground[srcIndex + 2];
                output[dstIndex + 3] = 255;
                continue;
            }
            const backgroundAlpha = background[srcIndex + 3];
            const backgroundWeight = backgroundAlpha * (255 - alpha) / 255;
            const resultAlpha = alpha + backgroundWeight;
            output[dstIndex] = (foreground[srcIndex] * alpha + background[srcIndex] * backgroundWeight) / resultAlpha;
            output[dstIndex + 1] = (foreground[srcIndex + 1] * alpha + background[srcIndex + 1] * backgroundWeight) / resultAlpha;
            output[dstIndex + 2] = (foreground[srcIndex + 2] * alpha + background[srcIndex + 2] * backgroundWeight) / resultAlpha;
            output[dstIndex + 3] = resultAlpha;
        }
    }
}
