// Run axe-core against the current agent-browser page.
// Usage: node scripts/a11y-audit.mjs <cdp-browser-ws-url>
import { readFile } from 'node:fs/promises';

const [wsUrl] = process.argv.slice(2);
const axeSource = await readFile(
	new URL('../node_modules/axe-core/axe.min.js', import.meta.url),
	'utf8'
);

const ws = new WebSocket(wsUrl);
let nextId = 1;
const pending = new Map();
function send(method, params = {}, sessionId) {
	const id = nextId++;
	ws.send(JSON.stringify({ id, method, params, sessionId }));
	return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}
ws.addEventListener('message', (ev) => {
	const msg = JSON.parse(ev.data);
	if (msg.id && pending.has(msg.id)) {
		const p = pending.get(msg.id);
		pending.delete(msg.id);
		if (msg.error) p.reject(new Error(msg.error.message));
		else p.resolve(msg.result);
	}
});
await new Promise((resolve, reject) => {
	ws.addEventListener('open', resolve);
	ws.addEventListener('error', reject);
});
const { targetInfos } = await send('Target.getTargets');
const pages = targetInfos.filter((t) => t.type === 'page' && /^https?:/.test(t.url));
let sessionId = null;
for (const candidate of pages) {
	const attached = await send('Target.attachToTarget', {
		targetId: candidate.targetId,
		flatten: true
	});
	const vis = await send(
		'Runtime.evaluate',
		{ expression: 'document.visibilityState', returnByValue: true },
		attached.sessionId
	);
	if (vis.result.value === 'visible') {
		sessionId = attached.sessionId;
		break;
	}
}
if (!sessionId) throw new Error('no visible app page');
await send('Runtime.evaluate', { expression: axeSource }, sessionId);
const result = await send(
	'Runtime.evaluate',
	{
		expression: `axe.run(document, { resultTypes: ['violations'] }).then(r => JSON.stringify(r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 6).map(n => ({ t: n.target.join(' '), msg: (n.any[0]||n.all[0]||{}).message || '' })) }))))`,
		awaitPromise: true,
		returnByValue: true
	},
	sessionId
);
console.log(result.result.value);
ws.close();
