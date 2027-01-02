/**
 * Blob URL for an engine file, from an in-memory copy with the right MIME type.
 * A File read from OPFS is disk-backed; copying it first keeps Safari from failing to load it.
 */
export async function memoryUrl(
	file: Blob,
	type: 'text/javascript' | 'application/wasm' | 'application/gzip' | 'application/octet-stream'
): Promise<string> {
	const bytes = await file.arrayBuffer();
	return URL.createObjectURL(new Blob([bytes], { type }));
}
