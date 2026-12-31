import { deflateSync } from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});

function chunk(type, data) {
    const body = Buffer.concat([Buffer.from(type), data]);
    let crc = 0xffffffff;
    for (const byte of body) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4);
    return out;
}

/** A valid PNG with a simple two-color gradient, so tests need no image files. */
export function png(width, height, from = [35, 87, 137], to = [241, 211, 2]) {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header.set([8, 2], 8);
    const rows = Buffer.alloc((width * 3 + 1) * height);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const mix = (x / width + y / height) / 2;
            const at = y * (width * 3 + 1) + 1 + x * 3;
            for (let c = 0; c < 3; c++) rows[at + c] = Math.round(from[c] + (to[c] - from[c]) * mix);
        }
    }
    return Buffer.concat([
        Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
        chunk('IHDR', header),
        chunk('IDAT', deflateSync(rows)),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}

/** Just enough of a JPEG to read its size, with an optional rotation note. */
export function jpegHeader(width, height, orientation) {
    const parts = [Buffer.from([0xff, 0xd8])];
    if (orientation) {
        const tiff = Buffer.alloc(26);
        tiff.write('MM', 0, 'latin1');
        tiff.writeUInt16BE(42, 2);
        tiff.writeUInt32BE(8, 4);
        tiff.writeUInt16BE(1, 8);
        tiff.writeUInt16BE(0x0112, 10);
        tiff.writeUInt16BE(3, 12);
        tiff.writeUInt32BE(1, 14);
        tiff.writeUInt16BE(orientation, 18);
        const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
        const head = Buffer.from([0xff, 0xe1, 0, 0]);
        head.writeUInt16BE(body.length + 2, 2);
        parts.push(head, body);
    }
    const size = Buffer.from([0xff, 0xc0, 0, 11, 8, 0, 0, 0, 0, 1, 1, 0x11, 0]);
    size.writeUInt16BE(height, 5);
    size.writeUInt16BE(width, 7);
    parts.push(size);
    return Buffer.concat(parts);
}

/** A valid one-page PDF. */
export function pdf(line) {
    const content = `BT /F1 20 Tf 60 700 Td (${line}) Tj ET`;
    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
        `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ];
    let out = '%PDF-1.4\n';
    const offsets = objects.map((object, i) => {
        const at = out.length;
        out += `${i + 1} 0 obj\n${object}\nendobj\n`;
        return at;
    });
    const start = out.length;
    const rows = offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('');
    out += `xref\n0 6\n0000000000 65535 f \n${rows}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
    return Buffer.from(out, 'latin1');
}
