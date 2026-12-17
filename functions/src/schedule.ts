import { addDays, localDate, zonedTime } from './dates.js';

/** The chart changes once a day, with the morning reading: the first check is at 07:00 local. */
export const FIRST_HOUR = 7;

/** Waiting for today's reading: every 15 min from 07:00, every 10 from 08:30, until 13:00. */
const MORNING: { from: number; to: number; step: number }[] = [
	{ from: 7 * 60, to: 8 * 60 + 30, step: 15 },
	{ from: 8 * 60 + 30, to: 13 * 60, step: 10 },
];

/**
 * A frame's sleep timer drifts, so it may wake a few minutes before the time it
 * was given. A wake this close to a scheduled time counts as that wake, and the
 * next one is the scheduled time after it (not a second wake minutes later).
 */
export const EARLY_S = 5 * 60;

/**
 * When the frame should next ask for an image. Once today's scale reading is
 * in, the chart can't change until tomorrow: 07:00 tomorrow. Before it, 07:00
 * today, then the MORNING steps (wall-clock marks: 07:15, 07:30, ... 08:40,
 * ...) until it arrives; past 13:00 without one, 07:00 tomorrow. Frames wake
 * on their own in between (every few hours) and ask again; the answer is the
 * same.
 */
export function nextWake(now: Date, latestReadingDate: string | undefined, tz: string): Date {
	const after = now.getTime() + EARLY_S * 1000;
	const today = localDate(now, tz);
	const times: Date[] = [zonedTime(addDays(today, 1), FIRST_HOUR, tz)];
	if (latestReadingDate !== today) {
		times.push(zonedTime(today, FIRST_HOUR, tz));
		for (const { from, to, step } of MORNING)
			for (let m = from; m < to; m += step) times.push(zonedTime(today, Math.floor(m / 60), tz, m % 60));
	}
	return times.filter((t) => t.getTime() > after).reduce((a, b) => (b < a ? b : a));
}
