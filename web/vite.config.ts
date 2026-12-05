import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

// Served from https://anicolao.github.io/hm/
const base = process.env.NODE_ENV === 'production' ? '/hm' : '';

export default defineConfig({
	plugins: [
		sveltekit({
			adapter: adapter({ pages: 'build', assets: 'build', fallback: '404.html' }),
			paths: { base }
		})
	]
});
