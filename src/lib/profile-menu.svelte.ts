/** The "Who's playing?" switcher. One dialog in the layout, opened by any chip. */
class ProfileMenu {
	/** The chip that opened the switcher, or null while it is closed. */
	anchor = $state.raw<DOMRect | null>(null);
	#create = false;

	open(chip: Element) {
		this.anchor = chip.getBoundingClientRect();
	}

	close() {
		this.anchor = null;
	}

	/** Ask the Profiles page to open its new-profile form. */
	requestCreate() {
		this.#create = true;
	}

	takeCreate(): boolean {
		const wanted = this.#create;
		this.#create = false;
		return wanted;
	}
}

export const profileMenu = new ProfileMenu();
