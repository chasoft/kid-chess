import { browser } from '$app/env';
import {
	clearProfilePin,
	createProfile,
	db,
	deleteProfile,
	listProfiles,
	setProfilePin,
	updateProfile,
	type ProfileInput
} from '#lib/db.js';
import { createPin, verifyPin } from '#lib/pin.js';
import {
	applyPieceStyle,
	normalizePieceStyle,
	readStoredPieceStyle,
	type PieceStyleId
} from '#lib/board/pieces.js';
import {
	applyXiangqiBoardStyle,
	applyXiangqiPieceStyle,
	normalizeXiangqiBoardStyle,
	normalizeXiangqiPieceStyle,
	readStoredXiangqiBoardStyle,
	readStoredXiangqiPieceStyle,
	type XiangqiBoardStyleId,
	type XiangqiPieceStyleId
} from '#lib/board/xiangqi-styles.js';
import { applyTheme, readStoredTheme } from '#lib/themes.js';
import { applyLocale, readStoredLocale, type Locale } from '#lib/i18n/index.svelte.js';
import {
	applyColorMode,
	readStoredColorMode,
	watchSystemColorMode,
	type ColorMode
} from '#lib/color-mode.js';
import type { GameType, Profile, ThemeId } from '#lib/types.js';

const ACTIVE_KEY = 'kid-chess-active-profile';

class AppState {
	ready = $state(false);
	profiles = $state<Profile[]>([]);
	activeId = $state<string | null>(null);
	/** Profiles unlocked with their PIN during this session. */
	unlocked = $state<string[]>([]);
	theme = $state<ThemeId>('sunny-meadow');
	pieceStyle = $state<PieceStyleId>('cburnett');
	xiangqiPieceStyle = $state<XiangqiPieceStyleId>('classic-wood');
	xiangqiBoardStyle = $state<XiangqiBoardStyleId>('double-frame');
	locale = $state<Locale>('vi');
	colorMode = $state<ColorMode>('system');

	active = $derived(this.profiles.find((p) => p.id === this.activeId) ?? null);
	locked = $derived(!!this.active?.pinHash && !this.unlocked.includes(this.active.id));

	async load() {
		if (!browser) return;
		this.theme = readStoredTheme(localStorage);
		this.pieceStyle = readStoredPieceStyle(localStorage);
		if (browser) applyPieceStyle(this.pieceStyle);
		this.xiangqiPieceStyle = readStoredXiangqiPieceStyle(localStorage);
		this.xiangqiBoardStyle = readStoredXiangqiBoardStyle(localStorage);
		applyXiangqiPieceStyle(this.xiangqiPieceStyle);
		applyXiangqiBoardStyle(this.xiangqiBoardStyle);
		this.locale = applyLocale(readStoredLocale(localStorage));
		this.colorMode = applyColorMode(readStoredColorMode(localStorage));
		watchSystemColorMode(() => this.colorMode);
		this.profiles = await listProfiles();
		let saved: string | null = null;
		try {
			saved = localStorage.getItem(ACTIVE_KEY);
		} catch {
			saved = null;
		}
		const pick = this.profiles.find((p) => p.id === saved) ?? this.profiles[0] ?? null;
		this.activeId = pick?.id ?? null;
		if (pick) this.setTheme(pick.theme, false);
		if (pick) this.setPieceStyle(pick.pieceStyle, false);
		if (pick) this.setXiangqiPieceStyle(pick.xiangqiPieceStyle, false);
		if (pick) this.setXiangqiBoardStyle(pick.xiangqiBoardStyle, false);
		if (pick?.locale) this.setLocale(pick.locale, false);
		if (pick?.colorMode) this.setColorMode(pick.colorMode, false);
		this.ready = true;
	}

	async refresh() {
		this.profiles = await listProfiles();
		if (this.activeId && !this.profiles.some((p) => p.id === this.activeId)) {
			this.activeId = this.profiles[0]?.id ?? null;
		}
	}

	setPieceStyle(style: unknown, persistToProfile = true) {
		const pieceStyle = normalizePieceStyle(style);
		this.pieceStyle = pieceStyle;
		if (browser) applyPieceStyle(pieceStyle);
		if (persistToProfile && this.active && this.active.pieceStyle !== pieceStyle) {
			void updateProfile(this.active.id, { pieceStyle }).then(() => this.refresh());
		}
	}

	setXiangqiPieceStyle(style: unknown, persistToProfile = true) {
		const xiangqiPieceStyle = normalizeXiangqiPieceStyle(style);
		this.xiangqiPieceStyle = xiangqiPieceStyle;
		if (browser) applyXiangqiPieceStyle(xiangqiPieceStyle);
		if (persistToProfile && this.active && this.active.xiangqiPieceStyle !== xiangqiPieceStyle) {
			void updateProfile(this.active.id, { xiangqiPieceStyle }).then(() => this.refresh());
		}
	}

	setXiangqiBoardStyle(style: unknown, persistToProfile = true) {
		const xiangqiBoardStyle = normalizeXiangqiBoardStyle(style);
		this.xiangqiBoardStyle = xiangqiBoardStyle;
		if (browser) applyXiangqiBoardStyle(xiangqiBoardStyle);
		if (persistToProfile && this.active && this.active.xiangqiBoardStyle !== xiangqiBoardStyle) {
			void updateProfile(this.active.id, { xiangqiBoardStyle }).then(() => this.refresh());
		}
	}

	setLocale(locale: unknown, persistToProfile = true) {
		this.locale = applyLocale(locale);
		if (persistToProfile && this.active && this.active.locale !== this.locale) {
			void updateProfile(this.active.id, { locale: this.locale }).then(() => this.refresh());
		}
	}

	setColorMode(mode: unknown, persistToProfile = true) {
		this.colorMode = applyColorMode(mode);
		if (persistToProfile && this.active && this.active.colorMode !== this.colorMode) {
			void updateProfile(this.active.id, { colorMode: this.colorMode }).then(() => this.refresh());
		}
	}

	setTheme(theme: ThemeId, persistToProfile = true) {
		this.theme = theme;
		if (browser) applyTheme(theme);
		if (persistToProfile && this.active && this.active.theme !== theme) {
			void updateProfile(this.active.id, { theme }).then(() => this.refresh());
		}
	}

	switchTo(id: string) {
		const profile = this.profiles.find((p) => p.id === id);
		if (!profile) return;
		this.activeId = id;
		try {
			localStorage.setItem(ACTIVE_KEY, id);
		} catch {
			// ignore
		}
		this.setTheme(profile.theme, false);
		this.setPieceStyle(profile.pieceStyle, false);
		this.setXiangqiPieceStyle(profile.xiangqiPieceStyle, false);
		this.setXiangqiBoardStyle(profile.xiangqiBoardStyle, false);
		if (profile.locale) this.setLocale(profile.locale, false);
		if (profile.colorMode) this.setColorMode(profile.colorMode, false);
	}

	async create(input: ProfileInput) {
		const profile = await createProfile({
			...input,
			theme: input.theme ?? this.theme,
			pieceStyle: input.pieceStyle ?? this.pieceStyle,
			xiangqiPieceStyle: input.xiangqiPieceStyle ?? this.xiangqiPieceStyle,
			xiangqiBoardStyle: input.xiangqiBoardStyle ?? this.xiangqiBoardStyle,
			locale: input.locale ?? this.locale,
			colorMode: input.colorMode ?? this.colorMode
		});
		await this.refresh();
		this.switchTo(profile.id);
		return profile;
	}

	async update(id: string, changes: Parameters<typeof updateProfile>[1]) {
		await updateProfile(id, changes);
		await this.refresh();
	}

	async remove(id: string) {
		await deleteProfile(id);
		this.unlocked = this.unlocked.filter((u) => u !== id);
		await this.refresh();
		if (this.activeId) this.switchTo(this.activeId);
	}

	async setPin(id: string, pin: string) {
		await setProfilePin(id, await createPin(pin));
		if (!this.unlocked.includes(id)) this.unlocked = [...this.unlocked, id];
		await this.refresh();
	}

	async removePin(id: string) {
		await clearProfilePin(id);
		await this.refresh();
	}

	async unlock(id: string, pin: string): Promise<boolean> {
		const profile = await db.profiles.get(id);
		if (!profile) return false;
		const ok = await verifyPin(pin, profile.pinHash, profile.pinSalt);
		if (ok && !this.unlocked.includes(id)) this.unlocked = [...this.unlocked, id];
		return ok;
	}

	lock(id: string) {
		this.unlocked = this.unlocked.filter((u) => u !== id);
	}

	async setPreferredGame(game: GameType) {
		if (this.active) await this.update(this.active.id, { preferredGame: game });
	}

	async setSound(enabled: boolean) {
		if (this.active) await this.update(this.active.id, { soundEnabled: enabled });
	}
}

export const app = new AppState();
