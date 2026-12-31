import { searchCheckers } from './draughts-search.js';

interface Request {
	id: number;
	fen: string;
	depth: number;
	timeMs: number;
	multiPV: number;
}

self.addEventListener('message', (event: MessageEvent<Request>) => {
	const { id, fen, depth, timeMs, multiPV } = event.data;
	try {
		const result = searchCheckers(fen, depth, timeMs, multiPV);
		self.postMessage({ id, result });
	} catch (err) {
		self.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
	}
});
