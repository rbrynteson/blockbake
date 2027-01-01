/**
 * @typedef {object} ImageInfo
 * @property {string} extension
 * @property {number} [width]
 * @property {number} [height]
 * @property {number} [orientation] Set when a JPEG has to be rotated, 2 to 8.
 */

/**
 * Recognizes an image from its bytes, because file names and server headers can be wrong.
 * @param {Buffer} data
 * @returns {ImageInfo | null} null when browsers could not show it.
 */
export function readImageInfo(data) {
    try {
        return png(data) ?? jpeg(data) ?? gif(data) ?? webp(data) ?? avif(data) ?? svg(data);
    } catch (error) {
        if (error instanceof RangeError) return null; // The file is cut short.
        throw error;
    }
}

/** @param {Buffer} data */
function png(data) {
    if (data.toString('latin1', 0, 8) !== '\x89PNG\r\n\x1a\n') return null;
    return { extension: 'png', width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

/** @param {Buffer} data */
function gif(data) {
    if (!/^GIF8[79]a$/.test(data.toString('latin1', 0, 6))) return null;
    return { extension: 'gif', width: data.readUInt16LE(6), height: data.readUInt16LE(8) };
}

/** @param {Buffer} data */
function webp(data) {
    if (data.toString('latin1', 0, 4) !== 'RIFF' || data.toString('latin1', 8, 12) !== 'WEBP') return null;
    const format = data.toString('latin1', 12, 16);
    if (format === 'VP8 ') {
        return { extension: 'webp', width: data.readUInt16LE(26) & 0x3fff, height: data.readUInt16LE(28) & 0x3fff };
    }
    if (format === 'VP8L') {
        const bits = data.readUInt32LE(21);
        return { extension: 'webp', width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    return { extension: 'webp', width: data.readUIntLE(24, 3) + 1, height: data.readUIntLE(27, 3) + 1 };
}

/** @param {Buffer} data */
function avif(data) {
    if (!/^ftypavi[fs]$/.test(data.toString('latin1', 4, 12))) return null;
    const at = data.subarray(0, 4096).indexOf('ispe', 0, 'latin1');
    if (at < 0) return { extension: 'avif' };
    return { extension: 'avif', width: data.readUInt32BE(at + 8), height: data.readUInt32BE(at + 12) };
}

/** @param {Buffer} data */
function svg(data) {
    const start = data.toString('utf8', 0, 4096);
    const tag = start.replace(/<!--[\s\S]*?-->/g, '').match(/^\uFEFF?\s*(?:<\?xml[\s\S]*?\?>\s*)?(?:<!DOCTYPE[^>]*>\s*)?(<svg\b[^>]*>)/i)?.[1];
    if (!tag) return null;
    const size = (name) => Number(tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([\\d.]+)(?:px)?["']`))?.[1]);
    const box = tag.match(/\sviewBox\s*=\s*["']([^"']+)["']/)?.[1].trim().split(/[\s,]+/).map(Number);
    const width = Math.round(size('width') || box?.[2] || 0);
    const height = Math.round(size('height') || box?.[3] || 0);
    return { extension: 'svg', ...(width > 0 && height > 0 ? { width, height } : {}) };
}

/** @param {Buffer} data */
function jpeg(data) {
    if (data.length < 4 || data.readUInt16BE(0) !== 0xffd8) return null;
    let orientation = 1;
    for (let at = 2; ; ) {
        if (data.readUInt8(at) !== 0xff) return { extension: 'jpg' };
        const marker = data.readUInt8(at + 1);
        if (marker === 0xff) {
            at++;
            continue;
        }
        const length = data.readUInt16BE(at + 2);
        if (marker === 0xe1 && data.toString('latin1', at + 4, at + 10) === 'Exif\0\0') {
            orientation = exifOrientation(data.subarray(at + 10, at + 2 + length));
        }
        const isSize = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
        if (isSize) {
            const height = data.readUInt16BE(at + 5);
            const width = data.readUInt16BE(at + 7);
            // Phones store portrait photos sideways with a note to rotate them. Browsers follow the note.
            const size = orientation >= 5 ? { width: height, height: width } : { width, height };
            return { extension: 'jpg', ...size, ...(orientation > 1 ? { orientation } : {}) };
        }
        at += 2 + length;
    }
}

/** @param {Buffer} tiff */
function exifOrientation(tiff) {
    try {
        const little = tiff.toString('latin1', 0, 2) === 'II';
        const u16 = (at) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
        const directory = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
        for (let i = 0; i < u16(directory); i++) {
            const entry = directory + 2 + i * 12;
            if (u16(entry) === 0x0112) return u16(entry + 8);
        }
    } catch {
        // Damaged photo details do not matter. The picture itself may be fine.
    }
    return 1;
}
