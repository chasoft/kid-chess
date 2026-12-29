// Install the flash observer before the next navigation in an agent-browser session.
// Usage: node scripts/lock-flash-check.mjs <cdp-browser-ws-url> <page-url>
const [wsUrl, pageUrl] = process.argv.slice(2);
const source = await (
	await import('node:fs/promises')
).readFile(new URL('./lock-flash-observer.js', import.meta.url), 'utf8');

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
// Chrome keeps a hidden chrome://newtab/ page target. After a navigation its
// order can move ahead of the app tab, so never take the first page blindly.
const pages = targetInfos.filter((t) => t.type === 'page' && /^https?:/.test(t.url));
let page = null;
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
		page = candidate;
		sessionId = attached.sessionId;
		break;
	}
	await send('Target.detachFromTarget', { sessionId: attached.sessionId });
}
if (!page) throw new Error('no visible app page target');
await send('Page.enable', {}, sessionId);
await send('Page.bringToFront', {}, sessionId);
const added = await send('Page.addScriptToEvaluateOnNewDocument', { source }, sessionId);
await send('Page.navigate', { url: pageUrl }, sessionId);
await new Promise((r) => setTimeout(r, 1800));
const result = await send(
	'Runtime.evaluate',
	{
		expression: `JSON.stringify({...(window.__kc24 || {}), loaderGone: !document.getElementById('boot-loader'), lock: !!document.querySelector('.lock-screen'), shell: !!document.querySelector('.shell')})`,
		returnByValue: true
	},
	sessionId
);
await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: added.identifier }, sessionId);
console.log(result.result.value);
ws.close();
