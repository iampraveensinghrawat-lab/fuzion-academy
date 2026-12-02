import { supabaseServer } from '@/lib/supabaseServer';

/**
 * Shared server-side registry for cross-route synchronization
 * between /api/students and /api/users.
 *
 * Persists { users, deletedKeys } in Supabase Storage
 * (`study-materials` bucket -> `system/fuzion-users-sync.json`)
 * when SQL tables (`students`, `user_accounts`) are absent (PGRST205).
 * Keeps `globalThis` only as an in-process cache when storage is unreachable.
 */

export interface FeePaymentRecord {
  id: string;
  title: string;
  amount: string;
  date: string;
  method?: string;
  status: 'Paid' | 'Unpaid';
}

export interface SyncedUserRecord {
  id: string;
  name: string;
  email: string;
  mobile?: string;
  phone?: string;
  role: 'student' | 'teacher' | 'parent' | 'admin';
  status: string;
  studentCode?: string;
  batch?: string;
  cefrLevel?: string;
  course?: string;
  xp?: number;
  level?: number;
  streak?: number;
  attendanceRate?: number;
  attendance?: number;
  testMarks?: string;
  remarks?: string;
  feeStatus?: 'Paid' | 'Unpaid' | 'Partial';
  feeHistory?: FeePaymentRecord[];
  qualification?: string;
  experienceYears?: string;
  specialisation?: string;
  invitationCodeUsed?: string;
  relationship?: string;
  linkedStudentCodes?: string[];
  passwordHash?: string;
  createdDate?: string;
}

export interface StoredResetToken {
  tokenHash: string;
  email: string;
  role: SyncedUserRecord['role'];
  expiresAt: number;
}

export interface CloudSyncPayload {
  users: SyncedUserRecord[];
  deletedKeys: string[];
}

const STORAGE_BUCKET = 'study-materials';
const STORAGE_PATH = 'system/fuzion-users-sync.json';
const RESET_TOKENS_PATH = 'system/fuzion-reset-tokens.json';

export function sanitizeUserRecord<T extends SyncedUserRecord>(
  user: T
): Omit<T, 'passwordHash'> {
  const { passwordHash: _omitted, ...safeUser } = user;
  return safeUser;
}

const INITIAL_SEED_USERS: SyncedUserRecord[] = [
  {
    id: 'usr-student-rahul',
    name: 'Rahul Sharma',
    email: 'student@fuzion.com',
    mobile: '9876543210',
    phone: '+91 98765 43210',
    role: 'student',
    status: 'active',
    studentCode: 'FA-STU-101',
    cefrLevel: 'B1 Intermediate',
    course: 'Spoken English & Communication Skills',
    batch: 'B1-Evening',
    xp: 420,
    level: 4,
    streak: 7,
    attendanceRate: 92,
    attendance: 92,
    testMarks: '88/100',
    remarks:
      'Outstanding fluency and vocabulary usage during roleplay drills. Needs slight focus on past continuous tenses.',
    createdDate: '15 Jan 2026',
  },
  {
    id: 'usr-student-priya',
    name: 'Priya Singh',
    email: 'priya@fuzion.com',
    mobile: '9876543211',
    role: 'student',
    status: 'active',
    studentCode: 'FA-STU-102',
    cefrLevel: 'B2 Upper Intermediate',
    course: 'IELTS Preparation Masterclass',
    batch: 'B1-Evening',
    xp: 680,
    level: 5,
    streak: 12,
    attendanceRate: 96,
    attendance: 96,
    testMarks: '94/100',
    remarks:
      'Consistently top performer in grammar and sentence construction. Exceptional confidence in public speaking.',
    createdDate: '18 Jan 2026',
  },
  {
    id: 'usr-teacher-praveen',
    name: 'Praveen Singh Rawat',
    email: 'teacher@fuzion.com',
    mobile: '9582774387',
    role: 'teacher',
    status: 'active',
    qualification: 'M.A. English Literature, CELTA Certified',
    experienceYears: '10+ Years',
    specialisation: 'Spoken English, IELTS & Soft Skills',
    createdDate: '01 Jan 2026',
  },
  {
    id: 'usr-teacher-pending-vikram',
    name: 'Vikram Malhotra',
    email: 'vikram.teacher@fuzion.com',
    mobile: '9812345678',
    role: 'teacher',
    status: 'pending_approval',
    qualification: 'M.A. English, B.Ed',
    experienceYears: '4 Years',
    specialisation: 'Interview Preparation & Corporate Soft Skills',
    invitationCodeUsed: 'FA-TEACH-2026',
    createdDate: '02 Nov 2026',
  },
  {
    id: 'usr-admin-super',
    name: 'Super Administrator',
    email: 'admin@fuzion.com',
    mobile: '9582774387',
    role: 'admin',
    status: 'active',
    createdDate: '01 Jan 2026',
  },
  {
    id: 'usr-parent-sunita',
    name: 'Sunita Sharma',
    email: 'parent@fuzion.com',
    mobile: '9876500001',
    role: 'parent',
    status: 'active',
    relationship: 'Mother',
    linkedStudentCodes: ['FA-STU-101'],
    createdDate: '20 Jan 2026',
  },
  {
    id: 'std-3',
    name: 'Aman Verma',
    email: 'aman.verma@example.com',
    role: 'student',
    status: 'active',
    studentCode: 'FA-STU-103',
    batch: 'A2-Morning',
    attendance: 85,
    attendanceRate: 85,
    testMarks: '76/100',
    xp: 310,
    cefrLevel: 'A2 Elementary',
    remarks:
      'Needs regular practice on prepositions and past tense verb endings. Pronunciation is progressing nicely.',
  },
  {
    id: 'std-4',
    name: 'Neha Gupta',
    email: 'neha.gupta@example.com',
    role: 'student',
    status: 'active',
    studentCode: 'FA-STU-104',
    batch: 'B2-Advanced',
    attendance: 98,
    attendanceRate: 98,
    testMarks: '95/100',
    xp: 850,
    cefrLevel: 'C1 Advanced',
    remarks:
      'Exceptional public speaking and debate skills. Ready for advanced corporate presentation scenarios.',
  },
  {
    id: 'std-5',
    name: 'Deepak Kumar',
    email: 'deepak.kumar@example.com',
    role: 'student',
    status: 'active',
    studentCode: 'FA-STU-105',
    batch: 'A2-Morning',
    attendance: 88,
    attendanceRate: 88,
    testMarks: '80/100',
    xp: 290,
    cefrLevel: 'A2 Elementary',
    remarks:
      'Shows great enthusiasm during interactive games. Recommend daily speaking wheel practice.',
  },
  {
    id: 'std-6',
    name: 'Simran Kaur',
    email: 'simran.kaur@example.com',
    role: 'student',
    status: 'active',
    studentCode: 'FA-STU-106',
    batch: 'IELTS-Batch',
    attendance: 94,
    attendanceRate: 94,
    testMarks: '91/100',
    xp: 720,
    cefrLevel: 'B2 Upper Intermediate',
    remarks:
      'Excellent grasp of phrasal verbs and academic idioms. Band score progression is on target for 7.5+.',
  },
];

const globalForSync = globalThis as unknown as {
  __fuzionUsers?: SyncedUserRecord[];
  __fuzionDeletedKeys?: Set<string>;
  __fuzionLock?: Promise<void>;
};

if (!globalForSync.__fuzionUsers) {
  globalForSync.__fuzionUsers = [];
}
if (!globalForSync.__fuzionDeletedKeys) {
  globalForSync.__fuzionDeletedKeys = new Set<string>();
}

export const memoryUsersRegistry = globalForSync.__fuzionUsers;
export const deletedUserKeysRegistry = globalForSync.__fuzionDeletedKeys;

function syncMemoryCache(users: SyncedUserRecord[], deletedKeys: string[]) {
  memoryUsersRegistry.splice(0, memoryUsersRegistry.length, ...users);
  deletedUserKeysRegistry.clear();
  for (const k of deletedKeys) {
    if (k) deletedUserKeysRegistry.add(k);
  }
}

function normalizeUserRecord(user: SyncedUserRecord): SyncedUserRecord {
  return {
    ...user,
    email: user.email.trim().toLowerCase(),
  };
}

function filterDeleted(users: SyncedUserRecord[], deletedSet: Set<string>): SyncedUserRecord[] {
  const seenEmails = new Set<string>();
  const result: SyncedUserRecord[] = [];
  for (const raw of users) {
    if (!raw || !raw.email) continue;
    const u = normalizeUserRecord(raw);
    if (deletedSet.has(u.id) || deletedSet.has(u.email)) continue;
    if (seenEmails.has(u.email)) continue;
    seenEmails.add(u.email);
    result.push(u);
  }
  return result;
}

async function withRegistryLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = globalForSync.__fuzionLock ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  globalForSync.__fuzionLock = prev.then(() => next);
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

async function readFromStorage(): Promise<
  { status: 'found'; data: CloudSyncPayload } | { status: 'missing' } | { status: 'error' }
> {
  try {
    const bucket = supabaseServer.storage.from(STORAGE_BUCKET);

    // Always prefer authenticated service-role download() to bypass public CDN staleness
    const { data: blob, error: dlError } = await bucket.download(STORAGE_PATH);
    if (!dlError && blob) {
      const text = await blob.text();
      const parsed = JSON.parse(text) as Partial<CloudSyncPayload>;
      if (parsed && Array.isArray(parsed.users)) {
        return {
          status: 'found',
          data: {
            users: parsed.users,
            deletedKeys: Array.isArray(parsed.deletedKeys) ? parsed.deletedKeys : [],
          },
        };
      }
    }

    // Distinguish missing object vs unreachable storage
    const { data: listData, error: listError } = await bucket.list('system', {
      search: 'fuzion-users-sync.json',
    });
    if (!listError) {
      const exists = (listData || []).some((item) => item.name === 'fuzion-users-sync.json');
      if (!exists) {
        return { status: 'missing' };
      }
    }

    // Fallback to cache-busted public URL if download() failed transiently
    const { data: publicUrlData } = bucket.getPublicUrl(STORAGE_PATH);
    const cacheBustedUrl = `${publicUrlData.publicUrl}?t=${Date.now()}`;
    const res = await fetch(cacheBustedUrl, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate' },
    });

    if (res.ok) {
      const parsed = (await res.json()) as Partial<CloudSyncPayload>;
      if (parsed && Array.isArray(parsed.users)) {
        return {
          status: 'found',
          data: {
            users: parsed.users,
            deletedKeys: Array.isArray(parsed.deletedKeys) ? parsed.deletedKeys : [],
          },
        };
      }
    }

    return { status: 'error' };
  } catch {
    return { status: 'error' };
  }
}

export async function saveCloudRegistry(
  users: SyncedUserRecord[],
  deletedKeys: string[]
): Promise<boolean> {
  const deletedSet = new Set(deletedKeys.map((k) => k.trim()).filter(Boolean));
  const cleanUsers = filterDeleted(users, deletedSet);
  const cleanDeleted = Array.from(deletedSet);

  syncMemoryCache(cleanUsers, cleanDeleted);

  try {
    const payload: CloudSyncPayload = {
      users: cleanUsers,
      deletedKeys: cleanDeleted,
    };
    const body = Buffer.from(JSON.stringify(payload, null, 2), 'utf8');
    const { error } = await supabaseServer.storage
      .from(STORAGE_BUCKET)
      .upload(STORAGE_PATH, body, {
        contentType: 'application/json',
        upsert: true,
        cacheControl: '0',
      });
    return !error;
  } catch {
    return false;
  }
}

export function allocateUniqueStudentCode(
  users: SyncedUserRecord[],
  preferredCode?: string,
  excludeUserIdOrEmail?: string
): string {
  const used = new Set<string>(['FA-STU-101', 'FA-STU-102']);
  let maxSeq = 106;

  for (const u of users) {
    if (
      excludeUserIdOrEmail &&
      (u.id === excludeUserIdOrEmail || u.email.toLowerCase() === excludeUserIdOrEmail.toLowerCase())
    ) {
      continue;
    }
    const code = u.studentCode?.trim().toUpperCase();
    if (code) {
      used.add(code);
      const m = code.match(/^FA-STU-(\d+)$/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxSeq && n < 90000) maxSeq = n;
      }
    }
  }

  const cleanPreferred = preferredCode?.trim().toUpperCase();
  if (cleanPreferred && /^FA-STU-\d+$/.test(cleanPreferred) && !used.has(cleanPreferred)) {
    return cleanPreferred;
  }

  let candidate = maxSeq + 1;
  while (used.has(`FA-STU-${candidate}`)) {
    candidate++;
  }
  return `FA-STU-${candidate}`;
}

function ensureUniqueStudentCodes(users: SyncedUserRecord[]): {
  users: SyncedUserRecord[];
  changed: boolean;
} {
  const seenCodes = new Set<string>();
  let changed = false;

  // Reserve primary seed codes first
  const rahul = users.find((u) => u.email.toLowerCase() === 'student@fuzion.com');
  if (rahul) {
    if (rahul.studentCode !== 'FA-STU-101') {
      rahul.studentCode = 'FA-STU-101';
      changed = true;
    }
    seenCodes.add('FA-STU-101');
  }
  const priya = users.find((u) => u.email.toLowerCase() === 'priya@fuzion.com');
  if (priya) {
    if (priya.studentCode !== 'FA-STU-102') {
      priya.studentCode = 'FA-STU-102';
      changed = true;
    }
    seenCodes.add('FA-STU-102');
  }

  const normalized = users.map((u) => {
    if (u.role !== 'student') return u;
    const emailLower = u.email.toLowerCase();
    if (emailLower === 'student@fuzion.com' || emailLower === 'priya@fuzion.com') {
      return u;
    }

    const existingCode = u.studentCode?.trim().toUpperCase();
    if (existingCode && !seenCodes.has(existingCode)) {
      seenCodes.add(existingCode);
      if (u.studentCode !== existingCode) {
        changed = true;
        return { ...u, studentCode: existingCode };
      }
      return u;
    }

    // Missing or colliding code -> assign a strictly unique one
    const nextCode = allocateUniqueStudentCode(users, undefined, u.id);
    while (seenCodes.has(nextCode)) {
      // ensure uniqueness against already allocated ones in this pass
      const num = parseInt(nextCode.replace('FA-STU-', ''), 10) || 107;
      let bump = num + 1;
      while (seenCodes.has(`FA-STU-${bump}`)) bump++;
      seenCodes.add(`FA-STU-${bump}`);
      changed = true;
      return { ...u, studentCode: `FA-STU-${bump}` };
    }
    seenCodes.add(nextCode);
    changed = true;
    return { ...u, studentCode: nextCode };
  });

  return { users: normalized, changed };
}

export async function getCloudRegistry(): Promise<CloudSyncPayload & { fromCloud: boolean }> {
  const readResult = await readFromStorage();

  if (readResult.status === 'found') {
    const deletedSet = new Set(readResult.data.deletedKeys.map((k) => k.trim()).filter(Boolean));
    const filtered = filterDeleted(readResult.data.users, deletedSet);
    const { users: cleanUsers, changed } = ensureUniqueStudentCodes(filtered);
    const cleanDeleted = Array.from(deletedSet);
    syncMemoryCache(cleanUsers, cleanDeleted);
    if (changed) {
      await saveCloudRegistry(cleanUsers, cleanDeleted);
    }
    return { users: cleanUsers, deletedKeys: cleanDeleted, fromCloud: true };
  }

  if (readResult.status === 'missing') {
    // Cloud JSON does not exist yet: seed initial accounts + students once,
    // respecting any keys already in deletedUserKeysRegistry.
    const deletedSet = new Set(deletedUserKeysRegistry);
    const seeded = filterDeleted(INITIAL_SEED_USERS, deletedSet);
    const deletedArr = Array.from(deletedSet);
    await saveCloudRegistry(seeded, deletedArr);
    return { users: seeded, deletedKeys: deletedArr, fromCloud: true };
  }

  // Storage unreachable: fall back to in-process cache (seeded if empty)
  if (memoryUsersRegistry.length === 0 && deletedUserKeysRegistry.size === 0) {
    const seeded = filterDeleted(INITIAL_SEED_USERS, deletedUserKeysRegistry);
    syncMemoryCache(seeded, []);
  }
  return {
    users: [...memoryUsersRegistry],
    deletedKeys: Array.from(deletedUserKeysRegistry),
    fromCloud: false,
  };
}

export async function upsertCloudUser(
  user: SyncedUserRecord
): Promise<{ user: SyncedUserRecord; users: SyncedUserRecord[]; deletedKeys: string[] }> {
  return withRegistryLock(async () => {
    const current = await getCloudRegistry();
    const emailLower = user.email.trim().toLowerCase();
    const deletedSet = new Set(current.deletedKeys);
    deletedSet.delete(user.id);
    deletedSet.delete(emailLower);

    const users = [...current.users];
    const idx = users.findIndex(
      (u) => u.email.toLowerCase() === emailLower || u.id === user.id
    );

    const existingUser = idx >= 0 ? users[idx] : null;
    const baseUser: SyncedUserRecord = existingUser
      ? {
          ...existingUser,
          ...user,
          email: emailLower,
          passwordHash: user.passwordHash ?? existingUser.passwordHash,
        }
      : { ...user, email: emailLower };

    if (baseUser.role === 'student') {
      baseUser.studentCode = allocateUniqueStudentCode(
        users,
        existingUser?.studentCode || baseUser.studentCode,
        baseUser.id
      );
    }

    const savedUser: SyncedUserRecord = baseUser;

    if (idx >= 0) {
      users[idx] = savedUser;
    } else {
      users.unshift(savedUser);
    }

    const deletedKeys = Array.from(deletedSet);
    await saveCloudRegistry(users, deletedKeys);
    return { user: savedUser, users, deletedKeys };
  });
}

export async function patchCloudUser(
  match: { id?: string; email?: string },
  updates: Partial<SyncedUserRecord>
): Promise<{ user: SyncedUserRecord | null; users: SyncedUserRecord[]; deletedKeys: string[] }> {
  return withRegistryLock(async () => {
    const current = await getCloudRegistry();
    const cleanId = match.id?.trim();
    const cleanEmail = match.email?.trim().toLowerCase();

    const users = [...current.users];
    const idx = users.findIndex(
      (u) => (cleanId && u.id === cleanId) || (cleanEmail && u.email.toLowerCase() === cleanEmail)
    );

    if (idx < 0) {
      return { user: null, users, deletedKeys: current.deletedKeys };
    }

    const cleanUpdates: Partial<SyncedUserRecord> = {};
    for (const [k, v] of Object.entries(updates)) {
      if (v !== undefined) {
        (cleanUpdates as Record<string, unknown>)[k] = v;
      }
    }
    if (cleanUpdates.email) {
      cleanUpdates.email = cleanUpdates.email.trim().toLowerCase();
    }

    const updated: SyncedUserRecord = { ...users[idx], ...cleanUpdates };
    users[idx] = updated;

    await saveCloudRegistry(users, current.deletedKeys);
    return { user: updated, users, deletedKeys: current.deletedKeys };
  });
}

export async function deleteCloudUser(
  match: { id?: string; email?: string }
): Promise<{ users: SyncedUserRecord[]; deletedKeys: string[] }> {
  return withRegistryLock(async () => {
    const current = await getCloudRegistry();
    const cleanId = match.id?.trim();
    const cleanEmail = match.email?.trim().toLowerCase();

    const deletedSet = new Set(current.deletedKeys);
    if (cleanId) deletedSet.add(cleanId);
    if (cleanEmail) deletedSet.add(cleanEmail);

    const remaining = current.users.filter(
      (u) => !((cleanId && u.id === cleanId) || (cleanEmail && u.email.toLowerCase() === cleanEmail))
    );
    const deletedKeys = Array.from(deletedSet);
    await saveCloudRegistry(remaining, deletedKeys);
    return { users: remaining, deletedKeys };
  });
}

export function upsertMemoryUser(user: SyncedUserRecord) {
  const emailLower = user.email.trim().toLowerCase();
  deletedUserKeysRegistry.delete(user.id);
  deletedUserKeysRegistry.delete(emailLower);

  const idx = memoryUsersRegistry.findIndex(
    (u) => u.email.toLowerCase() === emailLower || u.id === user.id
  );
  if (idx >= 0) {
    memoryUsersRegistry[idx] = { ...memoryUsersRegistry[idx], ...user, email: emailLower };
  } else {
    memoryUsersRegistry.unshift({ ...user, email: emailLower });
  }
}

export function deleteMemoryUser(id?: string, email?: string) {
  const cleanId = id?.trim();
  const cleanEmail = email?.trim().toLowerCase();
  if (cleanId) deletedUserKeysRegistry.add(cleanId);
  if (cleanEmail) deletedUserKeysRegistry.add(cleanEmail);

  for (let i = memoryUsersRegistry.length - 1; i >= 0; i--) {
    const u = memoryUsersRegistry[i];
    if ((cleanId && u.id === cleanId) || (cleanEmail && u.email.toLowerCase() === cleanEmail)) {
      memoryUsersRegistry.splice(i, 1);
    }
  }
}

const globalForResetCache = globalThis as typeof globalThis & {
  __fuzionPersistentResetTokens?: StoredResetToken[];
};

function getMemoryResetTokens(): StoredResetToken[] {
  if (!globalForResetCache.__fuzionPersistentResetTokens) {
    globalForResetCache.__fuzionPersistentResetTokens = [];
  }
  return globalForResetCache.__fuzionPersistentResetTokens;
}

async function readResetTokensFromStorage(): Promise<StoredResetToken[]> {
  try {
    const bucket = supabaseServer.storage.from(STORAGE_BUCKET);
    const { data: blob, error } = await bucket.download(RESET_TOKENS_PATH);
    if (!error && blob) {
      const parsed = JSON.parse(await blob.text()) as { tokens?: StoredResetToken[] };
      if (Array.isArray(parsed.tokens)) {
        globalForResetCache.__fuzionPersistentResetTokens = parsed.tokens;
        return parsed.tokens;
      }
    }
    const { data: pubData } = bucket.getPublicUrl(RESET_TOKENS_PATH);
    if (pubData?.publicUrl) {
      const res = await fetch(`${pubData.publicUrl}?t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const parsed = (await res.json()) as { tokens?: StoredResetToken[] };
        if (Array.isArray(parsed.tokens)) {
          globalForResetCache.__fuzionPersistentResetTokens = parsed.tokens;
          return parsed.tokens;
        }
      }
    }
  } catch {
    // Fallback to in-process cache
  }
  return getMemoryResetTokens();
}

async function writeResetTokensToStorage(tokens: StoredResetToken[]): Promise<boolean> {
  const now = Date.now();
  const active = tokens.filter((t) => t.expiresAt > now);
  globalForResetCache.__fuzionPersistentResetTokens = active;

  try {
    const body = Buffer.from(JSON.stringify({ tokens: active }, null, 2), 'utf8');
    const { error } = await supabaseServer.storage
      .from(STORAGE_BUCKET)
      .upload(RESET_TOKENS_PATH, body, {
        contentType: 'application/json',
        upsert: true,
        cacheControl: '0',
      });
    return !error;
  } catch {
    return false;
  }
}

/**
 * Persist a hashed password reset token in cloud storage so it works across
 * serverless invocations and browser sessions.
 */
export async function savePasswordResetToken(record: StoredResetToken): Promise<boolean> {
  return withRegistryLock(async () => {
    const existing = await readResetTokensFromStorage();
    const now = Date.now();
    // Replace any older pending tokens for the same email + role
    const filtered = existing.filter(
      (t) =>
        t.expiresAt > now &&
        !(t.email.toLowerCase() === record.email.toLowerCase() && t.role === record.role)
    );
    filtered.push(record);
    return writeResetTokensToStorage(filtered);
  });
}

/**
 * Atomically validate and consume a single-use password reset token.
 */
export async function consumePasswordResetToken(
  tokenHash: string
): Promise<StoredResetToken | null> {
  return withRegistryLock(async () => {
    const existing = await readResetTokensFromStorage();
    const now = Date.now();
    const match = existing.find((t) => t.tokenHash === tokenHash && t.expiresAt > now) || null;
    const remaining = existing.filter((t) => t.expiresAt > now && t.tokenHash !== tokenHash);
    await writeResetTokensToStorage(remaining);
    return match;
  });
}
