import type { Mascot } from './types.js';

const SKIN = '#f8cfa6';
const HAIR = '#3b2a22';
const SHIRT = '#f59e0b';
const SHIRT2 = '#3b82f6';
const LINE = '#2b2118';

const svg = (w: number, h: number, body: string, cls = '') =>
	`<svg class="mascot-svg ${cls}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;

const head = (cx: number, cy: number, face: string) => `
	<circle cx="${cx - 22}" cy="${cy + 2}" r="5" fill="${SKIN}" stroke="${LINE}" stroke-width="2"/>
	<circle cx="${cx + 22}" cy="${cy + 2}" r="5" fill="${SKIN}" stroke="${LINE}" stroke-width="2"/>
	<circle cx="${cx}" cy="${cy}" r="23" fill="${SKIN}" stroke="${LINE}" stroke-width="2.5"/>
	<path d="M${cx - 23} ${cy - 4} Q${cx - 20} ${cy - 27} ${cx} ${cy - 25} Q${cx + 22} ${cy - 27} ${cx + 23} ${cy - 3} Q${cx + 14} ${cy - 14} ${cx + 4} ${cy - 12} Q${cx - 8} ${cy - 18} ${cx - 23} ${cy - 4}Z" fill="${HAIR}"/>
	${face}`;

const happyEyes = (cx: number, cy: number) => `
	<path d="M${cx - 13} ${cy + 1} Q${cx - 8} ${cy - 6} ${cx - 3} ${cy + 1}" fill="none" stroke="${LINE}" stroke-width="2.5" stroke-linecap="round"/>
	<path d="M${cx + 3} ${cy + 1} Q${cx + 8} ${cy - 6} ${cx + 13} ${cy + 1}" fill="none" stroke="${LINE}" stroke-width="2.5" stroke-linecap="round"/>`;

const openEyes = (cx: number, cy: number, dy = 0) => `
	<circle cx="${cx - 8}" cy="${cy + dy}" r="3" fill="${LINE}"/>
	<circle cx="${cx + 8}" cy="${cy + dy}" r="3" fill="${LINE}"/>`;

const blush = (cx: number, cy: number) => `
	<ellipse cx="${cx - 14}" cy="${cy + 7}" rx="4" ry="2.5" fill="#f49a8a" opacity=".7"/>
	<ellipse cx="${cx + 14}" cy="${cy + 7}" rx="4" ry="2.5" fill="#f49a8a" opacity=".7"/>`;

const smile = (cx: number, cy: number) =>
	`<path d="M${cx - 8} ${cy + 9} Q${cx} ${cy + 17} ${cx + 8} ${cy + 9}" fill="#b4443a" stroke="${LINE}" stroke-width="2" stroke-linejoin="round"/>`;

const smallSmile = (cx: number, cy: number) =>
	`<path d="M${cx - 6} ${cy + 10} Q${cx} ${cy + 15} ${cx + 6} ${cy + 10}" fill="none" stroke="${LINE}" stroke-width="2.2" stroke-linecap="round"/>`;

const sadMouth = (cx: number, cy: number) =>
	`<path d="M${cx - 6} ${cy + 13} Q${cx} ${cy + 8} ${cx + 6} ${cy + 13}" fill="none" stroke="${LINE}" stroke-width="2.2" stroke-linecap="round"/>`;

const hand = (cx: number, cy: number) =>
	`<circle cx="${cx}" cy="${cy}" r="6" fill="${SKIN}" stroke="${LINE}" stroke-width="2"/>`;

// Win: kid jumping above the top edge, arms up.
const jump = svg(
	120,
	110,
	`
	<g class="m-jump">
		<path d="M44 92 L40 106 M76 92 L82 106" stroke="#334155" stroke-width="7" stroke-linecap="round"/>
		<path d="M42 62 Q60 54 78 62 L80 94 L40 94 Z" fill="${SHIRT}" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>
		<path d="M44 66 Q28 52 24 34" stroke="${SKIN}" stroke-width="7" stroke-linecap="round" fill="none"/>
		<path d="M76 66 Q92 52 96 34" stroke="${SKIN}" stroke-width="7" stroke-linecap="round" fill="none"/>
		${hand(23, 31)}${hand(97, 31)}
		${head(60, 36, happyEyes(60, 36) + blush(60, 36) + smile(60, 36))}
	</g>`,
	'm-pose-jump'
);

// Win: kid peeking from behind the card. Body behind, hands gripping the top edge in front.
const peekBack = svg(
	140,
	80,
	`
	<g class="m-peek">
		<path d="M40 80 Q42 52 70 52 Q98 52 100 80 Z" fill="${SHIRT}" stroke="${LINE}" stroke-width="2.5"/>
		${head(70, 36, happyEyes(70, 34) + blush(70, 36) + smile(70, 34))}
	</g>`
);
const peekFront = svg(
	140,
	26,
	`
	<g class="m-grip">
		<path d="M36 4 Q34 14 40 20 M50 4 Q50 14 48 20" stroke="${SKIN}" stroke-width="5" stroke-linecap="round"/>
		<path d="M90 4 Q92 14 86 20 M104 4 Q104 14 106 20" stroke="${SKIN}" stroke-width="5" stroke-linecap="round"/>
		<rect x="30" y="0" width="26" height="12" rx="6" fill="${SKIN}" stroke="${LINE}" stroke-width="2"/>
		<rect x="84" y="0" width="26" height="12" rx="6" fill="${SKIN}" stroke="${LINE}" stroke-width="2"/>
	</g>`
);

// Lose: kid sitting on the top edge, chin in hands, small rain cloud.
// Hovering or focusing "New game" adds .cheer on the dialog: cloud fades, kid looks up and smiles.
const sit = svg(
	170,
	96,
	`
	<g class="m-sit">
		<path d="M52 92 L118 92 L112 70 L58 70 Z" fill="#334155" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>
		<path d="M62 50 Q85 42 108 50 L114 74 L56 74 Z" fill="${SHIRT2}" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>
		<g class="m-down">
			${head(85, 36, openEyes(85, 38, 2) + sadMouth(85, 38))}
			<path d="M66 62 Q72 50 80 50 M104 62 Q98 50 90 50" stroke="${SKIN}" stroke-width="7" stroke-linecap="round" fill="none"/>
			${hand(80, 52)}${hand(90, 52)}
		</g>
		<g class="m-up">
			${head(85, 32, openEyes(85, 30, -2) + blush(85, 32) + smallSmile(85, 32))}
			<path d="M66 62 Q70 56 76 56 M104 62 Q100 56 94 56" stroke="${SKIN}" stroke-width="7" stroke-linecap="round" fill="none"/>
			${hand(77, 57)}${hand(93, 57)}
		</g>
		<g class="m-cloud">
			<path d="M126 30 Q122 18 134 16 Q138 6 150 10 Q162 8 162 18 Q172 20 166 30 Z" fill="#94a3b8" stroke="#64748b" stroke-width="2" stroke-linejoin="round"/>
		<path class="m-drop" d="M136 36 L134 42 M148 36 L146 42 M160 36 L158 42" stroke="#60a5fa" stroke-width="2.5" stroke-linecap="round"/>
		</g>
	</g>`
);

// Lose variant: kid flopped over the top edge, head resting on arms.
const flop = svg(
	180,
	80,
	`
	<g class="m-sit">
		<path d="M40 78 Q60 52 110 54 L150 62 L150 78 Z" fill="${SHIRT2}" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>
		<path d="M62 76 L118 76" stroke="${SKIN}" stroke-width="9" stroke-linecap="round"/>
		<g class="m-down">
			${head(92, 44, openEyes(92, 46, 2) + sadMouth(92, 46))}
		</g>
		<g class="m-up">
			${head(92, 38, openEyes(92, 36, -2) + blush(92, 38) + smallSmile(92, 38))}
		</g>
		<g class="m-cloud">
			<path d="M136 26 Q132 14 144 12 Q148 2 160 6 Q172 4 172 14 Q180 16 176 26 Z" fill="#94a3b8" stroke="#64748b" stroke-width="2" stroke-linejoin="round"/>
		<path class="m-drop" d="M146 32 L144 38 M158 32 L156 38 M170 32 L168 38" stroke="#60a5fa" stroke-width="2.5" stroke-linecap="round"/>
		</g>
	</g>`
);

const highKid = (shirt: string, flip: boolean) => `
	<g ${flip ? 'transform="translate(380 0) scale(-1 1)"' : ''}>
		<path d="M28 84 L24 104 M54 84 L60 104" stroke="#334155" stroke-width="7" stroke-linecap="round"/>
		<path d="M22 56 Q40 48 58 56 L60 86 L20 86 Z" fill="${shirt}" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>
		<path d="M54 60 Q110 52 184 24" stroke="${SKIN}" stroke-width="7" stroke-linecap="round" fill="none"/>
		<path d="M24 62 Q14 72 16 84" stroke="${SKIN}" stroke-width="7" stroke-linecap="round" fill="none"/>
		${hand(186, 22)}
		${head(40, 32, happyEyes(40, 32) + blush(40, 32) + smile(40, 32))}
	</g>`;

// Draw: two kids on the dialog corners high-fiving above the middle.
const highfive = svg(
	380,
	108,
	`<g class="m-five">${highKid(SHIRT, false)}${highKid(SHIRT2, true)}<path class="m-spark" d="M190 4 L190 12 M178 8 L183 15 M202 8 L197 15" stroke="#f59e0b" stroke-width="2.5" stroke-linecap="round"/></g>`
);

// Draw variant: two kids side by side, arms up, cheering together.
const cheerKid = (x: number, shirt: string) => `
	<g transform="translate(${x} 0)">
		<path d="M22 76 L20 94 M42 76 L46 94" stroke="#334155" stroke-width="7" stroke-linecap="round"/>
		<path d="M16 50 Q32 44 48 50 L50 78 L14 78 Z" fill="${shirt}" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>
		<path d="M18 54 Q8 42 8 28 M46 54 Q58 44 62 30" stroke="${SKIN}" stroke-width="7" stroke-linecap="round" fill="none"/>
		${hand(8, 25)}${hand(63, 27)}
		${head(32, 28, happyEyes(32, 28) + blush(32, 28) + smile(32, 28))}
	</g>`;
const cheer = svg(150, 100, `<g class="m-five">${cheerKid(4, SHIRT)}${cheerKid(78, SHIRT2)}</g>`);

export const kid: Mascot = {
	id: 'kid',
	slots: {
		win: ['win-jump', 'win-peek'],
		loss: ['lose-sit', 'lose-flop'],
		draw: ['draw-highfive', 'draw-cheer']
	},
	poses: {
		'win-jump': { front: jump },
		'win-peek': { back: peekBack, front: peekFront },
		'lose-sit': { front: sit },
		'lose-flop': { front: flop },
		'draw-highfive': { front: highfive },
		'draw-cheer': { front: cheer }
	}
};
