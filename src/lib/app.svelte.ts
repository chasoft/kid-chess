import { browser } from '$app/env';
import { storedUpdateMode } from '#lib/pwa.svelte.js';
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
import { clearProfileChoice } from '#lib/default-game.js';
import { normalizePieceStyle, readStoredPieceStyle } from '#lib/board/pieces.js';
import {
	normalizeXiangqiBoardStyle,
	normalizeXiangqiPieceStyle,
	readStoredXiangqiBoardStyle,
	readStoredXiangqiPieceStyle
} from '#lib/board/xiangqi-styles.js';
import { readStoredTheme } from '#lib/themes.js';
import { storedEvalbar } from '#lib/eval-bar.js';
import { readStoredLocale } from '#lib/i18n/index.svelte.js';
import { readStoredColorMode, watchSystemColorMode, currentColorMode } from '#lib/color-mode.js';
import type { GameType, Profile } from '#lib/types.js';
import {
	storedBackgammonCheckers,
	storedBackgammonDiceSpeed,
	storedCheckersPieces,
	storedGoStones,
	storedOthelloDiscs,
	storedShogiHands,
	type Config
} from '#lib/url-config.js';
import { normalizeTheme } from '#lib/themes.js';
import { guestGames } from '#lib/guest-games.js';

const ACTIVE_KEY = 'kid-chess-active-profile';
/** '1' when the active profile has a PIN, so the next start knows before IndexedDB answers. */
const LOCK_KEY = 'kid-chess-pin-lock';

function storedLock(): boolean {
	try {
		return browser && localStorage.getItem(LOCK_KEY) === '1';
	} catch {
		return false;
	}
}

/** Only the choice to be a guest, kept for this tab so a reload does not switch back to a profile. */
const GUEST_KEY = 'kid-chess-guest';

function storedGuest(): boolean {
	try {
		return browser && sessionStorage.getItem(GUEST_KEY) === '1';
	} catch {
		return false;
	}
}

function rememberGuest(guest: boolean) {
	try {
		if (guest) sessionStorage.setItem(GUEST_KEY, '1');
		else sessionStorage.removeItem(GUEST_KEY);
	} catch {
		// ignore
	}
}

function rememberLock(locked: boolean) {
	try {
		localStorage.setItem(LOCK_KEY, locked ? '1' : '0');
	} catch {
		// ignore
	}
}

class AppState {
	/** Without a PIN the shell may render before profiles load; the board shows meanwhile. */
	ready = $state(browser && (storedGuest() || !storedLock()));
	#loaded = $state(false);
	profiles = $state<Profile[]>([]);
	activeId = $state<string | null>(null);
	/** Profiles unlocked with their PIN during this session. */
	unlocked = $state<string[]>([]);
	/** Playing without a profile: no games, progress or settings are saved. */
	guest = $state(storedGuest());

	active = $derived(this.profiles.find((p) => p.id === this.activeId) ?? null);
	locked = $derived(
		this.#loaded
			? !!this.active?.pinHash && !this.unlocked.includes(this.active.id)
			: !this.guest && storedLock()
	);

	/** True once profiles have been read, so "no profile" is known and not just pending. */
	get loaded() {
		return this.#loaded;
	}

	async load() {
		if (!browser) return;
		try {
			watchSystemColorMode(() => currentColorMode());
			this.profiles = await listProfiles();
			if (this.guest) return;
			let saved: string | null = null;
			try {
				saved = localStorage.getItem(ACTIVE_KEY);
			} catch {
				saved = null;
			}
			const pick = this.profiles.find((p) => p.id === saved) ?? this.profiles[0] ?? null;
			this.activeId = pick?.id ?? null;
			// app.html reads this before paint to find the profile's remembered game.
			if (pick) this.switchTo(pick.id);
		} finally {
			this.#loaded = true;
			this.ready = true;
			// A guest leaves the last profile's lock in place for the next start.
			if (!this.guest) rememberLock(!!this.active?.pinHash);
		}
	}

	async refresh() {
		this.profiles = await listProfiles();
		if (!this.guest) rememberLock(!!this.active?.pinHash);
		if (this.activeId && !this.profiles.some((p) => p.id === this.activeId)) {
			this.activeId = this.profiles[0]?.id ?? null;
		}
	}

	/** Stored/profile settings, used when the URL has no (valid) param for a key. */
	get fallbackConfig(): Config {
		const p = this.active;
		const store = browser ? localStorage : undefined;
		return {
			game: p?.preferredGame ?? 'chess',
			play: 'bot',
			level: 2,
			side: 'w',
			flip: false,
			mirror: false,
			threats: false,
			annotate: false,
			human: true,
			talk: true,
			coords: false,
			kanji: false,
			hands: storedShogiHands(),
			bgcheckers: storedBackgammonCheckers(),
			bgdice: storedBackgammonDiceSpeed(),
			othellodiscs: storedOthelloDiscs(),
			checkerspieces: storedCheckersPieces(),
			gostones: storedGoStones(),
			boardbg: true,
			evalbar: storedEvalbar(),
			think: true,
			sound: p?.soundEnabled ?? true,
			theme: p ? normalizeTheme(p.theme) : readStoredTheme(store),
			pieces: normalizePieceStyle(p ? p.pieceStyle : readStoredPieceStyle(store)),
			xqpieces: normalizeXiangqiPieceStyle(
				p ? p.xiangqiPieceStyle : readStoredXiangqiPieceStyle(store)
			),
			xqboard: normalizeXiangqiBoardStyle(
				p ? p.xiangqiBoardStyle : readStoredXiangqiBoardStyle(store)
			),
			lang: p?.locale ?? readStoredLocale(store),
			scheme: p?.colorMode ?? readStoredColorMode(store),
			updates: storedUpdateMode(),
			rules: '8',
			size: 9
		};
	}

	switchTo(id: string) {
		const profile = this.profiles.find((p) => p.id === id);
		if (!profile) return;
		this.activeId = id;
		this.guest = false;
		rememberGuest(false);
		try {
			localStorage.setItem(ACTIVE_KEY, id);
		} catch {
			// ignore
		}
		rememberLock(!!profile.pinHash);
	}

	playAsGuest() {
		if (this.guest) return;
		guestGames.clear();
		this.guest = true;
		this.activeId = null;
		rememberGuest(true);
	}

	async create(input: ProfileInput) {
		const profile = await createProfile({
			...input,
			theme: input.theme ?? this.fallbackConfig.theme,
			pieceStyle: input.pieceStyle ?? this.fallbackConfig.pieces,
			xiangqiPieceStyle: input.xiangqiPieceStyle ?? this.fallbackConfig.xqpieces,
			xiangqiBoardStyle: input.xiangqiBoardStyle ?? this.fallbackConfig.xqboard,
			locale: input.locale ?? this.fallbackConfig.lang,
			colorMode: input.colorMode ?? this.fallbackConfig.scheme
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
		clearProfileChoice(id);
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
