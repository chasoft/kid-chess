import { describe, expect, it } from 'vitest';
import { XiangqiGame } from '#lib/game/xiangqi.js';
import { PikafishController } from './pikafish.js';
import { XiangqiFallbackEngine } from './xiangqi-fallback.js';
import type { EngineInfo } from './types.js';

describe('XiangqiFallbackEngine', () => {
	it('picks a legal move from the starting position and emits thinking PV info', async () => {
		const engine = new XiangqiFallbackEngine();
		await engine.setDifficulty(2);
		const game = new XiangqiGame();
		const infos: EngineInfo[] = [];
		const move = await engine.bestMove(game.fen(), 400, (info) => infos.push(info));
		expect(move).toBeTruthy();
		expect(game.legalMoves().some((m) => m.uci === move)).toBe(true);
		expect(infos.length).toBeGreaterThan(0);
		expect(infos[0].pv[0]?.length).toBeGreaterThanOrEqual(4);
	});

	it('captures an undefended enemy chariot and produces MultiPV lines', async () => {
		// Red chariot on a0 can capture undefended Black chariot on a9
		const fen = 'r3k4/9/9/9/9/9/9/9/9/R2K5 w - - 0 1';
		const engine = new XiangqiFallbackEngine();
		await engine.setDifficulty(3);
		const analysis = await engine.analyzeStrong(fen, { depth: 2, movetimeMs: 400, multiPV: 3 });
		expect(analysis.bestMove).toBe('a0a9');
		expect(analysis.lines.length).toBeGreaterThanOrEqual(2);
		expect(analysis.lines[0].move).toBe('a0a9');
	});
});

describe('PikafishController automatic fallback', () => {
	it('falls back cleanly to js-fallback when crossOriginIsolated is false', async () => {
		const controller = new PikafishController();
		await controller.init();
		expect(controller.backend).toBe('js-fallback');
		const game = new XiangqiGame();
		await controller.setDifficulty(2);
		const move = await controller.bestMove(game.fen(), 300);
		expect(move).toBeTruthy();
		expect(game.legalMoves().some((m) => m.uci === move)).toBe(true);
		controller.terminate();
	});
});
