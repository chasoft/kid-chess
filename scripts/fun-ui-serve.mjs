// Serves the build on a free port and runs fun-ui-check against it.
import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';

const port = await new Promise((res) => {
	const s = net.createServer();
	s.listen(0, '127.0.0.1', () => {
		const p = s.address().port;
		s.close(() => res(p));
	});
});
const server = spawn('node', ['scripts/serve-static.mjs', 'build', String(port)], {
	stdio: 'ignore'
});
const base = 'http://127.0.0.1:' + port;
for (let i = 0; i < 50; i++) {
	try {
		if ((await fetch(base + '/')).ok) break;
	} catch {}
	await new Promise((r) => setTimeout(r, 200));
}
const r = spawnSync('node', ['scripts/fun-ui-check.mjs', base], { stdio: 'inherit' });
server.kill();
process.exit(r.status ?? 1);
