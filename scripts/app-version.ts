import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

const TIME_ZONE = 'Asia/Ho_Chi_Minh';

function git(...args: string[]): string {
	return execFileSync('git', args, {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore']
	}).trim();
}

/** Installed version of an npm package. */
function installed(name: string): string {
	const file = new URL(`../node_modules/${name}/package.json`, import.meta.url);
	return (JSON.parse(readFileSync(file, 'utf8')) as { version: string }).version;
}

function commitInfo(monthStart: string) {
	try {
		if (git('rev-parse', '--is-shallow-repository') === 'true') {
			// Build hosts often clone only the latest commit, which would make every count 1.
			try {
				git('fetch', '--unshallow', '--filter=tree:0');
			} catch {
				console.warn('Commit history is incomplete: the count in the app version may be too low.');
			}
		}
		return {
			commitsThisMonth: Number(git('rev-list', '--count', '--since=' + monthStart, 'HEAD')),
			commit: git('rev-parse', 'HEAD'),
			commitSubject: git('log', '-1', '--format=%s'),
			committedAt: git('log', '-1', '--format=%cI')
		};
	} catch {
		return { commitsThisMonth: 0, commit: null, commitSubject: null, committedAt: null }; // not a git checkout
	}
}

/** Build details. `version` is `YYYY.MM.{commits that month}-HH:MM` at build time, UTC+7. */
export function buildInfo(now = new Date()) {
	const local = now.toLocaleString('sv-SE', { timeZone: TIME_ZONE }); // 2026-12-29 18:33:05
	const [date, time] = local.split(' ');
	const [year, month] = date.split('-');
	const { commitsThisMonth, ...commit } = commitInfo(`${year}-${month}-01T00:00:00+07:00`);
	return {
		name: 'aChess',
		version: `${year}.${month}.${commitsThisMonth}-${time.slice(0, 5)}`,
		builtAt: `${date}T${time}+07:00`,
		...commit,
		commitsThisMonth,
		engines: { stockfish: installed('stockfish'), pikafish: installed('pikafish-js') },
		source: 'https://github.com/chasoft/kid-chess',
		notes: releaseNotes()
	};
}

/** Kid-friendly highlights shown in the update popover of the version that ships them. */
function releaseNotes(): { icon: string; en: string; vi: string }[] {
	const file = new URL('../release-notes.json', import.meta.url);
	return JSON.parse(readFileSync(file, 'utf8')) as { icon: string; en: string; vi: string }[];
}

/** Writes `/version.json`. */
export function versionFile(info: ReturnType<typeof buildInfo>): Plugin {
	return {
		name: 'version-file',
		applyToEnvironment: (env) => env.name === 'client',
		generateBundle() {
			this.emitFile({
				type: 'asset',
				fileName: 'version.json',
				source: JSON.stringify(info, null, '\t') + '\n'
			});
		}
	};
}
