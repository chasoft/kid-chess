// Tiny static file server for the production build, mimicking Cloudflare Pages SPA fallback.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const [dir = 'build', port = '4173'] = process.argv.slice(2);
const types = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript',
	'.css': 'text/css',
	'.json': 'application/json',
	'.webmanifest': 'application/manifest+json',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.txt': 'text/plain',
	'.wasm': 'application/wasm'
};

createServer(async (req, res) => {
	const url = new URL(req.url ?? '/', 'http://localhost');
	let file = join(dir, normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.([/\\]))+/, ''));
	try {
		if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
	} catch {
		if (!extname(file)) file = join(dir, 'index.html');
	}
	try {
		const body = await readFile(file);
		res.writeHead(200, {
			'content-type': types[extname(file)] ?? 'application/octet-stream',
			'cross-origin-opener-policy': 'same-origin',
			'cross-origin-embedder-policy': 'require-corp',
			'cross-origin-resource-policy': 'same-origin',
			'cache-control': 'no-cache'
		});
		res.end(body);
	} catch {
		res.writeHead(404).end('not found');
	}
}).listen(Number(port), '127.0.0.1');
