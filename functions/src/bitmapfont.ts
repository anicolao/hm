/**
 * Hinted 1-bit text from glyphs pre-rendered by FreeType (tools/gen_glyphs.py).
 * Text is measured here and blitted straight into the palette-index image after
 * the antialiased graphics have been quantized.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

type Glyph = [w: number, h: number, left: number, top: number, advance: number, offset: number];
interface Size { ascent: number; descent: number; glyphs: Record<string, Glyph> }
interface Face { sizes: Record<string, Size>; bits: Buffer; min: number; max: number }

const faces = new Map<string, Face>();

function face(name: 'sans' | 'sans-bold'): Face {
	let f = faces.get(name);
	if (!f) {
		const buf = readFileSync(fileURLToPath(new URL(`../fonts/${name}.glyphs`, import.meta.url)));
		if (buf.toString('ascii', 0, 4) !== 'GLY1') throw new Error(`bad glyph file ${name}`);
		const len = buf.readUInt32LE(4);
		const index = JSON.parse(buf.toString('utf8', 8, 8 + len)) as { sizes: Record<string, Size> };
		const sizes = Object.keys(index.sizes).map(Number);
		f = { sizes: index.sizes, bits: buf.subarray(8 + len), min: Math.min(...sizes), max: Math.max(...sizes) };
		faces.set(name, f);
	}
	return f;
}

export interface TextStyle { px: number; bold?: boolean }

function size(s: TextStyle): Size {
	const f = face(s.bold ? 'sans-bold' : 'sans');
	return f.sizes[String(Math.min(f.max, Math.max(f.min, Math.round(s.px))))];
}

function glyph(sz: Size, ch: string): Glyph {
	return sz.glyphs[String(ch.codePointAt(0))] ?? sz.glyphs['63']; // '?'
}

export function measure(text: string, s: TextStyle): number {
	const sz = size(s);
	let w = 0;
	for (const ch of text) w += glyph(sz, ch)[4];
	return w;
}

export function metrics(s: TextStyle): { ascent: number; descent: number } {
	const sz = size(s);
	return { ascent: sz.ascent, descent: sz.descent };
}

export type Align = 'left' | 'center' | 'right';
export type Baseline = 'alphabetic' | 'top' | 'middle';

export interface TextOp { text: string; x: number; y: number; style: TextStyle; color: number; align: Align; baseline: Baseline }

/** Blit text ops into a W×H image of palette indices. */
export function blit(px: Uint8Array, W: number, H: number, ops: TextOp[]): void {
	for (const op of ops) {
		const sz = size(op.style);
		const bits = face(op.style.bold ? 'sans-bold' : 'sans').bits;
		const width = measure(op.text, op.style);
		let x = Math.round(op.align === 'center' ? op.x - width / 2 : op.align === 'right' ? op.x - width : op.x);
		const base = Math.round(
			op.baseline === 'top' ? op.y + sz.ascent : op.baseline === 'middle' ? op.y + (sz.ascent - sz.descent) / 2 : op.y
		);
		for (const ch of op.text) {
			const [w, h, left, top, adv, off] = glyph(sz, ch);
			const stride = (w + 7) >> 3;
			for (let r = 0; r < h; r++) {
				const yy = base + top + r;
				if (yy < 0 || yy >= H) continue;
				for (let c = 0; c < w; c++) {
					if (!(bits[off + r * stride + (c >> 3)] & (0x80 >> (c & 7)))) continue;
					const xx = x + left + c;
					if (xx >= 0 && xx < W) px[yy * W + xx] = op.color;
				}
			}
			x += adv;
		}
	}
}
