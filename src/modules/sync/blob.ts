/** Pure rules of the file copy between plant and head office. */
export const BLOB_SOURCES = ['files', 'evidence_images', 'generated_documents'] as const;
export type BlobSource = (typeof BLOB_SOURCES)[number];
export const isBlobSource = (v: string): v is BlobSource => (BLOB_SOURCES as readonly string[]).includes(v);

/** Small enough for a serverless body and for a slow link to finish within the request timeout. */
export const CHUNK_BYTES = 1_000_000;
export const MAX_FILE_BYTES = 100_000_000;
export const MAX_PARTS = Math.ceil(MAX_FILE_BYTES / CHUNK_BYTES);

export const chunkCount = (size: number) => Math.max(1, Math.ceil(size / CHUNK_BYTES));
export const chunkOf = (body: Uint8Array, index: number) => body.subarray(index * CHUNK_BYTES, (index + 1) * CHUNK_BYTES);
/** The hash is part of the path, so parts of different contents never mix. */
export const partKey = (source: BlobSource, id: string, sha256: string, index: number) => `sync-parts/${source}/${id}/${sha256}/${index}.part`;
export const chunkSignText = (source: string, id: string, index: number, count: number) => `blob:${source}:${id}:${index}:${count}`;
export const statusSignText = (source: string, id: string, count: number) => `blobstat:${source}:${id}:${count}`;

/** How long to wait after a chunk so that the average stays under the limit (KB per second, 0 = no limit). */
export function throttleMs(bytes: number, kbPerSecond: number, elapsedMs: number): number {
  return kbPerSecond > 0 ? Math.max(0, Math.round(bytes / kbPerSecond) - elapsedMs) : 0;
}
