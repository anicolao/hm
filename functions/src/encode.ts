import { crc32, deflateSync } from 'node:zlib';
import type { Target } from './targets.js';

function chunk(type: string, data: Buffer): Buffer {
	const len = Buffer.alloc(4);
	len.writeUInt32BE(data.length);
	const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(td) >>> 0);
	return Buffer.concat([len, td, crc]);
}

/**
 * Indexed-colour PNG whose palette entry N is the target's native colour code
 * N, so a decoder's palette index is directly the panel colour. The bit depth
 * is the smallest that holds every code (2 for a three-colour panel), which
 * keeps the decoded image small for frames with little RAM.
 */
export function encodePng(px: Uint8Array, w: number, h: number, t: Target): Buffer {
	const maxIndex = Math.max(...t.palette.map((c) => c.index));
	const plte = Buffer.alloc((maxIndex + 1) * 3, 255); // unused codes show as white
	for (const c of t.palette) plte.set(c.rgb, c.index * 3);
	const depth = maxIndex < 2 ? 1 : maxIndex < 4 ? 2 : maxIndex < 16 ? 4 : 8;
	const perByte = 8 / depth, mask = (1 << depth) - 1;
	const stride = Math.ceil(w / perByte);
	const raw = Buffer.alloc((stride + 1) * h);
	for (let y = 0; y < h; y++) {
		const row = y * (stride + 1);
		raw[row] = 0; // filter: none
		for (let x = 0; x < w; x++) {
			const v = px[y * w + x] & mask;
			raw[row + 1 + Math.floor(x / perByte)] |= v << (8 - depth * (1 + (x % perByte)));
		}
	}
	const ihdr = Buffer.alloc(13);
	ihdr.writeUInt32BE(w, 0);
	ihdr.writeUInt32BE(h, 4);
	ihdr[8] = depth;
	ihdr[9] = 3; // colour type: indexed
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk('IHDR', ihdr),
		chunk('PLTE', plte),
		chunk('IDAT', deflateSync(raw, { level: 9, windowBits: t.zlibWindowBits ?? 15 })),
		chunk('IEND', Buffer.alloc(0))
	]);
}

/**
 * Raw panel framebuffer: native colour codes, 4 bits per pixel, two pixels per
 * byte (left pixel in the high nibble), rows top to bottom, no header.
 */
export function encodePacked4(px: Uint8Array): Buffer {
	const out = Buffer.alloc(Math.ceil(px.length / 2));
	for (let i = 0; i < px.length; i++) out[i >> 1] |= i & 1 ? px[i] & 0x0f : (px[i] & 0x0f) << 4;
	return out;
}
