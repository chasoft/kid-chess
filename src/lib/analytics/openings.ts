import type { GameType } from '#lib/types.js';
import type { Locale } from '#lib/i18n/types.js';

export interface OpeningInfo {
	code: string;
	en: string;
	vi: string;
}

interface OpeningEntry extends OpeningInfo {
	/** Space-separated UCI (chess) or UCCI (xiangqi) move prefix. */
	moves: string;
}

/**
 * Curated offline opening prefix tables for Chess (ECO) and Xiangqi.
 * Longest matching prefix wins, so specific lines override parent families.
 */
const CHESS_OPENINGS: readonly OpeningEntry[] = [
	// King's Pawn (1.e4 e5)
	{ code: 'C20', en: "King's Pawn Game", vi: 'Khai cuộc Tốt Vua', moves: 'e2e4 e7e5' },
	{ code: 'C20', en: "Scholar's Attack", vi: 'Tấn công Chiếu Hậu sớm', moves: 'e2e4 e7e5 d1h5' },
	{
		code: 'C20',
		en: "Scholar's Attack",
		vi: 'Tấn công Chiếu Hậu sớm',
		moves: 'e2e4 e7e5 f1c4 b8c6 d1h5'
	},
	{ code: 'C21', en: 'Center Game', vi: 'Khai cuộc Trung tâm', moves: 'e2e4 e7e5 d2d4' },
	{ code: 'C23', en: "Bishop's Opening", vi: 'Khai cuộc Tượng', moves: 'e2e4 e7e5 f1c4' },
	{ code: 'C25', en: 'Vienna Game', vi: 'Khai cuộc Vienna', moves: 'e2e4 e7e5 b1c3' },
	{ code: 'C30', en: "King's Gambit", vi: 'Gambit Vua', moves: 'e2e4 e7e5 f2f4' },
	{ code: 'C40', en: "King's Knight Opening", vi: 'Khai cuộc Mã Vua', moves: 'e2e4 e7e5 g1f3' },
	{ code: 'C41', en: 'Philidor Defense', vi: 'Phòng thủ Philidor', moves: 'e2e4 e7e5 g1f3 d7d6' },
	{ code: 'C42', en: "Petrov's Defense", vi: 'Phòng thủ Petrov', moves: 'e2e4 e7e5 g1f3 g8f6' },
	{ code: 'C44', en: 'Scotch Game', vi: 'Khai cuộc Scotch', moves: 'e2e4 e7e5 g1f3 b8c6 d2d4' },
	{
		code: 'C46',
		en: 'Three Knights Game',
		vi: 'Khai cuộc Ba Mã',
		moves: 'e2e4 e7e5 g1f3 b8c6 b1c3'
	},
	{
		code: 'C47',
		en: 'Four Knights Game',
		vi: 'Khai cuộc Bốn Mã',
		moves: 'e2e4 e7e5 g1f3 b8c6 b1c3 g8f6'
	},
	{
		code: 'C50',
		en: 'Italian Game',
		vi: 'Khai cuộc Ý (Italian)',
		moves: 'e2e4 e7e5 g1f3 b8c6 f1c4'
	},
	{
		code: 'C50',
		en: 'Giuoco Piano',
		vi: 'Giuoco Piano (Ý cổ điển)',
		moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5'
	},
	{
		code: 'C55',
		en: 'Two Knights Defense',
		vi: 'Phòng thủ Hai Mã',
		moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6'
	},
	{
		code: 'C57',
		en: 'Fried Liver Attack',
		vi: 'Tấn công Gan Chiên (Fried Liver)',
		moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5'
	},
	{ code: 'C60', en: 'Ruy Lopez', vi: 'Khai cuộc Tây Ban Nha', moves: 'e2e4 e7e5 g1f3 b8c6 f1b5' },
	{
		code: 'C65',
		en: 'Ruy Lopez: Berlin',
		vi: 'Tây Ban Nha (Berlin)',
		moves: 'e2e4 e7e5 g1f3 b8c6 f1b5 g8f6'
	},
	{
		code: 'C70',
		en: 'Ruy Lopez: Morphy',
		vi: 'Tây Ban Nha (Morphy)',
		moves: 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6'
	},

	// Semi-open (1.e4 other)
	{ code: 'B01', en: 'Scandinavian Defense', vi: 'Phòng thủ Scandinavia', moves: 'e2e4 d7d5' },
	{ code: 'B02', en: "Alekhine's Defense", vi: 'Phòng thủ Alekhine', moves: 'e2e4 g8f6' },
	{ code: 'B06', en: 'Modern Defense', vi: 'Phòng thủ Hiện đại', moves: 'e2e4 g7g6' },
	{ code: 'B07', en: 'Pirc Defense', vi: 'Phòng thủ Pirc', moves: 'e2e4 d7d6 d2d4 g8f6' },
	{ code: 'B10', en: 'Caro-Kann Defense', vi: 'Phòng thủ Caro-Kann', moves: 'e2e4 c7c6' },
	{ code: 'B12', en: 'Caro-Kann Defense', vi: 'Phòng thủ Caro-Kann', moves: 'e2e4 c7c6 d2d4 d7d5' },
	{ code: 'C00', en: 'French Defense', vi: 'Phòng thủ Pháp', moves: 'e2e4 e7e6' },
	{ code: 'C01', en: 'French Defense', vi: 'Phòng thủ Pháp', moves: 'e2e4 e7e6 d2d4 d7d5' },
	{ code: 'B20', en: 'Sicilian Defense', vi: 'Phòng thủ Sicilia', moves: 'e2e4 c7c5' },
	{ code: 'B23', en: 'Closed Sicilian', vi: 'Sicilia Đóng', moves: 'e2e4 c7c5 b1c3' },
	{ code: 'B27', en: 'Sicilian Defense', vi: 'Phòng thủ Sicilia', moves: 'e2e4 c7c5 g1f3' },
	{
		code: 'B30',
		en: 'Sicilian: Rossolimo',
		vi: 'Sicilia Rossolimo',
		moves: 'e2e4 c7c5 g1f3 b8c6 f1b5'
	},
	{ code: 'B32', en: 'Open Sicilian', vi: 'Sicilia Mở', moves: 'e2e4 c7c5 g1f3 b8c6 d2d4' },
	{ code: 'B50', en: 'Open Sicilian', vi: 'Sicilia Mở', moves: 'e2e4 c7c5 g1f3 d7d6 d2d4' },
	{
		code: 'B90',
		en: 'Sicilian Najdorf',
		vi: 'Sicilia Najdorf',
		moves: 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6'
	},

	// Queen's Pawn (1.d4)
	{ code: 'D00', en: "Queen's Pawn Game", vi: 'Khai cuộc Tốt Hậu', moves: 'd2d4 d7d5' },
	{ code: 'D02', en: 'London System', vi: 'Hệ thống London', moves: 'd2d4 d7d5 g1f3 g8f6 c1f4' },
	{ code: 'D00', en: 'London System', vi: 'Hệ thống London', moves: 'd2d4 d7d5 c1f4' },
	{ code: 'D02', en: 'London System', vi: 'Hệ thống London', moves: 'd2d4 g8f6 c1f4' },
	{ code: 'D06', en: "Queen's Gambit", vi: 'Gambit Hậu', moves: 'd2d4 d7d5 c2c4' },
	{ code: 'D10', en: 'Slav Defense', vi: 'Phòng thủ Slav', moves: 'd2d4 d7d5 c2c4 c7c6' },
	{
		code: 'D20',
		en: "Queen's Gambit Accepted",
		vi: 'Chấp nhận Gambit Hậu',
		moves: 'd2d4 d7d5 c2c4 d5c4'
	},
	{
		code: 'D30',
		en: "Queen's Gambit Declined",
		vi: 'Từ chối Gambit Hậu',
		moves: 'd2d4 d7d5 c2c4 e7e6'
	},
	{ code: 'A45', en: 'Indian Defense', vi: 'Phòng thủ Ấn Độ', moves: 'd2d4 g8f6' },
	{ code: 'E00', en: 'Catalan / Indian', vi: 'Hệ thống Ấn Độ', moves: 'd2d4 g8f6 c2c4 e7e6' },
	{
		code: 'E20',
		en: 'Nimzo-Indian Defense',
		vi: 'Phòng thủ Nimzo-Ấn Độ',
		moves: 'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4'
	},
	{
		code: 'E60',
		en: "King's Indian Defense",
		vi: 'Phòng thủ Ấn Độ Vua',
		moves: 'd2d4 g8f6 c2c4 g7g6'
	},

	// Flank openings
	{ code: 'A04', en: 'Réti Opening', vi: 'Khai cuộc Réti', moves: 'g1f3' },
	{ code: 'A10', en: 'English Opening', vi: 'Khai cuộc Anh', moves: 'c2c4' },
	{ code: 'A02', en: "Bird's Opening", vi: 'Khai cuộc Bird', moves: 'f2f4' }
];

const XIANGQI_OPENINGS: readonly OpeningEntry[] = [
	// Central Cannon (Pháo đầu)
	{ code: 'XQ1', en: 'Central Cannon', vi: 'Pháo đầu', moves: 'h2e2' },
	{ code: 'XQ1', en: 'Central Cannon', vi: 'Pháo đầu', moves: 'b2e2' },
	{ code: 'XQ2', en: 'Same-Direction Cannons', vi: 'Thuận pháo', moves: 'h2e2 h7e7' },
	{ code: 'XQ2', en: 'Same-Direction Cannons', vi: 'Thuận pháo', moves: 'b2e2 b7e7' },
	{ code: 'XQ3', en: 'Opposite Cannons', vi: 'Nghịch pháo', moves: 'h2e2 b7e7' },
	{ code: 'XQ3', en: 'Opposite Cannons', vi: 'Nghịch pháo', moves: 'b2e2 h7e7' },
	{
		code: 'XQ4',
		en: 'Central Cannon vs Screen Horses',
		vi: 'Pháo đầu đối Bình phong mã',
		moves: 'h2e2 h9g7 h0g2 b9c7'
	},
	{
		code: 'XQ4',
		en: 'Central Cannon vs Screen Horses',
		vi: 'Pháo đầu đối Bình phong mã',
		moves: 'b2e2 b9c7 b0c2 h9g7'
	},
	{ code: 'XQ4', en: 'Screen Horses Defense', vi: 'Bình phong mã', moves: 'h2e2 h9g7' },
	{ code: 'XQ4', en: 'Screen Horses Defense', vi: 'Bình phong mã', moves: 'b2e2 b9c7' },
	// Elephant / Pawn / Knight openings
	{ code: 'XQ5', en: 'Elephant Opening', vi: 'Phi tượng cục', moves: 'c0e2' },
	{ code: 'XQ5', en: 'Elephant Opening', vi: 'Phi tượng cục', moves: 'g0e2' },
	{ code: 'XQ6', en: 'Pawn Opening', vi: 'Tiên nhân chỉ lộ', moves: 'c3c4' },
	{ code: 'XQ6', en: 'Pawn Opening', vi: 'Tiên nhân chỉ lộ', moves: 'g3g4' },
	{ code: 'XQ7', en: 'Knight Opening', vi: 'Khởi mã cục', moves: 'b0c2' },
	{ code: 'XQ7', en: 'Knight Opening', vi: 'Khởi mã cục', moves: 'h0g2' }
];

const TABLE_BY_GAME: Partial<Record<GameType, readonly OpeningEntry[]>> = {
	chess: CHESS_OPENINGS,
	xiangqi: XIANGQI_OPENINGS
};

/**
 * Identify the opening played from space-separated UCI/UCCI moves.
 * Returns the longest matching opening entry, or null if unknown / unsupported game.
 */
export function detectOpening(gameType: GameType, moves: string): OpeningInfo | null {
	const table = TABLE_BY_GAME[gameType];
	if (!table) return null;
	const tokens = moves.trim().split(/\s+/).filter(Boolean);
	if (tokens.length < 2) return null;
	const normalized = tokens.slice(0, 12).join(' ');
	let best: OpeningEntry | null = null;
	let bestLen = 0;
	for (const entry of table) {
		if (
			(normalized === entry.moves || normalized.startsWith(entry.moves + ' ')) &&
			entry.moves.length > bestLen
		) {
			best = entry;
			bestLen = entry.moves.length;
		}
	}
	if (!best) return null;
	return { code: best.code, en: best.en, vi: best.vi };
}

export function openingLabel(info: OpeningInfo, locale: Locale): string {
	const name = locale === 'vi' ? info.vi : info.en;
	return info.code.startsWith('XQ') ? name : `${info.code} ${name}`;
}
