import { createHash } from 'node:crypto';
import { addDays, localDate } from './dates.js';
import { encodePacked4, encodePng } from './encode.js';
import type { ChartRequest } from './params.js';
import { renderWeight } from './render.js';
import { nextWake } from './schedule.js';
import { fetchTrendWeight, UpstreamError } from './trendweight.js';
import { weightModel } from './weight.js';

export interface ChartResult {
	body: Buffer;
	contentType: string;
	etag: string;
	nextWake: Date;
	latestReading?: string;
}

export const PACKED4_TYPE = 'application/vnd.eink.packed4';

/** Produce the image for a request. `fetchData` is injectable for tests. */
export async function makeChart(req: ChartRequest, now = new Date(), fetchData = fetchTrendWeight): Promise<ChartResult> {
	const since = addDays(localDate(now, req.tz), -(req.days + req.rateDays + 7));
	const ms = await fetchData(req.user, since);
	const model = weightModel(ms, { units: req.units, days: req.days, project: req.project, rateDays: req.rateDays });
	if (!model) throw new UpstreamError('no measurements in range');
	const px = renderWeight(model, { target: req.target, width: req.width, height: req.height, orientation: req.orientation, flip: req.flip, title: req.title, now });
	const body = req.format === 'png' ? encodePng(px, req.width, req.height, req.target) : encodePacked4(px);
	return {
		body,
		contentType: req.format === 'png' ? 'image/png' : PACKED4_TYPE,
		etag: `"${createHash('sha256').update(body).digest('hex').slice(0, 32)}"`,
		nextWake: nextWake(now, model.latestReading?.date, req.tz),
		latestReading: model.latestReading?.date
	};
}
