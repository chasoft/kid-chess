import { app } from '#lib/app.svelte.js';
import { currentColorMode, resolveColorMode } from '#lib/color-mode.js';
import { t, tDynamic } from '#lib/i18n/index.svelte.js';
import { isClassicTheme, type ThemeInfo } from '#lib/themes.js';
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

export function themeName(theme: ThemeInfo): string {
	return isClassicTheme(theme.id) ? tDynamic('theme.' + theme.id + '.name') : theme.name;
}

export function themeTagline(theme: ThemeInfo): string {
	if (isClassicTheme(theme.id)) return tDynamic('theme.' + theme.id + '.tag');
	return theme.modes.map((mode) => t(`settings.${mode}`)).join(' · ');
}

/** Pick a theme. One that only has light or only dark colours also switches to that mode. */
export function chooseTheme(theme: ThemeInfo) {
	const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
	const shown = resolveColorMode(currentColorMode(), prefersDark);
	const scheme = theme.modes.includes(shown) ? undefined : theme.modes[0];
	void setConfig(scheme ? { theme: theme.id, scheme } : { theme: theme.id });
	const id = app.active?.id;
	if (id)
		void app.update(id, scheme ? { theme: theme.id, colorMode: scheme } : { theme: theme.id });
}
