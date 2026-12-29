/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
import { self } from '$app/service-worker';
import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';
import { resolve } from '$app/paths';

// Engine files live in OPFS, so the service worker does not keep copies.
const CACHE = `kid-chess-${version}`;
const SHELL = resolve('/');

const PRECACHE = [
	SHELL,
	...immutable.map((asset) => resolve(asset.path)),
	...assets
		.filter((asset) => !asset.path.startsWith('engines/'))
		.map((asset) => resolve(asset.path))
];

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

self.addEventListener('install', (event) => {
	// A new version downloads and waits. It takes over only when a page asks at startup or on Update now.
	// If any file is wrong, install fails, the old version stays, and the browser retries later.
	event.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE);
			// Store each file as it arrives; holding many unread bodies can stall the install.
			const results = await Promise.allSettled(
				PRECACHE.map(async (path) => cache.put(path, await fetchAsset(path)))
			);
			const failed = results.find((r) => r.status === 'rejected');
			if (failed) {
				await caches.delete(CACHE);
				throw failed.reason;
			}
		})()
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			for (const key of await caches.keys()) {
				// Library books stay cached across versions so opened books keep working offline.
				if (key !== CACHE && key !== 'kid-chess-library') await caches.delete(key);
			}
			await self.clients.claim();
		})()
	);
});

// The page asks a waiting worker to take over. Only if that page is the only open window,
// because activation deletes the old cache and another tab may be mid-game.
self.addEventListener('message', (event) => {
	if (event.data !== 'SKIP_WAITING') return;
	event.waitUntil(
		(async () => {
			const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
			if (windows.length > 1) {
				event.source?.postMessage('UPDATE_BLOCKED');
				return;
			}
			await self.skipWaiting();
		})()
	);
});

self.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;
	if (url.pathname === '/version.json') return; // always what is deployed now
	if (url.pathname.startsWith('/engines/')) return; // OPFS keeps engine files

	event.respondWith(
		(async () => {
			const cache = await caches.open(CACHE);

			// Page loads: this version's cached page at once, so a slow network never delays a return visit.
			// New deploys arrive through the service worker update, which swaps in its own matching cache.
			if (request.mode === 'navigate') {
				const cached = (await cache.match(url.pathname)) ?? (await cache.match(SHELL));
				if (cached) return withCoiHeaders(cached, true);
				const response = await fetch(request);
				if (response.ok) void cache.put(url.pathname, response.clone());
				return withCoiHeaders(response, true);
			}

			const asset = !isPage(url.pathname);
			const cached = await cache.match(url.pathname);
			if (cached && !(asset && isHtml(cached))) return withCoiHeaders(cached, false);

			const response = await fetch(request);
			if (response.ok && !(asset && isHtml(response)))
				void cache.put(url.pathname, response.clone());
			if (asset && isHtml(response)) return new Response('Not found', { status: 404 });
			return withCoiHeaders(response, false);
		})()
	);
});
