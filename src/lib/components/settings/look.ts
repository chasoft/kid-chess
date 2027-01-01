import type { IconName } from '#lib/components/Icon.svelte';
import { t, type MessageKey } from '#lib/i18n/index.svelte.js';
import type { SectionId } from './sections.js';

/** Icon and tile colour of each section. Every colour keeps 3:1 against the white icon. */
export const SECTION_LOOK: Record<SectionId, { name: IconName; color: string }> = {
	general: { name: 'settings', color: '#2563eb' },
	language: { name: 'globe', color: '#2563eb' },
	mode: { name: 'moon', color: '#475569' },
	theme: { name: 'palette', color: '#c2410c' },
	chess: { name: 'chess', color: '#0f766e' },
	xiangqi: { name: 'xiangqi', color: '#b91c1c' },
	board: { name: 'eye', color: '#0369a1' },
	rules: { name: 'shield', color: '#a16207' },
	engines: { name: 'bot', color: '#6d28d9' },
	app: { name: 'download', color: '#c2410c' },
	about: { name: 'star', color: '#4f46e5' }
};

const TITLES: Record<SectionId, MessageKey> = {
	general: 'settings.nav.general',
	language: 'settings.language',
	mode: 'settings.appearance',
	theme: 'settings.nav.theme',
	chess: 'settings.nav.chess',
	xiangqi: 'settings.nav.xiangqi',
	board: 'settings.nav.board',
	rules: 'settings.nav.rules',
	engines: 'settings.nav.engines',
	app: 'settings.nav.app',
	about: 'settings.nav.about'
};

export const sectionTitle = (id: SectionId): string => t(TITLES[id]);
