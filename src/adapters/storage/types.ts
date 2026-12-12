export interface Storage {
  put(object: { key: string; body: Uint8Array; contentType: string; sha256?: string }): Promise<{ sha256: string; size: number }>;
  get(key: string): Promise<Uint8Array>;
  getStream(key: string, range?: { start: number; end: number }): Promise<NodeJS.ReadableStream>;
  exists(key: string): Promise<boolean>;
  delete(key: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
  publicUrl?(key: string): string;
}
