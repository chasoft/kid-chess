import { makeFen } from 'chessops/fen';
import { parsePgn, parseComment, startingPosition, type PgnNodeData } from 'chessops/pgn';
import { parseSan, makeSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import type { Position } from 'chessops/chess';
import { BookError, emptyMove, type GameInfo, type LibGame, type LibMove } from './model.js';

/** PGN text: UTF-8 when valid, otherwise Latin-1 (older exports). */
export function decodePgn(bytes: Uint8Array): string {
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		return new TextDecoder('windows-1252').decode(bytes);
	}
}

function looksLikePgn(text: string): boolean {
	const head = text.slice(0, 200).trimStart().toLowerCase();
	return !head.startsWith('<') && (text.includes('[') || /\b1\s*\./.test(text));
}

function splitComments(comments: readonly string[] | undefined): {
	text: string;
	arrows: LibMove['arrows'];
	squares: LibMove['squares'];
} {
	const texts: string[] = [];
	const arrows: LibMove['arrows'] = [];
	const squares: LibMove['squares'] = [];
	for (const raw of comments ?? []) {
		const c = parseComment(raw);
		if (c.text.trim()) texts.push(c.text.trim());
		for (const s of c.shapes) {
			if (s.from === s.to) squares.push({ square: squareName(s.from), color: s.color });
			else arrows.push({ from: squareName(s.from), to: squareName(s.to), color: s.color });
		}
	}
	return { text: texts.join('\n'), arrows, squares };
}

const squareName = (sq: number) => 'abcdefgh'[sq & 7] + String((sq >> 3) + 1);

function convert(
	pos: Position,
	nodes: readonly { data: PgnNodeData; children: unknown[] }[]
): LibMove[] {
	const out: LibMove[] = [];
	for (const node of nodes) {
		const move = parseSan(pos, node.data.san);
		if (!move) continue; // illegal move: drop this branch
		const next = pos.clone();
		const label = makeSan(next, move);
		next.play(move);
		const item = emptyMove(makeUci(move), label);
		const c = splitComments([...(node.data.startingComments ?? []), ...(node.data.comments ?? [])]);
		item.comment = c.text;
		item.arrows = c.arrows;
		item.squares = c.squares;
		item.children = convert(next, node.children as typeof nodes);
		out.push(item);
	}
	return out;
}

type PgnGame = ReturnType<typeof parsePgn>[number];

function games(bytes: Uint8Array): PgnGame[] {
	const text = decodePgn(bytes);
	if (!looksLikePgn(text)) throw new BookError('broken');
	return parsePgn(text).filter((g) => g.moves.children.length > 0 || g.headers.size > 0);
}

function headerRecord(h: Map<string, string>): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [k, v] of h) if (v && v !== '?') out[k] = v;
	return out;
}

export function listPgn(bytes: Uint8Array): GameInfo[] {
	return games(bytes).map((g, index) => {
		const h = g.headers;
		const white = h.get('White') ?? '';
		const black = h.get('Black') ?? '';
		return {
			index,
			title: h.get('Event') && h.get('Event') !== '?' ? h.get('Event')! : '',
			red: white === '?' ? '' : white,
			black: black === '?' ? '' : black,
			result: h.get('Result') ?? '*',
			event: h.get('Event') === '?' ? '' : (h.get('Event') ?? '')
		};
	});
}

export function readPgn(bytes: Uint8Array, index: number): LibGame {
	const g = games(bytes)[index];
	if (!g) throw new BookError('broken');
	const start = startingPosition(g.headers);
	if (start.isErr) throw new BookError('broken');
	const pos = start.value;
	const root = splitComments(g.comments);
	const fen = makeFen(pos.toSetup());
	const standard = !g.headers.has('FEN');
	return {
		headers: headerRecord(g.headers),
		startFen: standard ? null : fen,
		comment: root.text,
		arrows: root.arrows,
		squares: root.squares,
		moves: convert(pos, g.moves.children)
	};
}
