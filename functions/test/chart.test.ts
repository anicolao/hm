import { describe, expect, it } from 'vitest';
import { inflateSync } from 'node:zlib';
import { ParamError, parseRequest } from '../src/params.js';
import { nextWake } from '../src/schedule.js';
import { weightModel } from '../src/weight.js';
import { makeChart } from '../src/chart.js';
import { rotateCW } from '../src/targets.js';
import type { Measurement } from '../src/trendweight.js';

const q = (s: string) => new URLSearchParams(s);

function fake(days: number, end = '2026-12-04'): Measurement[] {
	const out: Measurement[] = [];
	const e = Date.parse(end);
	for (let i = days - 1; i >= 0; i--) {
		const date = new Date(e - i * 86400000).toISOString().slice(0, 10);
		const trend = 80 - (days - i) * 0.05;
		out.push({ date, trendWeight: trend, actualWeight: i % 5 === 3 ? null : trend + Math.sin(i) * 0.6, weightIsInterpolated: i % 7 === 2 });
	}
	return out;
}

describe('params', () => {
	it('applies target defaults', () => {
		const r = parseRequest(q('user=abc123'));
		expect([r.width, r.height, r.target.id, r.orientation, r.format, r.units]).toEqual([800, 480, 'spectra6', 'landscape', 'png', 'lb']);
	});
	it('rejects bad input', () => {
		expect(() => parseRequest(q(''))).toThrow(ParamError);
		expect(() => parseRequest(q('user=abc123&target=nope'))).toThrow(/unknown target/);
		expect(() => parseRequest(q('user=abc123&width=99999'))).toThrow(/between/);
		expect(() => parseRequest(q('user=abc123&tz=Mars/Base'))).toThrow(/time zone/);
	});
});

describe('model', () => {
	it('projects the recent trend rate', () => {
		const m = weightModel(fake(60), { units: 'kg', days: 21, project: 7, rateDays: 7 })!;
		expect(m.points.length).toBe(22);
		expect(m.ratePerWeek).toBeCloseTo(-0.35, 5);
		expect(m.projection).toHaveLength(8);
		expect(m.projection[7].value).toBeCloseTo(m.latest.trend - 0.35, 5);
	});
});

describe('schedule', () => {
	const tz = 'America/Toronto';
	const wake = (iso: string, reading?: string) => nextWake(new Date(iso), reading, tz).toISOString();
	it('wakes at the next three-hourly slot once today has a reading', () => {
		expect(wake('2026-12-04T14:12:00Z', '2026-12-04')).toBe('2026-12-04T15:00:00.000Z'); // 09:12 -> 10:00 EST
		expect(wake('2026-12-05T03:00:00Z', '2026-12-04')).toBe('2026-12-05T06:00:00.000Z'); // 22:00 -> 01:00
	});
	it('keeps to the slots overnight and before 07:00, reading or not', () => {
		expect(wake('2026-12-05T06:00:00Z', '2026-12-04')).toBe('2026-12-05T09:00:00.000Z'); // 01:00 -> 04:00
		expect(wake('2026-12-05T09:00:00Z', '2026-12-04')).toBe('2026-12-05T12:00:00.000Z'); // 04:00 -> 07:00
	});
	it('checks every 15 min from 07:00, then every 10 from 08:30, until the reading arrives', () => {
		expect(wake('2026-12-04T12:00:00Z', '2026-12-03')).toBe('2026-12-04T12:15:00.000Z'); // 07:00 -> 07:15
		expect(wake('2026-12-04T13:15:00Z', '2026-12-03')).toBe('2026-12-04T13:30:00.000Z'); // 08:15 -> 08:30
		expect(wake('2026-12-04T13:30:00Z', '2026-12-03')).toBe('2026-12-04T13:40:00.000Z'); // 08:30 -> 08:40
		expect(wake('2026-12-04T17:50:00Z', '2026-12-03')).toBe('2026-12-04T18:00:00.000Z'); // 12:50 -> 13:00
		expect(wake('2026-12-04T18:00:00Z', '2026-12-03')).toBe('2026-12-04T21:00:00.000Z'); // 13:00 -> 16:00: gave up
	});
	it('treats a wake a few minutes early as the scheduled one', () => {
		expect(wake('2026-12-04T14:56:30Z', '2026-12-04')).toBe('2026-12-04T18:00:00.000Z'); // 09:56 -> 13:00, not 10:00
		expect(wake('2026-12-04T11:57:00Z', '2026-12-03')).toBe('2026-12-04T12:15:00.000Z'); // 06:57 -> 07:15
	});
	it('a reading mid-morning ends the fast checks', () => {
		expect(wake('2026-12-04T14:10:00Z', '2026-12-04')).toBe('2026-12-04T15:00:00.000Z'); // 09:10 -> 10:00
	});
	it('handles DST', () => {
		expect(wake('2026-07-01T20:00:00Z', '2026-07-01')).toBe('2026-07-01T23:00:00.000Z'); // 16:00 EDT -> 19:00
		expect(wake('2026-07-02T11:00:00Z', '2026-07-01')).toBe('2026-07-02T11:15:00.000Z'); // 07:00 EDT -> 07:15
	});
});

describe('image', () => {
	it('renders a palette-only PNG of the requested size', async () => {
		const r = await makeChart(parseRequest(q('user=abc123')), new Date('2026-12-04T15:00:00Z'), async () => fake(60));
		expect(r.contentType).toBe('image/png');
		expect(r.body.readUInt32BE(16)).toBe(800);
		expect(r.body.readUInt32BE(20)).toBe(480);
		expect(r.body[25]).toBe(3); // indexed
		const idat = r.body.indexOf('IDAT');
		const raw = inflateSync(r.body.subarray(idat + 4, idat + 4 + r.body.readUInt32BE(idat - 4)));
		const used = new Set<number>();
		for (let y = 0; y < 480; y++) for (let x = 1; x <= 400; x++) { used.add(raw[y * 401 + x] >> 4); used.add(raw[y * 401 + x] & 15); }
		expect([...used].every((c) => [0, 1, 3, 5, 6].includes(c))).toBe(true); // black, white, red, blue, green
	});
	it('uses a 2-bit PNG for the 4.2" black/white/red panel', async () => {
		const r = await makeChart(parseRequest(q('user=abc123&target=bwr42')), new Date('2026-12-04T15:00:00Z'), async () => fake(60));
		expect(r.body.readUInt32BE(16)).toBe(400);
		expect(r.body.readUInt32BE(20)).toBe(300);
		expect(r.body[24]).toBe(2); // bit depth
		const idat = r.body.indexOf('IDAT');
		expect(r.body[idat + 4] >> 4).toBe(1); // zlib window 512 bytes (CINFO 1)
		const raw = inflateSync(r.body.subarray(idat + 4, idat + 4 + r.body.readUInt32BE(idat - 4)));
		expect(raw.length).toBe(300 * 101);
		const used = new Set<number>();
		for (let y = 0; y < 300; y++) for (let x = 1; x <= 100; x++) for (let k = 0; k < 4; k++) used.add((raw[y * 101 + x] >> (6 - 2 * k)) & 3);
		expect([...used].sort()).toEqual([0, 1, 2]); // white, black, red all used
	});
	it('renders the 5.65" 7-colour panel at 600×448 in its own colour codes', async () => {
		const r = await makeChart(parseRequest(q('user=abc123&target=acep565')), new Date('2026-12-04T15:00:00Z'), async () => fake(60));
		expect(r.body.readUInt32BE(16)).toBe(600);
		expect(r.body.readUInt32BE(20)).toBe(448);
		expect(r.body[24]).toBe(4); // bit depth
		const idat = r.body.indexOf('IDAT');
		const raw = inflateSync(r.body.subarray(idat + 4, idat + 4 + r.body.readUInt32BE(idat - 4)));
		const used = new Set<number>();
		for (let y = 0; y < 448; y++) for (let x = 1; x <= 300; x++) { used.add(raw[y * 301 + x] >> 4); used.add(raw[y * 301 + x] & 15); }
		expect([...used].sort()).toEqual([0, 1, 2, 3, 4]); // black, white, green, blue, red
	});
	it('lays out a landscape chart on the natively portrait 13.3" panel, rotated into 1200×1600', async () => {
		const r = await makeChart(parseRequest(q('user=abc123&target=spectra133')), new Date('2026-12-04T15:00:00Z'), async () => fake(60));
		expect([r.body.readUInt32BE(16), r.body.readUInt32BE(20)]).toEqual([1200, 1600]);
		const packed = await makeChart(parseRequest(q('user=abc123&target=spectra133&format=packed4')), new Date('2026-12-04T15:00:00Z'), async () => fake(60));
		expect(packed.body.length).toBe(1200 * 1600 / 2);
	});
	it('packed4 output is the native framebuffer size', async () => {
		const r = await makeChart(parseRequest(q('user=abc123&format=packed4&orientation=portrait')), new Date(), async () => fake(60));
		expect(r.body.length).toBe(800 * 480 / 2);
	});
	it('flip=1 turns the native image 180°', async () => {
		const { renderWeight } = await import('../src/render.js');
		const model = weightModel(fake(60), { units: 'lb', days: 21, project: 7, rateDays: 7 })!;
		const base = { target: parseRequest(q('user=abc123&target=bwr42')).target, width: 400, height: 300, orientation: 'landscape' as const, title: '', now: new Date('2026-12-04T15:00:00Z') };
		const up = renderWeight(model, base), down = renderWeight(model, { ...base, flip: true });
		expect([...down]).toEqual([...up].reverse());
		expect(parseRequest(q('user=abc123&flip=1')).flip).toBe(true);
		expect(parseRequest(q('user=abc123')).flip).toBe(false);
		expect(() => parseRequest(q('user=abc123&flip=yes'))).toThrow(ParamError);
	});
	it('rotates clockwise', () => {
		// 3x2 -> 2x3
		expect([...rotateCW(Uint8Array.from([1, 2, 3, 4, 5, 6]), 3, 2)]).toEqual([4, 1, 5, 2, 6, 3]);
	});
});

describe('bitmap text', async () => {
	const { blit, measure } = await import('../src/bitmapfont.js');
	it('measures with hinted integer advances', () => {
		const w = measure('Weight trend', { px: 17 });
		expect(Number.isInteger(w)).toBe(true);
		expect(w).toBeGreaterThan(80);
		expect(measure('Weight trend', { px: 17, bold: true })).toBeGreaterThan(w);
	});
	it('blits only the requested colour, aligned as asked', () => {
		const W = 200, H = 40, px = new Uint8Array(W * H).fill(1);
		blit(px, W, H, [{ text: '182', x: 100, y: 30, style: { px: 24, bold: true }, color: 3, align: 'center', baseline: 'alphabetic' }]);
		const xs: number[] = [];
		px.forEach((v, i) => { if (v !== 1) { expect(v).toBe(3); xs.push(i % W); } });
		expect(xs.length).toBeGreaterThan(50);
		const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
		expect(Math.abs(mid - 100)).toBeLessThan(3);
	});
});
