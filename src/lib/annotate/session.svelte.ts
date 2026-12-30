import type { Mark, NoteColor } from './model.js';

/** Tool choice shared by every board while the app is open (not a setting, so not in the URL). */
export const noteTool = $state<{ color: NoteColor; mark: Mark | null }>({
	color: 'green',
	mark: null
});

const loadTools = () => import('./AnnotateTools.svelte');
let toolsPromise: ReturnType<typeof loadTools> | null = null;

/** Lazy-load the toolbar once. */
export function loadAnnotateTools(): ReturnType<typeof loadTools> {
	toolsPromise ??= loadTools();
	return toolsPromise;
}
