import { addDays, localDate, localHour, zonedTime } from './dates.js';

export const MIN_WAKE_S = 15 * 60;

/**
 * When the frame should next ask for an image (v0 heuristic for a daily
 * weight chart): once today's scale reading is in, nothing changes until
 * tomorrow, so wake at 06:00 local. While waiting for today's reading in the
 * morning (05:00–13:00), check every 30 minutes. Otherwise wake at 06:00.
 */
export function nextWake(now: Date, latestReadingDate: string | undefined, tz: string): Date {
	const today = localDate(now, tz);
	const hour = localHour(now, tz);
	let next: Date;
	if (latestReadingDate !== today && hour >= 5 && hour < 13) next = new Date(now.getTime() + 30 * 60_000);
	else {
		const sixToday = zonedTime(today, 6, tz);
		next = sixToday.getTime() > now.getTime() + MIN_WAKE_S * 1000 ? sixToday : zonedTime(addDays(today, 1), 6, tz);
	}
	if (next.getTime() < now.getTime() + MIN_WAKE_S * 1000) next = new Date(now.getTime() + MIN_WAKE_S * 1000);
	return next;
}
