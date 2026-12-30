# shellcheck shell=bash
# Updates: manifest, service worker, deep links, isolation headers, version switching, deploy safety, startup regression.
# Run with: ./scripts/verify.sh update

browser_start update
	expect "manifest is valid" "(async () => await fetch('/manifest.webmanifest').then(r => r.json()).then(m => m.name.includes('aChess') && m.display === 'standalone' && m.icons.length >= 3))()"
	expect "service worker active" "(async () => await navigator.serviceWorker.getRegistration().then(r => !!(r && (r.active || r.waiting || r.installing))))()"
	expect "deep link /settings serves app" "(async () => await fetch('/settings').then(r => r.ok && r.text()).then(t => t.includes('aChess')))()"
	expect "isolation headers" "crossOriginIsolated === true"
	browser_end

step update env -u KC_CPU node scripts/update-check.mjs
step deploy-load env -u KC_CPU node scripts/deploy-load-check.mjs
step startup-regression env -u KC_CPU -u KC_NET node scripts/startup-check.mjs
