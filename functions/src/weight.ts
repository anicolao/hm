import { addDays, dayNumber } from './dates.js';
import type { Measurement } from './trendweight.js';

const KG_TO_LB = 2.20462;

export interface WeightPoint { day: number; date: string; trend: number; actual: number | null; interpolated: boolean }

export interface WeightModel {
	units: 'lb' | 'kg';
	points: WeightPoint[];
	projection: { day: number; value: number }[]; // starts at the last trend point
	ratePerWeek: number; // trend change, units/week
	latest: WeightPoint;
	latestReading?: WeightPoint; // last real (non-interpolated) scale reading
	xMin: number; xMax: number; // day numbers
	yMin: number; yMax: number;
}

/** Chart model as in graph.py: past `days` of data ending at the last measurement, plus a linear projection. */
export function weightModel(ms: Measurement[], opts: { units: 'lb' | 'kg'; days: number; project: number; rateDays: number }): WeightModel | null {
	const k = opts.units === 'lb' ? KG_TO_LB : 1;
	const all = [...ms].sort((a, b) => a.date.localeCompare(b.date)).map((m) => ({
		day: dayNumber(m.date),
		date: m.date,
		trend: m.trendWeight * k,
		actual: m.actualWeight === null || m.actualWeight === undefined ? null : m.actualWeight * k,
		interpolated: !!m.weightIsInterpolated
	}));
	if (all.length === 0) return null;
	const last = all[all.length - 1];
	const start = last.day - opts.days;
	const points = all.filter((p) => p.day >= start);

	const window = points.slice(-opts.rateDays);
	const span = window.length > 1 ? window[window.length - 1].day - window[0].day : 0;
	const perDay = span > 0 ? (window[window.length - 1].trend - window[0].trend) / span : 0;
	const projection = [{ day: last.day, value: last.trend }];
	for (let i = 1; i <= opts.project; i++) projection.push({ day: last.day + i, value: last.trend + perDay * i });

	const values = [...points.map((p) => p.trend), ...points.flatMap((p) => (p.actual === null ? [] : [p.actual])), ...projection.map((p) => p.value)];
	const lo = Math.min(...values), hi = Math.max(...values);
	const pad = (hi - lo) * 0.15 || 1;
	const readings = points.filter((p) => p.actual !== null && !p.interpolated);
	return {
		units: opts.units,
		points,
		projection: opts.project > 0 ? projection : [],
		ratePerWeek: perDay * 7,
		latest: last,
		latestReading: readings[readings.length - 1],
		xMin: start - 1,
		xMax: last.day + Math.max(opts.project, 0) + 1,
		yMin: Math.floor((lo - pad) * 2) / 2,
		yMax: Math.ceil((hi + pad) * 2) / 2
	};
}

export { addDays };
