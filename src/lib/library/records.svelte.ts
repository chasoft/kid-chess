// Reactive copy of the active player's library records.
import { SvelteMap } from 'svelte/reactivity';
import { app } from '#lib/app.svelte.js';
import { GUEST_PROFILE } from '#lib/db.js';
import * as store from './records.js';
import type { BookMark, GameRecord, GameRef, Rating, Tag } from './records.js';

class LibraryRecords {
	readonly records = new SvelteMap<string, GameRecord>();
	tags = $state.raw<Tag[]>([]);
	readonly books = new SvelteMap<string, BookMark>();
	#profile = '';

	get profileId() {
		return app.activeId ?? GUEST_PROFILE;
	}

	async load(profileId: string) {
		if (this.#profile !== profileId) {
			this.records.clear();
			this.tags = [];
			this.books.clear();
		}
		this.#profile = profileId;
		const data = await store.loadRecords(profileId);
		if (this.#profile !== profileId) return;
		// Entries are replaced in place: nothing is ever removed for the same player.
		for (const r of data.records) this.records.set(store.recordKey(r.bookId, r.gameIndex), r);
		this.tags = store.sortTags(data.tags);
		for (const b of data.books) this.books.set(b.bookId, b);
	}

	get(bookId: string, gameIndex: number) {
		return this.records.get(store.recordKey(bookId, gameIndex));
	}

	#keep(r: GameRecord) {
		if (r.profileId !== this.#profile) return;
		this.records.set(store.recordKey(r.bookId, r.gameIndex), r);
	}

	async addView(ref: GameRef) {
		this.#keep(await store.addView(this.profileId, ref));
	}
	async toggleFavorite(ref: GameRef) {
		this.#keep(await store.toggleFavorite(this.profileId, ref));
	}
	async rate(ref: GameRef, stars: Rating) {
		this.#keep(await store.rate(this.profileId, ref, stars));
	}
	async toggleTag(ref: GameRef, tagId: string) {
		this.#keep(await store.toggleTag(this.profileId, ref, tagId));
	}

	/** Create the tag if needed and put it on the game. */
	async addTag(ref: GameRef, name: string) {
		const id = this.profileId;
		const tag = await store.createTag(id, name);
		if (!tag) return;
		if (!this.tags.some((t) => t.id === tag.id)) this.tags = store.sortTags([...this.tags, tag]);
		if (!this.get(ref.bookId, ref.gameIndex)?.tagIds.includes(tag.id))
			this.#keep(await store.toggleTag(id, ref, tag.id));
	}

	async renameTag(tagId: string, name: string) {
		const id = this.profileId;
		const ok = await store.renameTag(id, tagId, name);
		if (ok) await this.load(id);
		return ok;
	}

	async deleteTag(tagId: string) {
		const id = this.profileId;
		await store.deleteTag(id, tagId);
		await this.load(id);
	}

	async toggleBook(bookId: string) {
		const mark = await store.toggleBookFavorite(this.profileId, bookId);
		this.books.set(bookId, mark);
	}
}

export const records = new LibraryRecords();
