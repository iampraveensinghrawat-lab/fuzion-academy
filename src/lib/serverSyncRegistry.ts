/**
 * Shared server-side in-memory registry for cross-route synchronization
 * between /api/students and /api/users when Supabase tables are unavailable
 * or during immediate serverless container warm requests.
 */

export interface SyncedUserRecord {
  id: string;
  name: string;
  email: string;
  mobile?: string;
  role: 'student' | 'teacher' | 'parent' | 'admin';
  status: string;
  studentCode?: string;
  batch?: string;
  cefrLevel?: string;
  xp?: number;
  attendanceRate?: number;
  qualification?: string;
  experienceYears?: string;
  specialisation?: string;
  invitationCodeUsed?: string;
  createdDate?: string;
}

const globalForSync = globalThis as unknown as {
  __fuzionUsers?: SyncedUserRecord[];
  __fuzionDeletedKeys?: Set<string>;
};

if (!globalForSync.__fuzionUsers) {
  globalForSync.__fuzionUsers = [];
}
if (!globalForSync.__fuzionDeletedKeys) {
  globalForSync.__fuzionDeletedKeys = new Set<string>();
}

export const memoryUsersRegistry = globalForSync.__fuzionUsers;
export const deletedUserKeysRegistry = globalForSync.__fuzionDeletedKeys;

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
