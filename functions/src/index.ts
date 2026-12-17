import { onRequest } from 'firebase-functions/https';
import { logger } from 'firebase-functions';
import { makeChart } from './chart.js';
import { ParamError, parseRequest } from './params.js';
import { UpstreamError } from './trendweight.js';

/**
 * GET /chart?user=<TrendWeight sharing ID>&target=spectra6&width=800&height=480
 *          &orientation=landscape|portrait&flip=0|1&format=png|packed4&units=lb|kg
 *          &days=21&project=7&rateDays=7&tz=America/Toronto&title=...
 *
 * Responds with an image made only of the target panel's colours, plus:
 *   X-Next-Wake      RFC 3339 UTC time the frame should next request an image
 *   X-Next-Wake-In   the same as seconds from now
 *   ETag             send back as If-None-Match to get 304 when unchanged
 * See docs/CHART_API.md.
 */
export const chart = onRequest({ region: 'us-central1', memory: '512MiB', maxInstances: 5, cors: true }, async (req, res) => {
	if (req.method !== 'GET' && req.method !== 'HEAD') {
		res.status(405).send('GET only');
		return;
	}
	const now = new Date();
	try {
		const q = new URLSearchParams(req.url.split('?')[1] ?? '');
		const chartReq = parseRequest(q);
		const r = await makeChart(chartReq, now);
		const inSeconds = Math.max(0, Math.round((r.nextWake.getTime() - now.getTime()) / 1000));
		res.set({
			'X-Next-Wake': r.nextWake.toISOString(),
			'X-Next-Wake-In': String(inSeconds),
			'X-Image-Target': chartReq.target.id,
			'X-Image-Size': `${chartReq.width}x${chartReq.height}`,
			'X-Image-Orientation': chartReq.orientation,
			'Access-Control-Expose-Headers': 'X-Next-Wake, X-Next-Wake-In, X-Latest-Reading, X-Image-Target, X-Image-Size, X-Image-Orientation, ETag',
			'Cache-Control': 'no-cache',
			ETag: r.etag
		});
		if (r.latestReading) res.set('X-Latest-Reading', r.latestReading);
		if (req.get('If-None-Match') === r.etag) {
			res.status(304).end();
			return;
		}
		res.type(r.contentType).send(r.body);
	} catch (e) {
		if (e instanceof ParamError) res.status(400).type('text/plain').send(e.message);
		else if (e instanceof UpstreamError) {
			logger.warn('upstream', { message: e.message });
			// the frame should keep its current image and retry later
			res.status(502).set('X-Next-Wake-In', '1800').type('text/plain').send(e.message);
		} else {
			logger.error('chart failed', e as Error);
			res.status(500).set('X-Next-Wake-In', '1800').type('text/plain').send('internal error');
		}
	}
});
