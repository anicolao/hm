/**
 * E-ink display targets: native geometry and the colours the panel can show.
 * An image for a target is made only of its palette colours; `index` is the
 * panel's own colour code, so the frame can write pixels without conversion.
 */

export interface PaletteColor {
	name: string;
	index: number; // native colour code
	rgb: [number, number, number]; // what to show in previews
}

export interface Target {
	id: string;
	description: string;
	width: number; // native framebuffer pixels (most panels are landscape; some, like the 13.3", portrait)
	height: number;
	palette: PaletteColor[];
	/** zlib window for PNGs (default 15 = 32 KB); small-RAM frames inflate through a window this size. */
	zlibWindowBits?: number;
	/** Chart roles mapped to palette colour names. */
	roles: { background: string; ink: string; trend: string; sinker: string; floater: string };
}

const spectra6: Target = {
	id: 'spectra6',
	description: 'E Ink Spectra 6, 7.3" 800×480 (Waveshare ESP32-S3 PhotoPainter, Seeed reTerminal E1002)',
	width: 800,
	height: 480,
	palette: [
		{ name: 'black', index: 0, rgb: [0, 0, 0] },
		{ name: 'white', index: 1, rgb: [255, 255, 255] },
		{ name: 'yellow', index: 2, rgb: [255, 230, 0] },
		{ name: 'red', index: 3, rgb: [200, 0, 0] },
		{ name: 'blue', index: 5, rgb: [0, 40, 200] },
		{ name: 'green', index: 6, rgb: [0, 140, 40] }
	],
	// trend line/value; scale readings below (sinkers) and above (floaters) the trend
	roles: { background: 'white', ink: 'black', trend: 'blue', sinker: 'green', floater: 'red' }
};

const bwr42: Target = {
	id: 'bwr42',
	description: 'Black/white/red e-paper, 4.2" 400×300 (Waveshare 4.2" e-Paper (B), Good Display GDEY042Z98)',
	width: 400,
	height: 300,
	// codes match the ESP8266 frame firmware's framebuffer (2 bits per pixel)
	palette: [
		{ name: 'white', index: 0, rgb: [255, 255, 255] },
		{ name: 'black', index: 1, rgb: [0, 0, 0] },
		{ name: 'red', index: 2, rgb: [200, 0, 0] }
	],
	// the ESP8266 decodes through a small dictionary: 512-byte zlib window
	zlibWindowBits: 9,
	// red trend and black readings as on the original 4.2" frame; floaters red
	roles: { background: 'white', ink: 'black', trend: 'red', sinker: 'black', floater: 'red' }
};

const acep565: Target = {
	id: 'acep565',
	description: 'ACeP 7-colour e-paper, 5.65" 600×448 (Waveshare 5.65" e-Paper (F))',
	width: 600,
	height: 448,
	// the panel controller's own colour codes (Waveshare EPD_5IN65F_*)
	palette: [
		{ name: 'black', index: 0, rgb: [0, 0, 0] },
		{ name: 'white', index: 1, rgb: [255, 255, 255] },
		{ name: 'green', index: 2, rgb: [0, 140, 40] },
		{ name: 'blue', index: 3, rgb: [0, 40, 200] },
		{ name: 'red', index: 4, rgb: [200, 0, 0] },
		{ name: 'yellow', index: 5, rgb: [255, 230, 0] },
		{ name: 'orange', index: 6, rgb: [230, 120, 0] }
	],
	// same chart colours as the Spectra 6 frame
	roles: { background: 'white', ink: 'black', trend: 'blue', sinker: 'green', floater: 'red' }
};

const spectra133: Target = {
	...spectra6,
	id: 'spectra133',
	description: 'E Ink Spectra 6, 13.3" 1200×1600, natively portrait (Waveshare 13.3" e-Paper HAT+ (E))',
	width: 1200,
	height: 1600
};

export const TARGETS: Record<string, Target> = { spectra6, bwr42, acep565, spectra133 };

export function color(t: Target, name: string): PaletteColor {
	const c = t.palette.find((p) => p.name === name);
	if (!c) throw new Error(`${t.id} has no colour ${name}`);
	return c;
}

export const css = (c: PaletteColor) => `rgb(${c.rgb.join(',')})`;

/**
 * Map RGBA pixels to the nearest palette colour (no dithering: charts are
 * drawn in palette colours already, so only antialiased edges are affected).
 * `use` limits the choice to the named palette colours.
 * Returns one native colour code per pixel.
 */
export function quantize(rgba: Uint8ClampedArray | Uint8Array, t: Target, use?: string[]): Uint8Array {
	const out = new Uint8Array(rgba.length / 4);
	// Restricting to the colours actually drawn keeps antialiased edges from
	// snapping to unrelated colours (grey text edges to green, etc.).
	const palette = use ? t.palette.filter((c) => use.includes(c.name)) : t.palette;
	const bg = color(t, t.roles.background);
	const cache = new Map<number, number>();
	for (let i = 0, p = 0; i < out.length; i++, p += 4) {
		const a = rgba[p + 3] / 255;
		// composite over the background
		const r = Math.round(rgba[p] * a + bg.rgb[0] * (1 - a));
		const g = Math.round(rgba[p + 1] * a + bg.rgb[1] * (1 - a));
		const b = Math.round(rgba[p + 2] * a + bg.rgb[2] * (1 - a));
		const key = (r << 16) | (g << 8) | b;
		let idx = cache.get(key);
		if (idx === undefined) {
			let best = Infinity;
			idx = bg.index;
			// unsaturated (grey) pixels are edges of black-on-white: never give them a hue
			const grey = Math.max(r, g, b) - Math.min(r, g, b) < 48;
			for (const c of palette) {
				if (grey && Math.max(...c.rgb) - Math.min(...c.rgb) >= 48) continue;
				// weighted RGB distance; good enough for flat chart colours
				const d = 2 * (r - c.rgb[0]) ** 2 + 4 * (g - c.rgb[1]) ** 2 + 3 * (b - c.rgb[2]) ** 2;
				if (d < best) { best = d; idx = c.index; }
			}
			cache.set(key, idx);
		}
		out[i] = idx;
	}
	return out;
}

/** Rotate a w×h index image 90° clockwise into an h×w image. */
export function rotateCW(src: Uint8Array, w: number, h: number): Uint8Array {
	const out = new Uint8Array(src.length);
	const ow = h; // output width
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) out[x * ow + (ow - 1 - y)] = src[y * w + x];
	return out;
}
