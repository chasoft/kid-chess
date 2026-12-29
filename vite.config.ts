import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { buildInfo, versionFile } from './scripts/app-version.ts';

const build = buildInfo();

const coiHeaders = {
	'Cross-Origin-Opener-Policy': 'same-origin',
	'Cross-Origin-Embedder-Policy': 'require-corp',
	'Cross-Origin-Resource-Policy': 'same-origin'
};

export default defineConfig({
	define: { __ENGINE_VERSIONS__: JSON.stringify(build.engines) },
	server: {
		headers: coiHeaders
	},
	preview: {
		headers: coiHeaders
	},
	plugins: [
		tailwindcss(),
		versionFile(build),
		sveltekit({
			version: { name: build.version },
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter({ fallback: 'index.html' })
		})
	],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'unit',
					environment: 'node',
					setupFiles: ['fake-indexeddb/auto'],
					include: ['src/**/*.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
