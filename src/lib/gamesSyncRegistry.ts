import { supabaseServer } from '@/lib/supabaseServer';

export interface SyncedGameRecord {
  id: string;
  title: string;
  category: string;
  cefrLevel: string;
  description: string;
  questionsCount: number;
  xpReward: number;
  filePath: string;
  isCustom?: boolean;
  isPopular?: boolean;
}

export interface CloudGamesPayload {
  games: SyncedGameRecord[];
  deletedIds: string[];
}

const STORAGE_BUCKET = 'study-materials';
const GAMES_SYNC_PATH = 'system/fuzion-games-sync.json';

const globalForGames = globalThis as typeof globalThis & {
  __fuzionGamesCache?: CloudGamesPayload;
  __fuzionGamesLock?: Promise<void>;
};

async function withGamesLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = globalForGames.__fuzionGamesLock ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  globalForGames.__fuzionGamesLock = prev.then(() => next);
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

export async function getCloudGamesRegistry(): Promise<CloudGamesPayload> {
  try {
    const bucket = supabaseServer.storage.from(STORAGE_BUCKET);
    const { data: blob, error } = await bucket.download(GAMES_SYNC_PATH);
    if (!error && blob) {
      const parsed = JSON.parse(await blob.text()) as Partial<CloudGamesPayload>;
      const payload: CloudGamesPayload = {
        games: Array.isArray(parsed.games) ? parsed.games : [],
        deletedIds: Array.isArray(parsed.deletedIds) ? parsed.deletedIds : [],
      };
      globalForGames.__fuzionGamesCache = payload;
      return payload;
    }

    const { data: listData, error: listError } = await bucket.list('system', {
      search: 'fuzion-games-sync.json',
    });
    if (!listError) {
      const exists = (listData || []).some((item) => item.name === 'fuzion-games-sync.json');
      if (!exists) {
        const empty: CloudGamesPayload = { games: [], deletedIds: [] };
        globalForGames.__fuzionGamesCache = empty;
        return empty;
      }
    }
  } catch {
    // Fallback to in-process cache
  }

  return globalForGames.__fuzionGamesCache || { games: [], deletedIds: [] };
}

async function saveCloudGamesRegistry(payload: CloudGamesPayload): Promise<boolean> {
  const deletedSet = new Set(payload.deletedIds.map((id) => id.trim()).filter(Boolean));
  const cleanPayload: CloudGamesPayload = {
    games: payload.games.filter((g) => !deletedSet.has(g.id)),
    deletedIds: Array.from(deletedSet),
  };
  globalForGames.__fuzionGamesCache = cleanPayload;

  try {
    const body = Buffer.from(JSON.stringify(cleanPayload, null, 2), 'utf8');
    const { error } = await supabaseServer.storage
      .from(STORAGE_BUCKET)
      .upload(GAMES_SYNC_PATH, body, {
        contentType: 'application/json',
        upsert: true,
        cacheControl: '0',
      });
    return !error;
  } catch {
    return false;
  }
}

export async function upsertCloudGame(
  game: SyncedGameRecord
): Promise<CloudGamesPayload> {
  return withGamesLock(async () => {
    const current = await getCloudGamesRegistry();
    const deletedIds = current.deletedIds.filter((id) => id !== game.id);
    const exists = current.games.some((g) => g.id === game.id);
    const games = exists
      ? current.games.map((g) => (g.id === game.id ? { ...g, ...game } : g))
      : [game, ...current.games];
    const next = { games, deletedIds };
    await saveCloudGamesRegistry(next);
    return next;
  });
}

export async function deleteCloudGame(id: string): Promise<CloudGamesPayload> {
  return withGamesLock(async () => {
    const current = await getCloudGamesRegistry();
    const deletedIds = Array.from(new Set([...current.deletedIds, id]));
    const games = current.games.filter((g) => g.id !== id);
    const next = { games, deletedIds };
    await saveCloudGamesRegistry(next);
    return next;
  });
}
