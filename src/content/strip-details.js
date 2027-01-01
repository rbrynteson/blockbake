/**
 * Removes details hidden in a photo, such as where and when it was taken, without touching the
 * picture itself. Keeps the color profile, and the note that says which way up a photo goes.
 * @param {Buffer} data
 * @param {string} extension From readImageInfo().
 * @param {number} [orientation] The photo's rotation note, 1 to 8.
 * @returns {Buffer}
 */
export function stripDetails(data, extension, orientation = 1) {
    if (extension === 'jpg') return jpeg(data, orientation);
    if (extension === 'png') return png(data);
    if (extension === 'webp') return webp(data);
    return data;
}

/**
 * @param {Buffer} data
 * @param {number} orientation
 */
function jpeg(data, orientation) {
    const parts = [data.subarray(0, 2)];
    let noted = orientation < 2 || orientation > 8;
    for (let at = 2; at + 4 <= data.length; ) {
        if (data[at] !== 0xff) {
            parts.push(data.subarray(at)); // Damaged. Leave the rest for the browser to make sense of.
            break;
        }
        const marker = data[at + 1];
        if (marker === 0xff) {
            at++;
            continue;
        }
        let end = Math.min(at + 2 + data.readUInt16BE(at + 2), data.length);
        if (marker === 0xda) end = scanEnd(data, end);
        if (keepInJpeg(data, at, marker)) {
            // The note goes after the JFIF header, which must come first.
            if (!noted && marker !== 0xe0) {
                parts.push(orientationNote(orientation));
                noted = true;
            }
            parts.push(data.subarray(at, end));
        }
        at = end;
        // Phones can add more pictures after the end, each with its own details.
        if (data[at] === 0xff && data[at + 1] === 0xd9) {
            parts.push(data.subarray(at, at + 2));
            break;
        }
    }
    return Buffer.concat(parts);
}

/**
 * @param {Buffer} data
 * @param {number} at
 * @param {number} marker
 */
function keepInJpeg(data, at, marker) {
    if (marker === 0xfe) return false; // Comment
    if (marker === 0xe2) return data.toString('latin1', at + 4, at + 15) === 'ICC_PROFILE';
    // 0xe0 is the JFIF header, and 0xee says how the colors are stored.
    return marker < 0xe0 || marker > 0xef || marker === 0xe0 || marker === 0xee;
}

/**
 * Finds where the picture data that starts here ends.
 * @param {Buffer} data
 * @param {number} from
 */
function scanEnd(data, from) {
    for (let at = data.indexOf(0xff, from); at >= 0 && at + 1 < data.length; at = data.indexOf(0xff, at + 1)) {
        const next = data[at + 1];
        if (next !== 0 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) return at;
    }
    return data.length;
}

/** @param {number} orientation */
function orientationNote(orientation) {
    // Exif data with a single entry: tag 0x0112, one 16-bit number.
    const note = Buffer.from('ffe100224578696600004d4d002a00000008000101120003000000010000000000000000', 'hex');
    note.writeUInt16BE(orientation, 28);
    return note;
}

/** @param {Buffer} data */
function png(data) {
    const parts = [data.subarray(0, 8)];
    for (let at = 8; at + 8 <= data.length; ) {
        const end = Math.min(at + 12 + data.readUInt32BE(at), data.length);
        const type = data.toString('latin1', at + 4, at + 8);
        if (!['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'].includes(type)) parts.push(data.subarray(at, end));
        if (type === 'IEND') break;
        at = end;
    }
    return Buffer.concat(parts);
}

/** @param {Buffer} data */
function webp(data) {
    const parts = [Buffer.from(data.subarray(0, 12))];
    for (let at = 12; at + 8 <= data.length; ) {
        const size = data.readUInt32LE(at + 4);
        const end = Math.min(at + 8 + size + (size % 2), data.length);
        const type = data.toString('latin1', at, at + 4);
        if (type !== 'EXIF' && type !== 'XMP ') {
            const part = Buffer.from(data.subarray(at, end));
            if (type === 'VP8X' && part.length > 8) part[8] &= ~0x0c; // No longer has either one.
            parts.push(part);
        }
        at = end;
    }
    const out = Buffer.concat(parts);
    out.writeUInt32LE(out.length - 8, 4);
    return out;
}
