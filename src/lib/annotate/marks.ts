/** Annotation marks shared by the board drawing and the mouse cursor. */
import { NOTE_COLOR_HEX, type Mark, type NoteColor } from './model.js';

type BadgeMark = Exclude<Mark, 'circle'>;
type Glyph = { kind: 'path'; d: string; filled: boolean } | { kind: 'text'; text: string };

/** Glyphs centered on (0, 0); each badge scales them by its size. */
export const MARK_GLYPHS: Record<BadgeMark, Glyph> = {
	star: {
		kind: 'path',
		d: 'M0 -1L0.225 -0.309L0.951 -0.309L0.363 0.118L0.588 0.809L0 0.382L-0.588 0.809L-0.363 0.118L-0.951 -0.309L-0.225 -0.309Z',
		filled: true
	},
	check: { kind: 'path', d: 'M-0.55 0L-0.15 0.42L0.6 -0.38', filled: false },
	cross: { kind: 'path', d: 'M-0.45 -0.45L0.45 0.45M0.45 -0.45L-0.45 0.45', filled: false },
	bang: { kind: 'text', text: '!' },
	question: { kind: 'text', text: '?' },
	'1': { kind: 'text', text: '1' },
	'2': { kind: 'text', text: '2' },
	'3': { kind: 'text', text: '3' }
};

export const MARK_RING = { radius: 0.44, stroke: 0.08, opacity: 0.9 } as const;
export const MARK_BADGE = {
	radius: 1.15,
	stroke: 0.16,
	glyphStroke: 0.28,
	fontSize: 1.6
} as const;

function cursor(svg: string, size: number): string {
	const c = size / 2;
	const image =
		'<svg xmlns="http://www.w3.org/2000/svg" width="' +
		size +
		'" height="' +
		size +
		'">' +
		svg +
		'</svg>';
	return (
		'url("data:image/svg+xml,' + encodeURIComponent(image) + '") ' + c + ' ' + c + ', crosshair'
	);
}

/** The selected mark as a centered badge, or a solid dot in arrow mode. */
export function annotationCursor(color: NoteColor, mark: Mark | null): string {
	const fill = NOTE_COLOR_HEX[color];
	if (!mark) {
		return cursor(
			'<circle cx="12" cy="12" r="10" fill="none" stroke="rgba(0,0,0,0.45)" stroke-width="1"/>' +
				'<circle cx="12" cy="12" r="9" fill="' +
				fill +
				'" stroke="#fff" stroke-width="2"/>',
			24
		);
	}
	if (mark === 'circle') {
		const cell = 29;
		const r = cell * MARK_RING.radius;
		const width = Math.max(3, cell * MARK_RING.stroke);
		const ring = '<circle cx="16" cy="16" r="' + r + '" fill="none" ';
		return cursor(
			ring +
				'stroke="#fff" stroke-width="' +
				(width + 3) +
				'"/>' +
				ring +
				'stroke="' +
				fill +
				'" stroke-width="' +
				width +
				'" opacity="' +
				MARK_RING.opacity +
				'"/>',
			32
		);
	}
	const s = 12.5;
	const glyph = MARK_GLYPHS[mark];
	let inner: string;
	if (glyph.kind === 'text') {
		inner =
			'<text fill="#fff" font-family="Inter, ui-sans-serif, system-ui, sans-serif" font-size="' +
			MARK_BADGE.fontSize +
			'" font-weight="800" text-anchor="middle" dominant-baseline="central">' +
			glyph.text +
			'</text>';
	} else if (glyph.filled) {
		inner = '<path d="' + glyph.d + '" fill="#fff"/>';
	} else {
		inner =
			'<path d="' +
			glyph.d +
			'" fill="none" stroke="#fff" stroke-width="' +
			MARK_BADGE.glyphStroke +
			'" stroke-linecap="round" stroke-linejoin="round"/>';
	}
	return cursor(
		'<circle cx="16" cy="16" r="' +
			s * MARK_BADGE.radius +
			'" fill="' +
			fill +
			'" stroke="#fff" stroke-width="' +
			s * MARK_BADGE.stroke +
			'"/>' +
			'<g transform="translate(16 16) scale(' +
			s +
			')">' +
			inner +
			'</g>',
		32
	);
}
