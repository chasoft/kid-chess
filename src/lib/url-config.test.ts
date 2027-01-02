import { describe, expect, it } from 'vitest';
import {
	clearConfig,
	setGameParam,
	dropGameParam,
	readParam,
	resolveConfig,
	serializeValue,
	withParams,
	writeConfig,
	type Config
} from './url-config.js';

const fallback: Config = {
	game: 'chess',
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
	hands: 'sides',
	bgcheckers: '2d',
	bgdice: 'normal',
	othellodiscs: '2d',
	checkerspieces: '2d',
	gostones: '2d',
	boardbg: true,
	evalbar: false,
	think: true,
	sound: true,
	theme: 'classic-wood',
	pieces: 'cburnett',
	xqpieces: 'classic-wood',
	xqboard: 'double-frame',
	lang: 'vi',
	scheme: 'system',
	updates: 'open',
	rules: '8',
	size: 9
};

describe('url config', () => {
	it('serializes booleans as 1/0 and other values as strings', () => {
		expect(serializeValue(true)).toBe('1');
		expect(serializeValue(false)).toBe('0');
		expect(serializeValue(3)).toBe('3');
		expect(serializeValue('xiangqi')).toBe('xiangqi');
	});

	it('reads valid params and ignores missing or invalid ones', () => {
		const p = new URLSearchParams(
			'game=xiangqi&play=local&level=6&side=b&flip=1&threats=0&think=no&sound=1&theme=nope&pieces=totoy&xqpieces=lacquer&xqboard=minimal&lang=en&scheme=dark'
		);
		expect(readParam(p, 'game')).toBe('xiangqi');
		expect(readParam(p, 'play')).toBe('local');
		expect(readParam(p, 'level')).toBe(6);
		expect(readParam(p, 'side')).toBe('b');
		expect(readParam(p, 'flip')).toBe(true);
		expect(readParam(p, 'threats')).toBe(false);
		expect(readParam(p, 'think')).toBeUndefined();
		expect(readParam(p, 'theme')).toBeUndefined();
		expect(readParam(p, 'lang')).toBe('en');
		expect(readParam(new URLSearchParams('level=9'), 'level')).toBeUndefined();
		expect(readParam(new URLSearchParams(''), 'scheme')).toBeUndefined();
		expect(readParam(new URLSearchParams('hands=bars'), 'hands')).toBe('bars');
		expect(readParam(new URLSearchParams('hands=sides'), 'hands')).toBe('sides');
		expect(readParam(new URLSearchParams('hands=bogus'), 'hands')).toBeUndefined();
		expect(readParam(new URLSearchParams('othellodiscs=3d'), 'othellodiscs')).toBe('3d');
		expect(readParam(new URLSearchParams('othellodiscs=2d'), 'othellodiscs')).toBe('2d');
		expect(readParam(new URLSearchParams('othellodiscs=bad'), 'othellodiscs')).toBeUndefined();
		expect(readParam(new URLSearchParams('checkerspieces=3d'), 'checkerspieces')).toBe('3d');
		expect(readParam(new URLSearchParams('checkerspieces=bad'), 'checkerspieces')).toBeUndefined();
		expect(readParam(new URLSearchParams('gostones=3d'), 'gostones')).toBe('3d');
		expect(readParam(new URLSearchParams('gostones=bad'), 'gostones')).toBeUndefined();
	});

	it('lets a valid URL param win and falls back otherwise', () => {
		const resolved = resolveConfig(
			new URLSearchParams('game=xiangqi&lang=en&scheme=dark&level=0&theme=bad'),
			fallback
		);
		expect(resolved.game).toBe('xiangqi');
		expect(resolved.lang).toBe('en');
		expect(resolved.scheme).toBe('dark');
		expect(resolved.level).toBe(2);
		expect(resolved.theme).toBe('classic-wood');
		expect(resolveConfig(new URLSearchParams(''), fallback)).toEqual(fallback);
	});

	it('writes only values that differ from the fallback and keeps other params', () => {
		const next = writeConfig(
			new URLSearchParams('replay=abc&game=xiangqi'),
			{ game: 'chess', lang: 'en', flip: true, level: 2 },
			fallback
		);
		expect(next.get('game')).toBeNull();
		expect(next.get('lang')).toBe('en');
		expect(next.get('flip')).toBe('1');
		expect(next.get('level')).toBeNull();
		expect(next.get('replay')).toBe('abc');
	});

	it('clears config params but keeps unrelated ones', () => {
		const next = clearConfig(new URLSearchParams('game=xiangqi&lang=en&replay=abc'));
		expect(next.toString()).toBe('replay=abc');
		expect(withParams('/settings', next)).toBe('/settings?replay=abc');
		expect(withParams('/', new URLSearchParams())).toBe('/');
	});

	it('always writes the game param and can drop only that param', () => {
		const kept = setGameParam(new URLSearchParams('lang=en&scheme=dark'), 'chess');
		expect(kept.get('game')).toBe('chess');
		expect(kept.get('lang')).toBe('en');
		const dropped = dropGameParam(new URLSearchParams('game=xiangqi&lang=en'));
		expect(dropped.get('game')).toBeNull();
		expect(dropped.get('choose')).toBe('1');
		expect(dropped.get('lang')).toBe('en');
	});
});
