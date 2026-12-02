import { supabaseServer } from '@/lib/supabaseServer';

export interface CloudHomeworkItem {
  id: string;
  title: string;
  description?: string;
  batch: string;
  studentCode?: string; // 'ALL' or specific e.g. 'FA-STU-107'
  studentName?: string;
  dueDate: string;
  assignedBy: string;
  createdAt: string;
  completedByCodes: string[];
}

const STORAGE_BUCKET = 'study-materials';
const HOMEWORK_PATH = 'system/fuzion-homework-sync.json';

const globalForHw = globalThis as typeof globalThis & {
  __fuzionHomeworkCache?: CloudHomeworkItem[];
  __fuzionHomeworkLock?: Promise<void>;
};

async function withHomeworkLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = globalForHw.__fuzionHomeworkLock ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  globalForHw.__fuzionHomeworkLock = prev.then(() => next);
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

export async function getCloudHomeworks(): Promise<CloudHomeworkItem[]> {
  try {
    const bucket = supabaseServer.storage.from(STORAGE_BUCKET);
    const { data: blob, error } = await bucket.download(HOMEWORK_PATH);
    if (!error && blob) {
      const parsed = JSON.parse(await blob.text()) as { homeworks?: CloudHomeworkItem[] };
      if (Array.isArray(parsed.homeworks)) {
        globalForHw.__fuzionHomeworkCache = parsed.homeworks;
        return parsed.homeworks;
      }
    }

    const { data: listData, error: listError } = await bucket.list('system', {
      search: 'fuzion-homework-sync.json',
    });
    if (!listError) {
      const exists = (listData || []).some((item) => item.name === 'fuzion-homework-sync.json');
      if (!exists) {
        globalForHw.__fuzionHomeworkCache = [];
        return [];
      }
    }
  } catch {
    // Fallback to in-process cache on transient error
  }

  return globalForHw.__fuzionHomeworkCache || [];
}

async function saveCloudHomeworks(homeworks: CloudHomeworkItem[]): Promise<boolean> {
  globalForHw.__fuzionHomeworkCache = homeworks;
  try {
    const body = Buffer.from(JSON.stringify({ homeworks }, null, 2), 'utf8');
    const { error } = await supabaseServer.storage
      .from(STORAGE_BUCKET)
      .upload(HOMEWORK_PATH, body, {
        contentType: 'application/json',
        upsert: true,
        cacheControl: '0',
      });
    return !error;
  } catch {
    return false;
  }
}

export async function createCloudHomework(
  item: CloudHomeworkItem
): Promise<{ homeworks: CloudHomeworkItem[]; saved: boolean }> {
  return withHomeworkLock(async () => {
    const current = await getCloudHomeworks();
    const updated = [item, ...current];
    const saved = await saveCloudHomeworks(updated);
    return { homeworks: updated, saved };
  });
}

export async function toggleCloudHomeworkCompletion(params: {
  id: string;
  studentKey: string;
  completed?: boolean;
}): Promise<{ item: CloudHomeworkItem | null; homeworks: CloudHomeworkItem[] }> {
  return withHomeworkLock(async () => {
    const current = await getCloudHomeworks();
    const cleanKey = params.studentKey.trim().toUpperCase();
    let updatedItem: CloudHomeworkItem | null = null;

    const updated = current.map((hw) => {
      if (hw.id !== params.id) return hw;
      const existingSet = new Set(
        (hw.completedByCodes || []).map((k) => k.trim().toUpperCase()).filter(Boolean)
      );
      const nextCompleted =
        typeof params.completed === 'boolean' ? params.completed : !existingSet.has(cleanKey);

      if (nextCompleted) {
        existingSet.add(cleanKey);
      } else {
        existingSet.delete(cleanKey);
      }

      updatedItem = {
        ...hw,
        completedByCodes: Array.from(existingSet),
      };
      return updatedItem;
    });

    if (updatedItem) {
      await saveCloudHomeworks(updated);
    }
    return { item: updatedItem, homeworks: updated };
  });
}

export async function deleteCloudHomework(
  id: string
): Promise<{ homeworks: CloudHomeworkItem[]; deleted: boolean }> {
  return withHomeworkLock(async () => {
    const current = await getCloudHomeworks();
    const remaining = current.filter((hw) => hw.id !== id);
    const deleted = remaining.length !== current.length;
    if (deleted) {
      await saveCloudHomeworks(remaining);
    }
    return { homeworks: remaining, deleted };
  });
}
