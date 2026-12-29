import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Content hash of the engine files, so the engine cache changes only when an engine file changes. */
function engineVersion() {
	const hash = createHash('sha256');
	const walk = (dir: string) => {
		for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
			a.name.localeCompare(b.name)
		)) {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) walk(path);
			else hash.update(entry.name).update(readFileSync(path));
		}
	};
	walk('static/engines');
	return hash.digest('hex').slice(0, 12);
}

const engineVersionModule = {
	name: 'engine-version',
	resolveId(id: string) {
		return id === 'virtual:engine-version' ? '\0virtual:engine-version' : undefined;
	},
	load(id: string) {
		return id === '\0virtual:engine-version'
			? `export const engineVersion = '${engineVersion()}';`
			: undefined;
	}
};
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
		engineVersionModule,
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
