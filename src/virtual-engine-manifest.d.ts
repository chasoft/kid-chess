declare module 'virtual:engine-manifest' {
	/** Size and SHA-256 of every engine file, filled in at build time. */
	export const engineManifest: Record<string, { size: number; sha256: string }>;
}
