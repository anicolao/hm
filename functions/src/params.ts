import { TARGETS, type Target } from './targets.js';

export type Orientation = 'landscape' | 'portrait';
export type Format = 'png' | 'packed4';

export interface ChartRequest {
	source: 'trendweight';
	user: string;
	metric: 'weight';
	target: Target;
	/** Native panel size; the returned image always has these dimensions. */
	width: number;
	height: number;
	/** How the content is laid out on the panel. Portrait content is rotated 90° clockwise into the native image. */
	orientation: Orientation;
	/** Turn the native image 180°, for a frame mounted upside down. */
	flip: boolean;
	format: Format;
	units: 'lb' | 'kg';
	days: number; // past days shown
	project: number; // days of projected trend
	rateDays: number; // window for the projected rate
	tz: string;
	title: string;
}

export class ParamError extends Error {}

function int(q: URLSearchParams, k: string, def: number, min: number, max: number): number {
	const v = q.get(k);
	if (v === null || v === '') return def;
	if (!/^\d+$/.test(v)) throw new ParamError(`${k} must be an integer`);
	const n = Number(v);
	if (n < min || n > max) throw new ParamError(`${k} must be between ${min} and ${max}`);
	return n;
}

function oneOf<T extends string>(q: URLSearchParams, k: string, allowed: readonly T[], def: T): T {
	const v = q.get(k);
	if (v === null || v === '') return def;
	if (!(allowed as readonly string[]).includes(v)) throw new ParamError(`${k} must be one of ${allowed.join(', ')}`);
	return v as T;
}

export function parseRequest(q: URLSearchParams): ChartRequest {
	const user = q.get('user') ?? '';
	if (!/^[A-Za-z0-9_-]{4,64}$/.test(user)) throw new ParamError('user is required (a TrendWeight sharing ID)');
	const targetId = q.get('target') ?? 'spectra6';
	const target = TARGETS[targetId];
	if (!target) throw new ParamError(`unknown target ${targetId}; supported: ${Object.keys(TARGETS).join(', ')}`);
	const tz = q.get('tz') || 'America/Toronto';
	try {
		new Intl.DateTimeFormat('en', { timeZone: tz });
	} catch {
		throw new ParamError(`unknown time zone ${tz}`);
	}
	const title = q.get('title') ?? '';
	if (title.length > 80) throw new ParamError('title is at most 80 characters');
	return {
		source: oneOf(q, 'source', ['trendweight'] as const, 'trendweight'),
		user,
		metric: oneOf(q, 'metric', ['weight'] as const, 'weight'),
		target,
		width: int(q, 'width', target.width, 64, 2048),
		height: int(q, 'height', target.height, 64, 2048),
		orientation: oneOf(q, 'orientation', ['landscape', 'portrait'] as const, 'landscape'),
		flip: oneOf(q, 'flip', ['0', '1'] as const, '0') === '1',
		format: oneOf(q, 'format', ['png', 'packed4'] as const, 'png'),
		units: oneOf(q, 'units', ['lb', 'kg'] as const, 'lb'),
		days: int(q, 'days', 21, 7, 365),
		project: int(q, 'project', 7, 0, 60),
		rateDays: int(q, 'rateDays', 7, 2, 60),
		tz,
		title
	};
}
