<script lang="ts">
	// Chart URL builder and preview for e-ink frames.
	const ENDPOINT = 'https://us-central1-hm-anicolao.cloudfunctions.net/chart';

	let p = $state({
		user: localStorage.getItem('hm.user') ?? '',
		target: 'spectra6',
		orientation: 'landscape',
		units: 'lb',
		days: 21,
		project: 7,
		rateDays: 7,
		tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
		title: ''
	});
	$effect(() => localStorage.setItem('hm.user', p.user));

	const url = $derived.by(() => {
		const q = new URLSearchParams({ user: p.user, target: p.target, orientation: p.orientation, units: p.units,
			days: String(p.days), project: String(p.project), rateDays: String(p.rateDays), tz: p.tz });
		if (p.title) q.set('title', p.title);
		return `${ENDPOINT}?${q}`;
	});

	let img = $state('');
	let info = $state<Record<string, string>>({});
	let error = $state('');
	let loading = $state(false);

	async function load() {
		if (!p.user) return;
		loading = true;
		error = '';
		try {
			const res = await fetch(url);
			if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
			const blob = await res.blob();
			if (img) URL.revokeObjectURL(img);
			img = URL.createObjectURL(blob);
			info = {
				'Next wake': new Date(res.headers.get('X-Next-Wake') ?? '').toLocaleString(),
				'Next wake in': `${Math.round(Number(res.headers.get('X-Next-Wake-In')) / 60)} min`,
				'Latest reading': res.headers.get('X-Latest-Reading') ?? '—',
				Size: `${res.headers.get('X-Image-Size')} ${res.headers.get('X-Image-Orientation')}, ${blob.size} bytes`,
				ETag: res.headers.get('ETag') ?? ''
			};
		} catch (e) {
			error = (e as Error).message;
		}
		loading = false;
	}
</script>

<h1>Weight chart for e-ink frames</h1>
<p class="mut">Builds the image URL to give a frame as its content URL, and previews what the function returns.</p>

<form class="card" onsubmit={(e) => { e.preventDefault(); load(); }}>
	<label>TrendWeight sharing ID <input bind:value={p.user} required placeholder="from your TrendWeight sharing link" /></label>
	<label>Display <select bind:value={p.target}><option value="spectra6">Spectra 6, 7.3" 800×480</option><option value="bwr42">Black/white/red, 4.2" 400×300</option><option value="acep565">7-colour ACeP, 5.65" 600×448</option><option value="spectra133">Spectra 6, 13.3" 1200×1600</option></select></label>
	<label>Orientation <select bind:value={p.orientation}><option>landscape</option><option>portrait</option></select></label>
	<label>Units <select bind:value={p.units}><option>lb</option><option>kg</option></select></label>
	<label>Days shown <input type="number" min="7" max="365" bind:value={p.days} /></label>
	<label>Days projected <input type="number" min="0" max="60" bind:value={p.project} /></label>
	<label>Rate window (days) <input type="number" min="2" max="60" bind:value={p.rateDays} /></label>
	<label>Time zone <input bind:value={p.tz} /></label>
	<label>Title <input bind:value={p.title} maxlength="80" placeholder="Weight trend" /></label>
	<div class="actions"><button disabled={!p.user || loading}>{loading ? 'Rendering…' : 'Preview'}</button></div>
</form>

<div class="card">
	<h2>Content URL</h2>
	<code class="url">{url}</code>
	<button class="sec" type="button" onclick={() => navigator.clipboard.writeText(url)}>Copy</button>
</div>

{#if error}<p class="bad">{error}</p>{/if}
{#if img}
	<div class="card">
		<h2>Preview</h2>
		<div class="frame" class:portrait={p.orientation === 'portrait'}>
			<img src={img} alt="Chart as the frame will show it" />
		</div>
		<p class="mut small">Portrait images are sent rotated 90° clockwise into the panel's native 800×480 buffer; shown upright here.</p>
		<dl>
			{#each Object.entries(info) as [k, v]}<dt>{k}</dt><dd>{v}</dd>{/each}
		</dl>
	</div>
{/if}

<style>
	:global(body) { margin: 0; font: 15px/1.45 -apple-system, system-ui, sans-serif; background: #f5f5f7; color: #1d1d1f; }
	:global(main), h1, p, form, .card { max-width: 900px; margin-left: auto; margin-right: auto; }
	h1 { font-size: 22px; padding: 18px 16px 0; margin-bottom: 4px; }
	p { padding: 0 16px; }
	.card { background: #fff; border-radius: 12px; padding: 14px 16px; margin-bottom: 14px; box-shadow: 0 1px 2px #0001; }
	form { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 10px 16px; }
	label { display: flex; flex-direction: column; font-size: 13px; color: #6e6e73; gap: 4px; }
	input, select { font: inherit; padding: 7px 10px; border: 1px solid #ccc; border-radius: 8px; color: #1d1d1f; }
	.actions { display: flex; align-items: end; }
	button { font: inherit; padding: 8px 16px; border: 0; border-radius: 8px; background: #0a66c2; color: #fff; cursor: pointer; }
	button.sec { background: #e8e8ed; color: #1d1d1f; margin-top: 8px; }
	button:disabled { opacity: .5; }
	h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .05em; color: #6e6e73; margin: 0 0 8px; }
	.url { display: block; word-break: break-all; font-size: 13px; }
	.mut { color: #6e6e73; } .small { font-size: 13px; } .bad { color: #b3261e; }
	.frame { border: 10px solid #e9e6df; display: inline-block; line-height: 0; }
	.frame img { image-rendering: pixelated; max-width: 100%; }
	.frame.portrait { transform: rotate(-90deg); margin: 170px -150px; }
	dl { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; font-size: 14px; }
	dt { color: #6e6e73; } dd { margin: 0; }
</style>
