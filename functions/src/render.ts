import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas';
import { blit, measure, type Align, type Baseline, type TextOp, type TextStyle } from './bitmapfont.js';
import { color, css, quantize, rotateCW, type Target } from './targets.js';
import type { WeightModel } from './weight.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dateLabel = (day: number) => {
	const d = new Date(day * 86400000);
	return `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, '0')}`;
};

function niceStep(range: number, maxLines: number): number {
	for (const s of [0.5, 1, 2, 5, 10, 20, 50]) if (range / s <= maxLines) return s;
	return 100;
}

export interface RenderOptions {
	target: Target;
	width: number; // native output size
	height: number;
	orientation: 'landscape' | 'portrait';
	/** turn the result 180° (frame mounted upside down) */
	flip?: boolean;
	title: string;
	now: Date;
}

/** Draw the weight chart; returns native colour codes, width×height, row-major. */
export function renderWeight(m: WeightModel, o: RenderOptions): Uint8Array {
	// draw in the orientation the frame is viewed in; turn it into the native
	// framebuffer when that differs (portrait on a landscape panel, or landscape
	// on a natively portrait one)
	const rotate = (o.orientation === 'portrait') !== o.height > o.width;
	const W = rotate ? o.height : o.width;
	const H = rotate ? o.width : o.height;
	const canvas = createCanvas(W, H);
	const ctx = canvas.getContext('2d');
	const text: TextOp[] = [];
	draw(ctx, text, m, W, H, o);
	const r = o.target.roles;
	// graphics: antialiased, then snapped to the palette; text: hinted 1-bit glyphs on top
	const px = quantize(ctx.getImageData(0, 0, W, H).data, o.target, [r.background, r.ink, r.trend, r.sinker, r.floater]);
	blit(px, W, H, text);
	const out = rotate ? rotateCW(px, W, H) : px;
	return o.flip ? out.reverse() : out;   // row-major: reversing is a 180° turn
}

function draw(ctx: SKRSContext2D, textOps: TextOp[], m: WeightModel, W: number, H: number, o: RenderOptions) {
	const t = o.target;
	const bg = css(color(t, t.roles.background));
	const ink = css(color(t, t.roles.ink));
	const accent = css(color(t, t.roles.trend));
	const sinker = css(color(t, t.roles.sinker));
	const floater = css(color(t, t.roles.floater));
	const s = Math.min(W, H) / 480; // scale relative to the 800×480 design
	// Text state mirrors the canvas API so the layout code reads the same.
	let style: TextStyle = { px: 16 };
	let align: Align = 'left';
	let baseline: Baseline = 'alphabetic';
	let textColor = color(t, t.roles.ink).index;
	const font = (px: number, bold = false): TextStyle => ({ px: px * s, bold });
	const setFont = (f: TextStyle) => (style = f);
	const fillText = (str: string, x: number, y: number) => textOps.push({ text: str, x, y, style, color: textColor, align, baseline });
	const width = (str: string) => measure(str, style);
	const inkIdx = color(t, t.roles.ink).index, accentIdx = color(t, t.roles.trend).index;

	ctx.fillStyle = bg;
	ctx.fillRect(0, 0, W, H);
	baseline = 'alphabetic';

	// ---- header: latest trend (big), weekly rate and last weigh-in, title
	const u = m.units;
	const pad = Math.round(18 * s);
	const tall = H > W;
	const titleText = o.title || 'Weight trend';
	let y = pad;
	align = 'left';
	if (tall) {
		setFont(font(24, true));
		ctx.fillStyle = ink;
	textColor = inkIdx;
		fillText(titleText, pad, y + 24 * s);
		y += 34 * s;
	}
	setFont(font(44, true));
	ctx.fillStyle = accent;
	textColor = accentIdx;
	const big = `${m.latest.trend.toFixed(1)} ${u}`;
	fillText(big, pad, y + 44 * s);
	const sx = pad + width(big) + 18 * s;
	const perWeek = Math.abs(m.ratePerWeek) < 0.05 ? `0.0 ${u}/week` :
		`${m.ratePerWeek > 0 ? '+' : '−'}${Math.abs(m.ratePerWeek).toFixed(1)} ${u}/week`;
	ctx.fillStyle = ink;
	textColor = inkIdx;
	setFont(font(21));
	fillText(perWeek, sx, y + 20 * s);
	setFont(font(16));
	if (m.latestReading) fillText(`last weigh-in ${dateLabel(m.latestReading.day)}`, sx, y + 44 * s);
	if (!tall) {
		align = 'right';
		setFont(font(24, true));
		fillText(titleText, W - pad, y + 30 * s);
	}
	const headerBottom = y + 44 * s;

	// ---- plot area
	setFont(font(18));
	const yLabelW = width('000.0') + 14 * s;
	const top = Math.round(headerBottom + 28 * s);
	// legend: one row if it fits, otherwise two rows of two
	const legendLabels = ['Weight trend', 'Projected', 'Below trend', 'Above trend'];
	const legendGap = 26 * s;
	setFont(font(17));
	const legendWidths = legendLabels.map((l) => 36 * s + width(l));
	const legendRows = legendWidths.reduce((a, b) => a + b, 0) + legendGap * 3 > W - 2 * pad
		? [[0, 1], [2, 3]] : [[0, 1, 2, 3]];
	const rowH = 30 * s;
	const legendH = rowH * legendRows.length + 4 * s;
	const xLabelH = 30 * s;
	const left = pad;
	const right = W - pad - yLabelW;
	const bottom = H - pad - legendH - xLabelH;
	const X = (day: number) => left + ((day - m.xMin) / (m.xMax - m.xMin)) * (right - left);
	const Y = (v: number) => bottom - ((v - m.yMin) / (m.yMax - m.yMin)) * (bottom - top);
	const crisp = (v: number) => Math.round(v) + 0.5;

	// grid + labels
	ctx.strokeStyle = ink;
	ctx.lineWidth = 1;
	ctx.setLineDash([1, Math.max(3, Math.round(4 * s))]);
	const step = niceStep(m.yMax - m.yMin, Math.max(4, Math.floor((bottom - top) / (34 * s))));
	ctx.fillStyle = ink;
	textColor = inkIdx;
	align = 'left';
	baseline = 'middle';
	for (let v = Math.ceil(m.yMin / step) * step; v <= m.yMax + 1e-9; v += step) {
		const y = crisp(Y(v));
		ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
		fillText(step < 1 ? v.toFixed(1) : String(Math.round(v)), right + 10 * s, y);
	}
	align = 'center';
	baseline = 'top';
	const weekStep = (m.xMax - m.xMin) > 70 ? Math.ceil((m.xMax - m.xMin) / 70) * 7 : 7;
	for (let d = Math.ceil(m.xMin); d <= m.xMax; d++) {
		const dow = (new Date(d * 86400000).getUTCDay() + 6) % 7; // Monday = 0
		if (dow !== 0 || (d / 7) % (weekStep / 7) >= 1) continue;
		const x = crisp(X(d));
		ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke();
		const label = dateLabel(d);
		const lw = width(label) / 2;
		if (x - lw >= left - 4 && x + lw <= right + yLabelW) fillText(label, x, bottom + 8 * s);
	}
	ctx.setLineDash([]);

	// whiskers between scale readings and the trend
	ctx.lineWidth = Math.max(1, Math.round(s));
	for (const p of m.points) if (p.actual !== null) {
		const x = crisp(X(p.day));
		ctx.beginPath(); ctx.moveTo(x, Y(p.actual)); ctx.lineTo(x, Y(p.trend)); ctx.stroke();
	}

	// trend and projection
	ctx.strokeStyle = accent;
	ctx.lineWidth = Math.max(2, Math.round(3 * s));
	ctx.lineJoin = 'round';
	ctx.beginPath();
	m.points.forEach((p, i) => (i ? ctx.lineTo(X(p.day), Y(p.trend)) : ctx.moveTo(X(p.day), Y(p.trend))));
	ctx.stroke();
	if (m.projection.length > 1) {
		ctx.setLineDash([Math.round(4 * s), Math.round(5 * s)]);
		ctx.beginPath();
		m.projection.forEach((p, i) => (i ? ctx.lineTo(X(p.day), Y(p.value)) : ctx.moveTo(X(p.day), Y(p.value))));
		ctx.stroke();
		ctx.setLineDash([]);
	}

	// scale readings: green below the trend (sinkers), red above (floaters); interpolated ones outlined
	const r = Math.max(4, Math.round(6 * s));
	const diamond = (x: number, y: number, filled: boolean, fill: string) => {
		ctx.beginPath();
		ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath();
		ctx.fillStyle = filled ? fill : bg;
		ctx.fill();
		ctx.strokeStyle = fill;
		ctx.lineWidth = Math.max(1, Math.round(1.5 * s));
		ctx.stroke();
	};
	for (const p of m.points)
		if (p.actual !== null)
			diamond(crisp(X(p.day)), crisp(Y(p.actual)), !p.interpolated, p.actual > p.trend ? floater : sinker);

	// legend
	baseline = 'middle';
	align = 'left';
	setFont(font(17));
	const line = (x: number, y: number, dashed: boolean) => {
		ctx.strokeStyle = accent; ctx.lineWidth = Math.max(2, Math.round(3 * s));
		if (dashed) ctx.setLineDash([Math.round(4 * s), Math.round(5 * s)]);
		ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 28 * s, y); ctx.stroke(); ctx.setLineDash([]);
	};
	const symbols: ((x: number, y: number) => void)[] = [
		(x, y) => line(x, y, false),
		(x, y) => line(x, y, true),
		(x, y) => diamond(crisp(x + 14 * s), crisp(y), true, sinker),
		(x, y) => diamond(crisp(x + 14 * s), crisp(y), true, floater)
	];
	legendRows.forEach((row, r) => {
		const ly = H - pad - legendH + 2 * s + rowH * (r + 0.5);
		let x = (W - row.reduce((a, i) => a + legendWidths[i], 0) - legendGap * (row.length - 1)) / 2;
		for (const i of row) {
			symbols[i](x, ly);
			textColor = inkIdx;
			fillText(legendLabels[i], x + 36 * s, ly);
			x += legendWidths[i] + legendGap;
		}
	});
}
