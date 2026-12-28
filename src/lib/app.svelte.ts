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
import { applyTheme, readStoredTheme } from '#lib/themes.js';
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

	active = $derived(this.profiles.find((p) => p.id === this.activeId) ?? null);
	locked = $derived(!!this.active?.pinHash && !this.unlocked.includes(this.active.id));

	async load() {
		if (!browser) return;
		this.theme = readStoredTheme(localStorage);
		this.pieceStyle = readStoredPieceStyle(localStorage);
		if (browser) applyPieceStyle(this.pieceStyle);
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
	}

	async create(input: ProfileInput) {
		const profile = await createProfile({
			...input,
			theme: input.theme ?? this.theme,
			pieceStyle: input.pieceStyle ?? this.pieceStyle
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
