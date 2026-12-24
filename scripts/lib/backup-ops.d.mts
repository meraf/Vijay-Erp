export const BACKUP_NAME: RegExp;
export const SETTING_KEYS: { keepDaily: string; keepWeekly: string; keepMonthly: string; offsite: string };

export class BackupError extends Error {
  code: string;
  params: Record<string, unknown>;
  status: number;
  constructor(code: string, params?: Record<string, unknown>, status?: number, cause?: unknown);
}

export interface BackupConfig {
  missing: string[];
  databaseUrl: string | undefined;
  passphrase: string | undefined;
  storageDir: string;
  backupDir: string;
  keep: { daily: number; weekly: number; monthly: number };
  offsite: null | { bucket: string; prefix: string; endpoint?: string; region: string; accessKeyId?: string; secretAccessKey?: string; forcePathStyle: boolean };
  offsiteEnabled: boolean;
}
export interface BackupItem {
  name: string;
  size: number;
  createdAt: string;
  verifiedAt: string | null;
  damaged: boolean;
  offsite: 'uploaded' | 'failed' | null;
}
export interface BackupStatus { at: string; ok: boolean; name?: string; code?: string; offsiteFailed?: number }
export interface OffsiteClient {
  put(name: string, path: string): Promise<void>;
  size(name: string): Promise<number>;
  list(): Promise<string[]>;
  remove(name: string): Promise<void>;
}
type Release = () => Promise<void>;

export function backupConfig(env?: Record<string, string | undefined>, stored?: Record<string, unknown>): BackupConfig;
export function readStoredSettings(databaseUrl: string): Promise<Record<string, unknown>>;
export function isRunning(dir: string): Promise<boolean>;
export function acquireLock(dir: string): Promise<Release>;
export function inspectBackup(file: string, passphrase: string): Promise<{ files: number }>;
export function listBackups(dir: string): Promise<BackupItem[]>;
export function readStatus(dir: string): Promise<BackupStatus | null>;
export function applyRetention(dir: string, keep: BackupConfig['keep'], newest?: string): Promise<{ removed: string[]; kept: number }>;
export function offsiteClient(config: NonNullable<BackupConfig['offsite']>): Promise<OffsiteClient>;
export function syncOffsite(config: BackupConfig, client: OffsiteClient, log?: (line: string) => void): Promise<{ uploaded: number; failed: number }>;
export function createBackup(config: BackupConfig, options?: { release?: Release; log?: (line: string) => void; client?: OffsiteClient }): Promise<{ name: string; path: string; removed: string[]; offsite: { uploaded: number; failed: number } }>;
export function verifyBackup(config: BackupConfig, name: string, options?: { release?: Release }): Promise<{ name: string }>;
