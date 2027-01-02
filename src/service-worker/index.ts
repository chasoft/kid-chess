/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
import { self } from '$app/service-worker';
import { dev, version } from '$app/env';
import { assets, immutable } from '$app/manifest';
import { resolve } from '$app/paths';

// Engine files live in OPFS, so the service worker does not keep copies.
const PREFIX = 'kid-chess-';
const CACHE = PREFIX + version;
const META = 'kid-chess-meta';
const LIBRARY = 'kid-chess-library';
const POINTER = '/__kid-chess-version';
const CLIENT = '/__kid-chess-client/';
const INSTALLING = '/__kid-chess-installing';
const NEWEST = '/__kid-chess-newest';
const COMPLETE = '/__kid-chess-complete';
const SHELL = resolve('/');

const PRECACHE = [
	SHELL,
	...immutable.map((asset) => resolve(asset.path)),
	...assets
		// Books are kept in the library cache when opened; only their list is precached.
		.filter(
			(asset) =>
				!asset.path.startsWith('engines/') &&
				(!asset.path.startsWith('books/') || asset.path === 'books/catalog.json')
		)
		.map((asset) => resolve(asset.path))
];

const isVersionCache = (key: string) => key.startsWith(PREFIX) && key !== META && key !== LIBRARY;

/** Ensure cached/served same-origin responses preserve COOP/COEP/CORP for Safari SharedArrayBuffer. */
function withCoiHeaders(response: Response, isNavigate: boolean): Response {
	if (!response.ok || response.type === 'opaque') return response;
	const headers = new Headers(response.headers);
	headers.set('Cross-Origin-Resource-Policy', 'same-origin');
	if (isNavigate) {
		headers.set('Cross-Origin-Opener-Policy', 'same-origin');
		headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
	}
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers
	});
}

/** During a deploy a missing file gets the HTML app shell (SPA fallback). Never keep that as a script or style. */
function isHtml(response: Response): boolean {
	return (response.headers.get('content-type') ?? '').includes('text/html');
}

const isPage = (path: string) =>
	!path.startsWith(resolve('/_app/')) && !/\.[a-z0-9]+$/i.test(path.replace(/\/$/, ''));

async function fetchAsset(path: string): Promise<Response> {
	const response = await fetch(path, { cache: 'reload' });
	if (!response.ok || (!isPage(path) && isHtml(response))) {
		throw new Error('Bad response for ' + path);
	}
	return response;
}

async function readPointer(): Promise<string | null> {
	const meta = await caches.open(META);
	const hit = await meta.match(POINTER);
	return hit ? (await hit.text()) || null : null;
}

async function writePointer(v: string) {
	const meta = await caches.open(META);
	await meta.put(POINTER, new Response(v));
}

/** The cache navigations come from: the chosen version, or this worker's own if it is missing. */
async function chosenCache(): Promise<Cache> {
	const chosen = await readPointer();
	const name = chosen ? PREFIX + chosen : CACHE;
	if (name !== CACHE && (await caches.keys()).includes(name)) return caches.open(name);
	return caches.open(CACHE);
}

async function matchImmutable(path: string): Promise<Response | undefined> {
	for (const key of await caches.keys()) {
		if (!isVersionCache(key)) continue;
		const hit = await (await caches.open(key)).match(path);
		if (hit && !isHtml(hit)) return hit;
	}
	return undefined;
}

/**
 * Drop version caches nobody needs: keep the chosen version, the newest (this worker's),
 * and any version an open window runs. If an open window has not said its version, delete nothing.
 */
async function metaText(key: string): Promise<string | null> {
	const hit = await (await caches.open(META)).match(key);
	return hit ? (await hit.text()) || null : null;
}

async function isComplete(name: string): Promise<boolean> {
	if (!(await caches.keys()).includes(name)) return false;
	return !!(await (await caches.open(name)).match(COMPLETE));
}

/** Download this version's files into its cache, then mark the cache complete. */
async function fillCache() {
	const cache = await caches.open(CACHE);
	await cache.delete(COMPLETE);
	// Store each file as it arrives; holding many unread bodies can stall the install.
	const results = await Promise.allSettled(
		PRECACHE.map(async (path) => cache.put(path, await fetchAsset(path)))
	);
	const failed = results.find((r) => r.status === 'rejected');
	if (failed) {
		await caches.delete(CACHE);
		throw failed.reason;
	}
	await cache.put(COMPLETE, new Response('1'));
}

async function cleanUp() {
	// Another version may be installing or waiting to activate: its cache is not ours to judge.
	const reg = self.registration;
	if (reg.installing || reg.waiting) return;
	// A marker only counts while that install is really in progress; a killed install leaves it behind.
	let installing = await metaText(INSTALLING);
	if (installing && installing !== version) {
		await (await caches.open(META)).delete(INSTALLING);
		installing = null;
	}
	const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
	const meta = await caches.open(META);
	const used = new Set<string>();
	for (const w of windows) {
		const hit = await meta.match(CLIENT + w.id);
		if (!hit) return;
		used.add(PREFIX + (await hit.text()));
	}
	const chosen = await readPointer();
	const newest = await metaText(NEWEST);
	const keep = new Set([
		CACHE,
		...(chosen ? [PREFIX + chosen] : []),
		...(newest ? [PREFIX + newest] : []),
		...(installing ? [PREFIX + installing] : [])
	]);
	for (const key of await caches.keys()) {
		if (isVersionCache(key) && !keep.has(key) && !used.has(key)) await caches.delete(key);
	}
	const ids = new Set(windows.map((w) => CLIENT + w.id));
	for (const req of await meta.keys()) {
		const path = new URL(req.url).pathname;
		if (path.startsWith(CLIENT) && !ids.has(path)) await meta.delete(req);
	}
}

self.addEventListener('install', (event) => {
	// A new version downloads its whole cache, then activates in the background.
	// Which version pages show is the stored pointer, so activating changes nothing on screen.
	// If any file is wrong, install fails, the old version stays, and the browser retries later.
	event.waitUntil(
		(async () => {
			const meta = await caches.open(META);
			// Tell any older worker that may still run cleanup that this cache is in progress.
			await meta.put(INSTALLING, new Response(version));
			try {
				await fillCache();
			} catch (err) {
				await meta.delete(INSTALLING);
				throw err;
			}
			await meta.put(NEWEST, new Response(version));
			await self.skipWaiting();
		})()
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			// First install, or the version in use lost its cache: show this version.
			const chosen = await readPointer();
			if (!chosen || !(await caches.keys()).includes(PREFIX + chosen)) await writePointer(version);
			await self.clients.claim();
			const meta = await caches.open(META);
			if ((await metaText(INSTALLING)) === version) await meta.delete(INSTALLING);
			if (!(await metaText(NEWEST))) await meta.put(NEWEST, new Response(version));
			await cleanUp();
		})()
	);
});

self.addEventListener('message', (event) => {
	const data = event.data as { type?: string; version?: string } | null;
	const source = event.source as Client | null;
	if (!data || !source) return;
	event.waitUntil(
		(async () => {
			const reply = event.ports[0] ?? source;
			if (data.type === 'version' && data.version) {
				await (await caches.open(META)).put(CLIENT + source.id, new Response(data.version));
				await cleanUp();
			} else if (data.type === 'state') {
				// Only offer this version when its cache is complete; refill it if storage lost it.
				let ready = await isComplete(CACHE);
				if (!ready) {
					try {
						await fillCache();
						ready = true;
					} catch {
						ready = false;
					}
				}
				const chosen = (await readPointer()) ?? version;
				reply.postMessage({ type: 'state', worker: version, chosen, ready });
			} else if (data.type === 'choose' && data.version) {
				if (data.version === version && !(await isComplete(CACHE))) {
					try {
						await fillCache();
					} catch {
						// stays incomplete
					}
				}
				if (data.version === version && (await isComplete(CACHE))) await writePointer(version);
				else if (data.version !== version && (await isComplete(PREFIX + data.version)))
					await writePointer(data.version);
				reply.postMessage({ type: 'chosen', chosen: await readPointer() });
			}
		})()
	);
});

self.addEventListener('fetch', (event) => {
	const { request } = event;
	// The dev server serves a component and its styles from one path, so a path-keyed cache mixes them up.
	if (dev || request.method !== 'GET') return;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;
	if (url.pathname === '/version.json') return; // always what is deployed now
	if (url.pathname.startsWith('/engines/')) return; // OPFS keeps engine files

	event.respondWith(
		(async () => {
			// Page loads: the chosen version's cached page at once, so a slow network never delays a return visit.
			if (request.mode === 'navigate') {
				const cache = await chosenCache();
				const cached = (await cache.match(url.pathname)) ?? (await cache.match(SHELL));
				if (cached) return withCoiHeaders(cached, true);
				const response = await fetch(request);
				if (response.ok) void cache.put(url.pathname, response.clone());
				return withCoiHeaders(response, true);
			}

			const asset = !isPage(url.pathname);
			// Content-hashed files: any version's cache may hold the one a running page needs.
			if (url.pathname.startsWith(resolve('/_app/immutable/'))) {
				const hit = await matchImmutable(url.pathname);
				if (hit) return withCoiHeaders(hit, false);
			} else {
				const cache = await chosenCache();
				const cached = await cache.match(url.pathname);
				if (cached && !(asset && isHtml(cached))) return withCoiHeaders(cached, false);
			}

			const response = await fetch(request);
			if (response.ok && !(asset && isHtml(response)))
				void (await caches.open(CACHE)).put(url.pathname, response.clone());
			if (asset && isHtml(response)) return new Response('Not found', { status: 404 });
			return withCoiHeaders(response, false);
		})()
	);
});
