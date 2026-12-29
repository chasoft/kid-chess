// Sample the lock-screen entrance. Usage: node scripts/pin-motion-check.mjs <cdp-ws> <url>
const [wsUrl, pageUrl] = process.argv.slice(2);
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
let sessionId = null;
for (const candidate of targetInfos.filter((t) => t.type === 'page' && /^https?:/.test(t.url))) {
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
	await send('Target.detachFromTarget', { sessionId: attached.sessionId });
}
if (!sessionId) throw new Error('no visible app page');
await send('Page.enable', {}, sessionId);
const source = `window.__pinMotion=[]; const rec=()=>{const card=document.querySelector('[data-testid=lock-card]'); const lock=document.querySelector('.lock-screen'); if(card){const cs=getComputedStyle(card); window.__pinMotion.push({tf:cs.transform, op:cs.opacity, lockop:lock?getComputedStyle(lock).opacity:null, shell:!!document.querySelector('.shell')});} if(window.__pinMotion.length<90) requestAnimationFrame(rec);}; requestAnimationFrame(rec);`;
const added = await send('Page.addScriptToEvaluateOnNewDocument', { source }, sessionId);
await send('Page.navigate', { url: pageUrl }, sessionId);
await new Promise((r) => setTimeout(r, 1600));
const result = await send(
	'Runtime.evaluate',
	{
		expression: `JSON.stringify({samples: window.__pinMotion || [], reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, lock: !!document.querySelector('.lock-screen'), shell: !!document.querySelector('.shell'), focus: document.activeElement?.getAttribute('data-testid') || ''})`,
		returnByValue: true
	},
	sessionId
);
await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: added.identifier }, sessionId);
console.log(result.result.value);
ws.close();
