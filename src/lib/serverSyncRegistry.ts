import crypto from 'crypto';
import { supabaseServer } from '@/lib/supabaseServer';
import { revokeUserSessions, setUserSessionVersion } from '@/lib/security/session';

/**
 * Shared server-side registry for cross-route synchronization
 * between /api/students and /api/users.
 *
 * Primary persistence: normalized Supabase SQL tables
 * (`public.user_accounts`, `public.student_profiles`, `public.teacher_profiles`,
 * `public.parent_profiles`, `public.parent_student_links`, `public.password_reset_tokens`).
 *
 * Falls back to Supabase Storage (`study-materials` bucket) and `globalThis`
 * in-process cache only when SQL tables are unreachable.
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
  sessionVersion?: number;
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

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value?: string | null): value is string {
  return Boolean(value && UUID_REGEX.test(value.trim()));
}

function toDeterministicUuid(seed: string): string {
  const hash = crypto.createHash('sha256').update(seed.trim().toLowerCase()).digest();
  // Set UUIDv4 version (0100) and RFC 4122 variant (10xx)
  hash[6] = (hash[6] & 0x0f) | 0x40;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.toString('hex').slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function resolveUserUuid(id?: string, email?: string): string {
  const cleanId = id?.trim();
  if (isUuid(cleanId)) return cleanId.toLowerCase();
  const seed = cleanId || email?.trim().toLowerCase() || crypto.randomUUID();
  return toDeterministicUuid(seed);
}

type AccountStatus = 'active' | 'pending_approval' | 'disabled' | 'unverified';

function normalizeAccountStatus(status?: string | null): AccountStatus {
  const s = (status || '').trim().toLowerCase();
  if (s === 'pending_approval' || s === 'pending') return 'pending_approval';
  if (s === 'disabled' || s === 'inactive' || s === 'suspended') return 'disabled';
  if (s === 'unverified') return 'unverified';
  return 'active';
}

function normalizeRole(role?: string | null): SyncedUserRecord['role'] {
  const r = (role || '').trim().toLowerCase();
  if (r === 'teacher' || r === 'parent' || r === 'admin') return r;
  return 'student';
}

function normalizeParentRelationship(rel?: string | null): string {
  const r = (rel || '').trim();
  if (r === 'Father' || r === 'Mother' || r === 'Guardian' || r === 'Other authorised guardian') {
    return r;
  }
  const lower = r.toLowerCase();
  if (lower === 'father') return 'Father';
  if (lower === 'mother') return 'Mother';
  if (lower === 'other authorised guardian' || lower === 'other') {
    return 'Other authorised guardian';
  }
  return 'Guardian';
}

function formatCreatedDate(iso?: string | null): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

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

    const nextCode = allocateUniqueStudentCode(users, undefined, u.id);
    while (seenCodes.has(nextCode)) {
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

async function readCloudRegistryFromSql(): Promise<{
  ok: boolean;
  users: SyncedUserRecord[];
}> {
  try {
    const [accountsRes, studentRes, teacherRes, parentRes, linksRes] = await Promise.all([
      supabaseServer.from('user_accounts').select('*').order('created_at', { ascending: false }),
      supabaseServer.from('student_profiles').select('*'),
      supabaseServer.from('teacher_profiles').select('*'),
      supabaseServer.from('parent_profiles').select('*'),
      supabaseServer.from('parent_student_links').select('parent_id, student_id, status'),
    ]);

    if (accountsRes.error || !Array.isArray(accountsRes.data)) {
      return { ok: false, users: [] };
    }

    const studentById = new Map<string, any>();
    if (!studentRes.error && Array.isArray(studentRes.data)) {
      for (const sp of studentRes.data) {
        if (sp?.id) studentById.set(sp.id, sp);
      }
    }

    const teacherById = new Map<string, any>();
    if (!teacherRes.error && Array.isArray(teacherRes.data)) {
      for (const tp of teacherRes.data) {
        if (tp?.id) teacherById.set(tp.id, tp);
      }
    }

    const parentById = new Map<string, any>();
    if (!parentRes.error && Array.isArray(parentRes.data)) {
      for (const pp of parentRes.data) {
        if (pp?.id) parentById.set(pp.id, pp);
      }
    }

    const linkedCodesByParentId = new Map<string, string[]>();
    if (!linksRes.error && Array.isArray(linksRes.data)) {
      for (const link of linksRes.data) {
        if (!link?.parent_id || !link?.student_id) continue;
        if (link.status && link.status !== 'approved') continue;
        const sp = studentById.get(link.student_id);
        const code = sp?.student_code?.trim().toUpperCase();
        if (!code) continue;
        const list = linkedCodesByParentId.get(link.parent_id) || [];
        if (!list.includes(code)) {
          list.push(code);
          linkedCodesByParentId.set(link.parent_id, list);
        }
      }
    }

    const users: SyncedUserRecord[] = [];
    for (const row of accountsRes.data) {
      if (!row?.id || !row?.email) continue;
      const role = normalizeRole(row.role);
      const emailLower = String(row.email).trim().toLowerCase();
      const base: SyncedUserRecord = {
        id: row.id,
        name: row.full_name ?? row.name ?? '',
        email: emailLower,
        mobile: row.mobile ?? undefined,
        phone: row.mobile ?? undefined,
        role,
        status: row.status || 'active',
        passwordHash: row.password_hash || undefined,
        sessionVersion: typeof row.session_version === 'number' ? row.session_version : 0,
        createdDate: formatCreatedDate(row.created_at),
      };

      if (role === 'student') {
        const sp = studentById.get(row.id);
        if (sp) {
          base.studentCode = sp.student_code ?? undefined;
          base.cefrLevel = sp.cefr_level ?? undefined;
          base.course = sp.course_selection ?? undefined;
          base.batch = sp.batch ?? undefined;
          base.xp = typeof sp.xp === 'number' ? sp.xp : undefined;
          base.level = typeof sp.level === 'number' ? sp.level : undefined;
          base.streak = typeof sp.streak === 'number' ? sp.streak : undefined;
          base.attendanceRate =
            typeof sp.attendance_rate === 'number' ? sp.attendance_rate : undefined;
          base.attendance =
            typeof sp.attendance_rate === 'number' ? sp.attendance_rate : undefined;
          base.testMarks = sp.test_marks ?? undefined;
          base.remarks = sp.remarks ?? undefined;
          base.feeStatus = sp.fee_status ?? undefined;
          base.feeHistory = Array.isArray(sp.fee_history) ? sp.fee_history : undefined;
        }
      } else if (role === 'teacher') {
        const tp = teacherById.get(row.id);
        if (tp) {
          base.qualification = tp.qualification ?? undefined;
          base.experienceYears = tp.experience_years ?? undefined;
          base.specialisation = tp.specialisation ?? undefined;
          base.invitationCodeUsed = tp.invitation_code_used ?? undefined;
        }
      } else if (role === 'parent') {
        const pp = parentById.get(row.id);
        if (pp) {
          base.relationship = pp.relationship ?? undefined;
        }
        base.linkedStudentCodes = linkedCodesByParentId.get(row.id) ?? [];
      }

      users.push(base);
    }

    return { ok: true, users };
  } catch {
    return { ok: false, users: [] };
  }
}

async function getCloudRegistryFromStorageFallback(): Promise<
  CloudSyncPayload & { fromCloud: boolean }
> {
  const readResult = await readFromStorage();

  if (readResult.status === 'found') {
    const deletedSet = new Set(readResult.data.deletedKeys.map((k) => k.trim()).filter(Boolean));
    const filtered = filterDeleted(readResult.data.users, deletedSet);
    const { users: cleanUsers, changed } = ensureUniqueStudentCodes(filtered);
    const cleanDeleted = Array.from(deletedSet);
    for (const u of cleanUsers) {
      if (typeof u.sessionVersion === 'number' && u.sessionVersion > 0) {
        setUserSessionVersion({ userId: u.id, email: u.email }, u.sessionVersion);
      }
    }
    syncMemoryCache(cleanUsers, cleanDeleted);
    if (changed) {
      await saveCloudRegistry(cleanUsers, cleanDeleted);
    }
    return { users: cleanUsers, deletedKeys: cleanDeleted, fromCloud: true };
  }

  if (readResult.status === 'missing') {
    const deletedSet = new Set(deletedUserKeysRegistry);
    const seeded = filterDeleted(INITIAL_SEED_USERS, deletedSet);
    const deletedArr = Array.from(deletedSet);
    const saved = await saveCloudRegistry(seeded, deletedArr);
    return { users: seeded, deletedKeys: deletedArr, fromCloud: saved };
  }

  if (
    process.env.NODE_ENV !== 'production' &&
    memoryUsersRegistry.length === 0 &&
    deletedUserKeysRegistry.size === 0
  ) {
    const seeded = filterDeleted(INITIAL_SEED_USERS, deletedUserKeysRegistry);
    syncMemoryCache(seeded, []);
  }
  return {
    users: [...memoryUsersRegistry],
    deletedKeys: Array.from(deletedUserKeysRegistry),
    fromCloud: false,
  };
}

export async function getCloudRegistry(): Promise<CloudSyncPayload & { fromCloud: boolean }> {
  const sqlResult = await readCloudRegistryFromSql();
  if (sqlResult.ok) {
    for (const u of sqlResult.users) {
      if (typeof u.sessionVersion === 'number' && u.sessionVersion > 0) {
        setUserSessionVersion({ userId: u.id, email: u.email }, u.sessionVersion);
      }
    }
    syncMemoryCache(sqlResult.users, []);
    return { users: sqlResult.users, deletedKeys: [], fromCloud: true };
  }

  return getCloudRegistryFromStorageFallback();
}

async function upsertRoleProfile(
  user: SyncedUserRecord,
  allUsers: SyncedUserRecord[],
  syncParentLinks: boolean
): Promise<boolean> {
  if (user.role === 'student') {
    const studentCode = allocateUniqueStudentCode(allUsers, user.studentCode, user.id);
    const { error } = await supabaseServer.from('student_profiles').upsert(
      {
        id: user.id,
        student_code: studentCode,
        cefr_level: user.cefrLevel ?? 'B1 Intermediate',
        course_selection: user.course ?? 'Spoken English & Communication Skills',
        batch: user.batch ?? 'B1-Evening',
        xp: user.xp ?? 420,
        level: user.level ?? 4,
        streak: user.streak ?? 7,
        attendance_rate: user.attendanceRate ?? user.attendance ?? 92,
        test_marks: user.testMarks ?? null,
        remarks: user.remarks ?? null,
        fee_status: user.feeStatus ?? 'Unpaid',
        fee_history: Array.isArray(user.feeHistory) ? user.feeHistory : [],
      },
      { onConflict: 'id' }
    );
    return !error;
  }

  if (user.role === 'teacher') {
    const { error } = await supabaseServer.from('teacher_profiles').upsert(
      {
        id: user.id,
        qualification: user.qualification ?? 'Not specified',
        experience_years: user.experienceYears ?? '0 Years',
        specialisation: user.specialisation ?? 'English Communication',
        invitation_code_used: user.invitationCodeUsed ?? null,
      },
      { onConflict: 'id' }
    );
    return !error;
  }

  if (user.role === 'parent') {
    const rel = normalizeParentRelationship(user.relationship);
    const { error } = await supabaseServer.from('parent_profiles').upsert(
      {
        id: user.id,
        relationship: rel,
      },
      { onConflict: 'id' }
    );
    if (error) return false;

    if (syncParentLinks && Array.isArray(user.linkedStudentCodes)) {
      const cleanCodes = Array.from(
        new Set(user.linkedStudentCodes.map((c) => c.trim().toUpperCase()).filter(Boolean))
      );

      const { data: existingLinks } = await supabaseServer
        .from('parent_student_links')
        .select('id, student_id')
        .eq('parent_id', user.id);

      const targetStudentIds = new Set<string>();
      for (const code of cleanCodes) {
        const student = allUsers.find(
          (u) => u.role === 'student' && u.studentCode?.trim().toUpperCase() === code
        );
        if (student && isUuid(student.id)) {
          targetStudentIds.add(student.id);
        }
      }

      for (const link of existingLinks || []) {
        if (!targetStudentIds.has(link.student_id)) {
          await supabaseServer.from('parent_student_links').delete().eq('id', link.id);
        }
      }

      if (targetStudentIds.size > 0) {
        const rows = Array.from(targetStudentIds).map((studentId) => ({
          parent_id: user.id,
          student_id: studentId,
          relationship_title: rel,
          status: 'approved',
        }));
        await supabaseServer
          .from('parent_student_links')
          .upsert(rows, { onConflict: 'parent_id,student_id' });
      }
    }
  }

  return true;
}

export async function upsertCloudUser(
  user: SyncedUserRecord
): Promise<{
  user: SyncedUserRecord;
  users: SyncedUserRecord[];
  deletedKeys: string[];
  persisted: boolean;
}> {
  return withRegistryLock(async () => {
    const sqlCurrent = await readCloudRegistryFromSql();
    if (sqlCurrent.ok) {
      const emailLower = user.email.trim().toLowerCase();
      const existingUser = sqlCurrent.users.find(
        (u) => u.email.toLowerCase() === emailLower || u.id === user.id
      );

      const resolvedId =
        existingUser && isUuid(existingUser.id)
          ? existingUser.id
          : resolveUserUuid(user.id, emailLower);

      const baseUser: SyncedUserRecord = existingUser
        ? {
            ...existingUser,
            ...user,
            id: resolvedId,
            email: emailLower,
            passwordHash: user.passwordHash ?? existingUser.passwordHash,
            sessionVersion: user.sessionVersion ?? existingUser.sessionVersion ?? 0,
          }
        : {
            ...user,
            id: resolvedId,
            email: emailLower,
            sessionVersion: user.sessionVersion ?? 0,
          };

      baseUser.role = normalizeRole(baseUser.role);
      baseUser.status = normalizeAccountStatus(baseUser.status);

      if (baseUser.role === 'student') {
        baseUser.studentCode = allocateUniqueStudentCode(
          sqlCurrent.users,
          existingUser?.studentCode || baseUser.studentCode,
          baseUser.id
        );
      }

      const { data: upsertedAccount, error: accountError } = await supabaseServer
        .from('user_accounts')
        .upsert(
          {
            id: baseUser.id,
            full_name: baseUser.name,
            email: emailLower,
            mobile: baseUser.mobile ?? baseUser.phone ?? null,
            password_hash: baseUser.passwordHash ?? '',
            role: baseUser.role,
            status: baseUser.status,
            session_version: baseUser.sessionVersion ?? 0,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'email' }
        )
        .select('id')
        .single();

      if (!accountError && upsertedAccount) {
        baseUser.id = upsertedAccount.id;
        await upsertRoleProfile(
          baseUser,
          sqlCurrent.users,
          Array.isArray(user.linkedStudentCodes)
        );
        const refreshed = await getCloudRegistry();
        const savedUser =
          refreshed.users.find(
            (u) => u.email.toLowerCase() === emailLower || u.id === baseUser.id
          ) || baseUser;
        return {
          user: savedUser,
          users: refreshed.users,
          deletedKeys: [],
          persisted: true,
        };
      }
    }

    // Storage / memory fallback when SQL is unavailable
    const current = await getCloudRegistryFromStorageFallback();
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
    const persisted = await saveCloudRegistry(users, deletedKeys);
    return { user: savedUser, users, deletedKeys, persisted };
  });
}

export async function patchCloudUser(
  match: { id?: string; email?: string },
  updates: Partial<SyncedUserRecord>
): Promise<{
  user: SyncedUserRecord | null;
  users: SyncedUserRecord[];
  deletedKeys: string[];
  persisted: boolean;
}> {
  return withRegistryLock(async () => {
    const cleanId = match.id?.trim();
    const cleanEmail = match.email?.trim().toLowerCase();

    const cleanUpdates: Partial<SyncedUserRecord> = {};
    for (const [k, v] of Object.entries(updates)) {
      if (v !== undefined) {
        (cleanUpdates as Record<string, unknown>)[k] = v;
      }
    }
    if (cleanUpdates.email) {
      cleanUpdates.email = cleanUpdates.email.trim().toLowerCase();
    }

    const sqlCurrent = await readCloudRegistryFromSql();
    if (sqlCurrent.ok) {
      let existingRow: any = null;
      let sqlError = false;

      if (cleanId) {
        const lookupId = isUuid(cleanId) ? cleanId : toDeterministicUuid(cleanId);
        const res = await supabaseServer
          .from('user_accounts')
          .select('*')
          .eq('id', lookupId)
          .maybeSingle();
        if (res.error) sqlError = true;
        else existingRow = res.data;
      }

      if (!sqlError && !existingRow && cleanEmail) {
        const res = await supabaseServer
          .from('user_accounts')
          .select('*')
          .eq('email', cleanEmail)
          .maybeSingle();
        if (res.error) sqlError = true;
        else existingRow = res.data;
      }

      if (!sqlError) {
        if (!existingRow) {
          return { user: null, users: sqlCurrent.users, deletedKeys: [], persisted: false };
        }

        const existingUser =
          sqlCurrent.users.find((u) => u.id === existingRow.id) ||
          ({
            id: existingRow.id,
            name: existingRow.full_name ?? existingRow.name ?? '',
            email: String(existingRow.email).trim().toLowerCase(),
            mobile: existingRow.mobile ?? undefined,
            role: normalizeRole(existingRow.role),
            status: existingRow.status || 'active',
            passwordHash: existingRow.password_hash || undefined,
            sessionVersion:
              typeof existingRow.session_version === 'number' ? existingRow.session_version : 0,
          } as SyncedUserRecord);

        const merged: SyncedUserRecord = { ...existingUser, ...cleanUpdates };
        merged.role = normalizeRole(merged.role);

        const passwordChanged =
          cleanUpdates.passwordHash !== undefined &&
          cleanUpdates.passwordHash !== existingUser.passwordHash;
        const normalizedNextStatus =
          cleanUpdates.status !== undefined
            ? normalizeAccountStatus(cleanUpdates.status)
            : undefined;
        const statusRevoked =
          normalizedNextStatus !== undefined &&
          normalizedNextStatus !== 'active' &&
          normalizedNextStatus !== existingUser.status;

        if (passwordChanged || statusRevoked || cleanUpdates.sessionVersion !== undefined) {
          const nextVersion = Math.max(
            (existingUser.sessionVersion ?? 0) + 1,
            typeof cleanUpdates.sessionVersion === 'number' ? cleanUpdates.sessionVersion : 0
          );
          merged.sessionVersion = nextVersion;
          revokeUserSessions({ userId: merged.id, email: merged.email }, nextVersion);
        }

        const accountPatch: Record<string, unknown> = {
          updated_at: new Date().toISOString(),
        };
        if (cleanUpdates.name !== undefined) accountPatch.full_name = cleanUpdates.name;
        if (cleanUpdates.email !== undefined) accountPatch.email = cleanUpdates.email;
        if (cleanUpdates.mobile !== undefined || cleanUpdates.phone !== undefined) {
          accountPatch.mobile = cleanUpdates.mobile ?? cleanUpdates.phone ?? null;
        }
        if (cleanUpdates.passwordHash !== undefined) {
          accountPatch.password_hash = cleanUpdates.passwordHash;
        }
        if (cleanUpdates.role !== undefined) {
          accountPatch.role = merged.role;
        }
        if (normalizedNextStatus !== undefined) {
          merged.status = normalizedNextStatus;
          accountPatch.status = normalizedNextStatus;
        }
        if (merged.sessionVersion !== existingUser.sessionVersion) {
          accountPatch.session_version = merged.sessionVersion ?? 0;
        }

        const { error: updateError } = await supabaseServer
          .from('user_accounts')
          .update(accountPatch)
          .eq('id', existingRow.id);

        if (!updateError) {
          await upsertRoleProfile(
            merged,
            sqlCurrent.users,
            cleanUpdates.linkedStudentCodes !== undefined
          );
          const refreshed = await getCloudRegistry();
          const updated =
            refreshed.users.find((u) => u.id === existingRow.id) || merged;
          return {
            user: updated,
            users: refreshed.users,
            deletedKeys: [],
            persisted: true,
          };
        }
      }
    }

    // Storage / memory fallback
    const current = await getCloudRegistryFromStorageFallback();
    const users = [...current.users];
    const idx = users.findIndex(
      (u) => (cleanId && u.id === cleanId) || (cleanEmail && u.email.toLowerCase() === cleanEmail)
    );

    if (idx < 0) {
      return { user: null, users, deletedKeys: current.deletedKeys, persisted: false };
    }

    const existing = users[idx];
    const updated: SyncedUserRecord = { ...existing, ...cleanUpdates };

    const passwordChanged =
      cleanUpdates.passwordHash !== undefined && cleanUpdates.passwordHash !== existing.passwordHash;
    const statusRevoked =
      cleanUpdates.status !== undefined &&
      cleanUpdates.status.toLowerCase() !== 'active' &&
      cleanUpdates.status !== existing.status;

    if (passwordChanged || statusRevoked || cleanUpdates.sessionVersion !== undefined) {
      const nextVersion = Math.max(
        (existing.sessionVersion ?? 0) + 1,
        typeof cleanUpdates.sessionVersion === 'number' ? cleanUpdates.sessionVersion : 0
      );
      updated.sessionVersion = nextVersion;
      revokeUserSessions({ userId: updated.id, email: updated.email }, nextVersion);
    }

    users[idx] = updated;

    const persisted = await saveCloudRegistry(users, current.deletedKeys);
    return { user: updated, users, deletedKeys: current.deletedKeys, persisted };
  });
}

export async function deleteCloudUser(
  match: { id?: string; email?: string }
): Promise<{ users: SyncedUserRecord[]; deletedKeys: string[]; persisted: boolean }> {
  return withRegistryLock(async () => {
    const cleanId = match.id?.trim();
    const cleanEmail = match.email?.trim().toLowerCase();

    const sqlCurrent = await readCloudRegistryFromSql();
    if (sqlCurrent.ok) {
      const lookupId = cleanId
        ? isUuid(cleanId)
          ? cleanId
          : toDeterministicUuid(cleanId)
        : undefined;

      const matchedUsers = sqlCurrent.users.filter(
        (u) =>
          (cleanId && (u.id === cleanId || u.id === lookupId)) ||
          (cleanEmail && u.email.toLowerCase() === cleanEmail)
      );

      for (const u of matchedUsers) {
        revokeUserSessions({ userId: u.id, email: u.email }, (u.sessionVersion ?? 0) + 1);
      }
      if (matchedUsers.length === 0 && (cleanId || cleanEmail)) {
        revokeUserSessions({ userId: cleanId, email: cleanEmail }, Date.now());
      }

      let deleteError = false;
      if (lookupId) {
        const { error } = await supabaseServer
          .from('user_accounts')
          .delete()
          .eq('id', lookupId);
        if (error) deleteError = true;
      }
      if (!deleteError && cleanEmail) {
        const { error } = await supabaseServer
          .from('user_accounts')
          .delete()
          .eq('email', cleanEmail);
        if (error) deleteError = true;
      }

      if (!deleteError) {
        const refreshed = await getCloudRegistry();
        const deletedKeys = [cleanId, cleanEmail].filter((v): v is string => Boolean(v));
        return { users: refreshed.users, deletedKeys, persisted: true };
      }
    }

    // Storage / memory fallback
    const current = await getCloudRegistryFromStorageFallback();
    const deletedSet = new Set(current.deletedKeys);
    if (cleanId) deletedSet.add(cleanId);
    if (cleanEmail) deletedSet.add(cleanEmail);

    const matchedUsers = current.users.filter(
      (u) => (cleanId && u.id === cleanId) || (cleanEmail && u.email.toLowerCase() === cleanEmail)
    );
    for (const u of matchedUsers) {
      revokeUserSessions({ userId: u.id, email: u.email }, (u.sessionVersion ?? 0) + 1);
    }
    if (matchedUsers.length === 0 && (cleanId || cleanEmail)) {
      revokeUserSessions({ userId: cleanId, email: cleanEmail }, Date.now());
    }

    const remaining = current.users.filter(
      (u) => !((cleanId && u.id === cleanId) || (cleanEmail && u.email.toLowerCase() === cleanEmail))
    );
    const deletedKeys = Array.from(deletedSet);
    const persisted = await saveCloudRegistry(remaining, deletedKeys);
    return { users: remaining, deletedKeys, persisted };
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

function decodeResetEmailAndRole(rawEmail: string): {
  role?: SyncedUserRecord['role'];
  email: string;
} {
  const match = rawEmail.match(/^(student|teacher|parent|admin):(.+)$/i);
  if (match) {
    return {
      role: normalizeRole(match[1]),
      email: match[2].trim().toLowerCase(),
    };
  }
  return { email: rawEmail.trim().toLowerCase() };
}

/**
 * Persist a hashed password reset token in `public.password_reset_tokens`
 * (falling back to cloud storage only on SQL error).
 */
export async function savePasswordResetToken(record: StoredResetToken): Promise<boolean> {
  return withRegistryLock(async () => {
    const emailLower = record.email.trim().toLowerCase();
    const encodedEmail = `${record.role}:${emailLower}`;

    try {
      await supabaseServer
        .from('password_reset_tokens')
        .delete()
        .in('email', [encodedEmail, emailLower]);

      const { error } = await supabaseServer.from('password_reset_tokens').insert({
        email: encodedEmail,
        token: record.tokenHash,
        expires_at: new Date(record.expiresAt).toISOString(),
        is_used: false,
      });

      if (!error) {
        return true;
      }
    } catch {
      // Fall back to storage below
    }

    const existing = await readResetTokensFromStorage();
    const now = Date.now();
    const filtered = existing.filter(
      (t) =>
        t.expiresAt > now &&
        !(t.email.toLowerCase() === emailLower && t.role === record.role)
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
    try {
      const nowIso = new Date().toISOString();
      const { data, error } = await supabaseServer
        .from('password_reset_tokens')
        .update({ is_used: true })
        .eq('token', tokenHash)
        .eq('is_used', false)
        .gt('expires_at', nowIso)
        .select('email, token, expires_at')
        .maybeSingle();

      if (!error) {
        if (!data) {
          return null;
        }
        const decoded = decodeResetEmailAndRole(data.email);
        let role = decoded.role;
        if (!role) {
          const { data: acct } = await supabaseServer
            .from('user_accounts')
            .select('role')
            .eq('email', decoded.email)
            .maybeSingle();
          role = normalizeRole(acct?.role);
        }
        return {
          tokenHash: data.token,
          email: decoded.email,
          role,
          expiresAt: new Date(data.expires_at).getTime(),
        };
      }
    } catch {
      // Fall back to storage below
    }

    const existing = await readResetTokensFromStorage();
    const now = Date.now();
    const match = existing.find((t) => t.tokenHash === tokenHash && t.expiresAt > now) || null;
    if (!match) {
      return null;
    }
    const remaining = existing.filter((t) => t.expiresAt > now && t.tokenHash !== tokenHash);
    const persisted = await writeResetTokensToStorage(remaining);
    if (!persisted) {
      return null;
    }
    return match;
  });
}
