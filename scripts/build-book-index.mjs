#!/usr/bin/env node
// Write the library search index and game counts from static/books.
import { readFile, writeFile } from 'node:fs/promises';
import { runnerImport } from 'vite';

const DIR = 'static/books/';
const load = async (path) => (await runnerImport(path, { logLevel: 'error' })).module;
const { parseCatalog } = await load('/src/lib/library/catalog.ts');
const { listBook } = await load('/src/lib/library/parse.ts');

const books = parseCatalog(JSON.parse(await readFile(DIR + 'catalog.json', 'utf8')));
const counts = {};
const index = { chess: {}, xiangqi: {} };
for (const book of books) {
	try {
		const games = listBook(book.game, new Uint8Array(await readFile(DIR + book.file)));
		counts[book.id] = games.length;
		index[book.game][book.id] = games.map((g) => [g.title, g.red, g.black, g.result, g.event]);
	} catch (e) {
		console.warn(`book index: skipped ${book.file} (${e.code ?? e.message})`);
	}
}
await writeFile(DIR + 'counts.json', JSON.stringify(counts));
for (const [game, data] of Object.entries(index))
	await writeFile(`${DIR}index-${game}.json`, JSON.stringify(data));
console.log(`book index: ${books.length} books`);
