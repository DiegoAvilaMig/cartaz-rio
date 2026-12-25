import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { CulturalEvent, SyncMetadata, SyncRunHistoryEntry } from '@/types/event';

export interface SyncCacheFile {
  events: CulturalEvent[];
  meta: SyncMetadata;
}

const TMP_SYNC_CACHE_PATH = path.join('/tmp', 'cartaz-rio-synced-cache.json');
const TMP_CUSTOM_EVENTS_PATH = path.join('/tmp', 'cartaz-rio-custom-events.json');
const TMP_SYNC_HISTORY_PATH = path.join('/tmp', 'cartaz-rio-sync-history.json');
const TMP_SALIC_INDEX_PATH = path.join('/tmp', 'cartaz-rio-salic-index.json');

const MAX_HISTORY_ENTRIES = 30;

export function getDataDir(): string {
  return (
    process.env.DATA_DIR ||
    process.env.RAILWAY_VOLUME_MOUNT_PATH ||
    path.join(process.cwd(), 'data')
  );
}

function getSyncCachePath(): string {
  return path.join(getDataDir(), 'synced-cache.json');
}

function getCustomEventsPath(): string {
  return path.join(getDataDir(), 'custom-events.json');
}

function getSyncHistoryPath(): string {
  return path.join(getDataDir(), 'sync-history.json');
}

function getSalicIndexPath(): string {
  return path.join(getDataDir(), 'salic-index-cache.json');
}

export function getStorageInfo(): { dataDir: string; persistentVolume: boolean } {
  return {
    dataDir: getDataDir(),
    persistentVolume: Boolean(process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.DATA_DIR),
  };
}

// Cache em memória por instância como fallback
let memorySyncCache: SyncCacheFile | null = null;
let memoryCustomEvents: CulturalEvent[] | null = null;
let memorySyncHistory: SyncRunHistoryEntry[] | null = null;

function isReadOnlyFsError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as NodeJS.ErrnoException).code;
  return code === 'EROFS' || code === 'EACCES' || code === 'EPERM';
}

async function readJsonFile<T>(primaryPath: string, fallbackPath: string): Promise<T | null> {
  try {
    const raw = await readFile(primaryPath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    try {
      const raw = await readFile(fallbackPath, 'utf-8');
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
}

async function writeJsonFile<T>(
  primaryPath: string,
  fallbackPath: string,
  data: T,
): Promise<boolean> {
  const payload = JSON.stringify(data, null, 2);
  try {
    await mkdir(path.dirname(primaryPath), { recursive: true });
    await writeFile(primaryPath, payload, 'utf-8');
    return true;
  } catch (error) {
    if (isReadOnlyFsError(error)) {
      try {
        await writeFile(fallbackPath, payload, 'utf-8');
        return false;
      } catch {
        return false;
      }
    }
    return false;
  }
}

export async function readSyncCache(): Promise<SyncCacheFile | null> {
  const fromDisk = await readJsonFile<SyncCacheFile>(getSyncCachePath(), TMP_SYNC_CACHE_PATH);
  if (fromDisk) {
    memorySyncCache = fromDisk;
    return fromDisk;
  }
  return memorySyncCache;
}

export async function writeSyncCache(cache: SyncCacheFile): Promise<boolean> {
  memorySyncCache = cache;
  return writeJsonFile(getSyncCachePath(), TMP_SYNC_CACHE_PATH, cache);
}

export async function readSyncHistory(): Promise<SyncRunHistoryEntry[]> {
  const fromDisk = await readJsonFile<SyncRunHistoryEntry[]>(
    getSyncHistoryPath(),
    TMP_SYNC_HISTORY_PATH,
  );
  if (Array.isArray(fromDisk)) {
    memorySyncHistory = fromDisk;
    return fromDisk;
  }
  return memorySyncHistory ?? [];
}

export async function appendSyncHistory(
  entry: SyncRunHistoryEntry,
): Promise<SyncRunHistoryEntry[]> {
  const current = await readSyncHistory();
  const next = [entry, ...current].slice(0, MAX_HISTORY_ENTRIES);
  memorySyncHistory = next;
  await writeJsonFile(getSyncHistoryPath(), TMP_SYNC_HISTORY_PATH, next);
  return next;
}

export async function readCustomEvents(): Promise<CulturalEvent[]> {
  const fromDisk = await readJsonFile<CulturalEvent[]>(
    getCustomEventsPath(),
    TMP_CUSTOM_EVENTS_PATH,
  );
  if (Array.isArray(fromDisk)) {
    memoryCustomEvents = fromDisk;
    return fromDisk;
  }
  return memoryCustomEvents ?? [];
}

export async function writeCustomEvents(events: CulturalEvent[]): Promise<boolean> {
  memoryCustomEvents = events;
  return writeJsonFile(getCustomEventsPath(), TMP_CUSTOM_EVENTS_PATH, events);
}

export interface PersistedSalicIndex {
  exportedAt: string;
  entries: unknown[];
}

export async function readSalicIndexCache(): Promise<PersistedSalicIndex | null> {
  return readJsonFile<PersistedSalicIndex>(getSalicIndexPath(), TMP_SALIC_INDEX_PATH);
}

export async function writeSalicIndexCache(data: PersistedSalicIndex): Promise<boolean> {
  return writeJsonFile(getSalicIndexPath(), TMP_SALIC_INDEX_PATH, data);
}
