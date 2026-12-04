// Render a chart locally: npx tsx tools/render.ts "<query string>" out.png
import { writeFileSync } from 'node:fs';
import { makeChart } from '../src/chart.js';
import { parseRequest } from '../src/params.js';

const [query, out] = process.argv.slice(2);
const r = await makeChart(parseRequest(new URLSearchParams(query)));
writeFileSync(out, r.body);
console.log(`${out}: ${r.body.length} bytes, ${r.contentType}, ETag ${r.etag}, next wake ${r.nextWake.toISOString()}, latest reading ${r.latestReading}`);
