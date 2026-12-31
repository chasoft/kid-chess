import { app } from '#lib/app.svelte.js';
import { setConfig } from '#lib/url-config.svelte.js';
import type { Config } from '#lib/url-config.js';

/** Write an appearance choice to the URL, and remember it on the active profile. */
export function chooseAppearance(
	patch: Partial<Config>,
	persist: (id: string) => Promise<unknown>
) {
	void setConfig(patch);
	const id = app.active?.id;
	if (id) void persist(id);
}
