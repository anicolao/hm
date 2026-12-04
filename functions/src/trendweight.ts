export interface Measurement {
	date: string; // YYYY-MM-DD (the user's local date)
	actualWeight: number | null; // kg
	trendWeight: number; // kg
	weightIsInterpolated: boolean;
}

const API = 'https://trendweight.com/api/data/';

export class UpstreamError extends Error {}

/** Fetch computed measurements from TrendWeight's public sharing API. */
export async function fetchTrendWeight(user: string, since: string): Promise<Measurement[]> {
	const url = `${API}${encodeURIComponent(user)}?since=${since}`;
	let res: Response;
	try {
		res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
	} catch (e) {
		throw new UpstreamError(`TrendWeight unreachable: ${(e as Error).message}`);
	}
	if (res.status === 404) throw new UpstreamError('TrendWeight user not found');
	if (!res.ok) throw new UpstreamError(`TrendWeight returned HTTP ${res.status}`);
	const body = (await res.json()) as { computedMeasurements?: unknown };
	if (!Array.isArray(body.computedMeasurements)) throw new UpstreamError('TrendWeight response had no measurements');
	return body.computedMeasurements.filter(
		(m): m is Measurement =>
			typeof m === 'object' && m !== null &&
			typeof (m as Measurement).date === 'string' && typeof (m as Measurement).trendWeight === 'number'
	);
}
