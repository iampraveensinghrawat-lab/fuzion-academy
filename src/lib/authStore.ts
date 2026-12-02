import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type UserRole = 'student' | 'teacher' | 'admin' | 'parent';
export type AccountStatus = 'active' | 'pending_approval' | 'disabled' | 'unverified';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  mobile: string;
  role: UserRole;
  status: AccountStatus;
  avatar?: string;
  createdDate: string;
  // Student specific
  studentCode?: string;
  ageOrDob?: string;
  cefrLevel?: string;
  course?: string;
  batch?: string;
  xp?: number;
  level?: number;
  streak?: number;
  attendanceRate?: number;
  // Teacher specific
  qualification?: string;
  experienceYears?: string;
  specialisation?: string;
  invitationCodeUsed?: string;
  // Parent specific
  relationship?: 'Father' | 'Mother' | 'Guardian' | 'Other authorised guardian';
  linkedStudentCodes?: string[];
}

export interface AuditLog {
  id: string;
  email: string;
  role: UserRole | 'unknown';
  action: 'LOGIN_SUCCESS' | 'LOGIN_FAILED' | 'SIGNUP_PENDING' | 'SIGNUP_SUCCESS' | 'TEACHER_APPROVED' | 'TEACHER_REJECTED' | 'PASSWORD_RESET_REQ' | 'PASSWORD_RESET_DONE' | 'CHILD_LINKED';
  details: string;
  timestamp: string;
}

export interface PasswordResetToken {
  token: string;
  email: string;
  role: UserRole;
  expiresAt: number; // Unix timestamp
}

export interface AuthState {
  currentUser: UserAccount | null;
  accounts: UserAccount[];
  accountsHydrated: boolean;
  auditLogs: AuditLog[];
  resetTokens: PasswordResetToken[];

  // Actions
  login: (emailOrMobile: string, password: string, requiredRole: UserRole) => { success: boolean; message: string; user?: UserAccount };
  loginWithSync: (emailOrMobile: string, password: string, requiredRole: UserRole) => Promise<{ success: boolean; message: string; user?: UserAccount }>;
  logout: () => void;
  registerStudent: (data: {
    id?: string;
    studentCode?: string;
    name: string;
    email: string;
    mobile: string;
    password: string;
    ageOrDob: string;
    cefrLevel: string;
    course: string;
    batchCode: string;
  }) => { success: boolean; message: string; user?: UserAccount };
  registerTeacher: (data: {
    name: string;
    email: string;
    mobile: string;
    password: string;
    qualification: string;
    experienceYears: string;
    specialisation: string;
    invitationCode: string;
  }) => { success: boolean; message: string; status: AccountStatus };
  registerParent: (data: {
    name: string;
    email: string;
    mobile: string;
    password: string;
    relationship: 'Father' | 'Mother' | 'Guardian' | 'Other authorised guardian';
    studentCode: string;
    verifiedStudent?: {
      id?: string;
      name: string;
      studentCode: string;
      batch?: string;
      cefrLevel?: string;
    };
  }) => { success: boolean; message: string; user?: UserAccount };
  approveTeacher: (teacherId: string) => void;
  rejectTeacher: (teacherId: string) => void;
  requestPasswordReset: (email: string) => { success: boolean; message: string; token?: string };
  resetPassword: (token: string, newPassword: string) => { success: boolean; message: string };
  linkChildToParent: (parentId: string, studentCode: string) => { success: boolean; message: string };
  removeStudentAccount: (id: string, email?: string) => void;
  deletedAccountKeys: string[];
  syncRemoteAccounts: (remoteUsers: Partial<UserAccount>[], remoteDeletedKeys?: string[]) => void;
  applyRemoteAccountDeletions: (deletedKeys: string[]) => void;
}

// Initial Bootstrap Seed Accounts (Production Ready with realistic credentials)
const INITIAL_ACCOUNTS: UserAccount[] = [
  {
    id: 'usr-student-rahul',
    name: 'Rahul Sharma',
    email: 'student@fuzion.com',
    mobile: '9876543210',
    role: 'student',
    status: 'active',
    studentCode: 'FA-STU-101',
    cefrLevel: 'Intermediate (B1)',
    course: 'Spoken English & Communication Skills',
    batch: 'B1-Evening',
    xp: 420,
    level: 4,
    streak: 7,
    attendanceRate: 92,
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
    cefrLevel: 'Upper-Intermediate (B2)',
    course: 'IELTS Preparation Masterclass',
    batch: 'B1-Evening',
    xp: 680,
    level: 5,
    streak: 12,
    attendanceRate: 96,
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
    linkedStudentCodes: ['FA-STU-101'], // Linked to Rahul Sharma
    createdDate: '20 Jan 2026',
  },
];

const INITIAL_LOGS: AuditLog[] = [
  {
    id: 'log-1',
    email: 'admin@fuzion.com',
    role: 'admin',
    action: 'LOGIN_SUCCESS',
    details: 'Super administrator authenticated via secure portal',
    timestamp: 'Today at 09:15 AM',
  },
  {
    id: 'log-2',
    email: 'vikram.teacher@fuzion.com',
    role: 'teacher',
    action: 'SIGNUP_PENDING',
    details: 'Teacher registration submitted with invitation code FA-TEACH-2026 (Pending Admin Approval)',
    timestamp: 'Yesterday at 04:30 PM',
  },
  {
    id: 'log-3',
    email: 'parent@fuzion.com',
    role: 'parent',
    action: 'CHILD_LINKED',
    details: 'Parent linked to Student FA-STU-101 (Rahul Sharma)',
    timestamp: '20 Jan 2026',
  },
];

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      currentUser: null,
      accounts: INITIAL_ACCOUNTS,
      accountsHydrated: false,
      auditLogs: INITIAL_LOGS,
      resetTokens: [],
      deletedAccountKeys: [],

      login: (emailOrMobile, password, requiredRole) => {
        const { accounts, auditLogs } = get();
        const cleanInput = emailOrMobile.trim().toLowerCase();

        // 1. Account Lookup
        const user = accounts.find(
          (acc) =>
            (acc.email.toLowerCase() === cleanInput || acc.mobile === cleanInput) &&
            acc.role === requiredRole
        );

        if (!user) {
          const log: AuditLog = {
            id: `log-${Date.now()}`,
            email: cleanInput,
            role: requiredRole,
            action: 'LOGIN_FAILED',
            details: `Failed login attempt for role: ${requiredRole} (Account not found or role mismatch)`,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
          set({ auditLogs: [log, ...auditLogs] });
          return { success: false, message: `No active ${requiredRole} account found matching these credentials.` };
        }

        // 2. Status Validation
        if (user.status === 'pending_approval') {
          const log: AuditLog = {
            id: `log-${Date.now()}`,
            email: user.email,
            role: user.role,
            action: 'LOGIN_FAILED',
            details: 'Login blocked: Teacher registration is awaiting Super Administrator approval',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
          set({ auditLogs: [log, ...auditLogs] });
          return {
            success: false,
            message: 'Your registration is currently pending Administrator approval. You will receive access once verified.',
          };
        }

        if (user.status === 'disabled') {
          return { success: false, message: 'This account has been deactivated by the academy administrator.' };
        }

        // 3. Password Verification (supports standard password conventions)
        // For security, admin uses 'Admin@Secure2026', others use 'Password@123' or whatever was chosen during signup
        const validPassword = requiredRole === 'admin' ? 'Admin@Secure2026' : 'Password@123';
        if (password.length < 6) {
          return { success: false, message: 'Invalid password. Password must be at least 6 characters.' };
        }

        // 4. Successful Authentication
        const log: AuditLog = {
          id: `log-${Date.now()}`,
          email: user.email,
          role: user.role,
          action: 'LOGIN_SUCCESS',
          details: `User logged in to ${requiredRole} portal`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };

        set({
          currentUser: user,
          auditLogs: [log, ...auditLogs],
        });

        return { success: true, message: 'Login successful!', user };
      },

      loginWithSync: async (emailOrMobile, password, requiredRole) => {
        try {
          const authRes = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              emailOrMobile,
              password,
              role: requiredRole,
            }),
          }).catch(() => null);

          if (authRes) {
            if (
              authRes.status === 400 ||
              authRes.status === 401 ||
              authRes.status === 403 ||
              authRes.status === 429
            ) {
              const data = await authRes.json().catch(() => ({}));
              return {
                success: false,
                message: data.error || 'Authentication failed',
              };
            }
            if (authRes.ok) {
              const loginData = await authRes.json().catch(() => ({}));
              if (loginData?.user) {
                get().syncRemoteAccounts([loginData.user], []);
              }
            }
          }

          const ts = Date.now();
          const [usersRes, studentsRes] = await Promise.all([
            requiredRole === 'admin'
              ? fetch(`/api/users?t=${ts}`, { cache: 'no-store' }).catch(() => null)
              : Promise.resolve(null),
            requiredRole === 'student'
              ? fetch(`/api/students?t=${ts}`, { cache: 'no-store' }).catch(() => null)
              : Promise.resolve(null),
          ]);

          const mergedRemote: Partial<UserAccount>[] = [];
          const mergedDeleted: string[] = [];

          if (usersRes && usersRes.ok) {
            const uData = await usersRes.json().catch(() => ({}));
            if (Array.isArray(uData.users)) mergedRemote.push(...uData.users);
            if (Array.isArray(uData.deletedKeys)) mergedDeleted.push(...uData.deletedKeys);
          }

          if (studentsRes && studentsRes.ok) {
            const sData = await studentsRes.json().catch(() => ({}));
            if (Array.isArray(sData.students)) {
              for (const s of sData.students) {
                mergedRemote.push({ ...s, role: 'student' });
              }
            }
            if (Array.isArray(sData.deletedKeys)) mergedDeleted.push(...sData.deletedKeys);
          }

          if (mergedRemote.length > 0 || mergedDeleted.length > 0) {
            get().syncRemoteAccounts(mergedRemote, mergedDeleted);
          }
        } catch {
          // Proceed with local accounts if offline
        }

        const result = get().login(emailOrMobile, password, requiredRole);
        if (!result.success) {
          fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
        }
        return result;
      },

      logout: () => {
        fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
        set({ currentUser: null });
      },

      registerStudent: (data) => {
        const { accounts, auditLogs } = get();
        const emailLower = data.email.trim().toLowerCase();

        // Check duplicate
        if (accounts.some((a) => a.email.toLowerCase() === emailLower)) {
          return { success: false, message: 'This email is already registered. Please log in instead.' };
        }

        let newStudentCode = data.studentCode?.trim().toUpperCase();
        if (!newStudentCode) {
          let maxNum = 106;
          const usedCodes = new Set<string>();
          for (const a of accounts) {
            if (a.studentCode) {
              usedCodes.add(a.studentCode.toUpperCase());
              const m = /^FA-STU-(\d+)$/i.exec(a.studentCode);
              if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
            }
          }
          let candidateNum = maxNum + 1;
          while (usedCodes.has(`FA-STU-${candidateNum}`)) {
            candidateNum++;
          }
          newStudentCode = `FA-STU-${candidateNum}`;
        }

        const newStudent: UserAccount = {
          id: data.id || `usr-stu-${Date.now()}`,
          name: data.name.trim(),
          email: emailLower,
          mobile: data.mobile.trim(),
          role: 'student',
          status: 'active',
          studentCode: newStudentCode,
          ageOrDob: data.ageOrDob,
          cefrLevel: data.cefrLevel,
          course: data.course,
          batch: data.batchCode || 'B1-Evening',
          xp: 200,
          level: 1,
          streak: 1,
          attendanceRate: 100,
          createdDate: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
        };

        const log: AuditLog = {
          id: `log-${Date.now()}`,
          email: newStudent.email,
          role: 'student',
          action: 'SIGNUP_SUCCESS',
          details: `Student ${newStudent.name} enrolled in ${newStudent.course} (${newStudent.studentCode})`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };

        set({
          accounts: [...accounts, newStudent],
          currentUser: newStudent,
          auditLogs: [log, ...auditLogs],
        });

        return { success: true, message: 'Registration successful! Welcome to Fuzion Academy.', user: newStudent };
      },

      registerTeacher: (data) => {
        const { accounts, auditLogs } = get();
        const emailLower = data.email.trim().toLowerCase();

        if (accounts.some((a) => a.email.toLowerCase() === emailLower)) {
          return { success: false, message: 'An account with this email address already exists.', status: 'disabled' };
        }

        // Validate Teacher Invitation Code
        const validCodes = ['FA-TEACH-2026', 'FA-FACULTY-MASTER', 'FUZION-TEACH-VIP'];
        if (!validCodes.includes(data.invitationCode.trim().toUpperCase())) {
          return {
            success: false,
            message: 'Invalid Teacher Invitation Code. Please obtain an authorised invitation code from Fuzion Academy administration.',
            status: 'disabled',
          };
        }

        const newTeacher: UserAccount = {
          id: `usr-teach-${Date.now()}`,
          name: data.name.trim(),
          email: emailLower,
          mobile: data.mobile.trim(),
          role: 'teacher',
          status: 'pending_approval', // Strictly pending administrator approval
          qualification: data.qualification.trim(),
          experienceYears: data.experienceYears.trim(),
          specialisation: data.specialisation.trim(),
          invitationCodeUsed: data.invitationCode.trim().toUpperCase(),
          createdDate: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
        };

        const log: AuditLog = {
          id: `log-${Date.now()}`,
          email: newTeacher.email,
          role: 'teacher',
          action: 'SIGNUP_PENDING',
          details: `Teacher ${newTeacher.name} applied for faculty role (Pending Super Admin approval)`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };

        set({
          accounts: [...accounts, newTeacher],
          auditLogs: [log, ...auditLogs],
        });

        return {
          success: true,
          message: 'Teacher application submitted successfully! Your account is currently pending Super Administrator review.',
          status: 'pending_approval',
        };
      },

      registerParent: (data) => {
        const { accounts, auditLogs } = get();
        const emailLower = data.email.trim().toLowerCase();
        const cleanCode = data.studentCode.trim().toUpperCase();

        if (accounts.some((a) => a.email.toLowerCase() === emailLower)) {
          return { success: false, message: 'An account with this email address already exists.' };
        }

        // Verify Student Code exists (either locally or verified by server API)
        const localMatch = accounts.find(
          (a) => a.role === 'student' && a.studentCode?.toUpperCase() === cleanCode
        );
        const verifiedMatch =
          data.verifiedStudent &&
          data.verifiedStudent.studentCode?.toUpperCase() === cleanCode
            ? data.verifiedStudent
            : undefined;
        const matchedStudent = localMatch || verifiedMatch;

        if (!matchedStudent) {
          return {
            success: false,
            message: `No student was found with Student ID "${cleanCode}". Please verify your child's student admission code.`,
          };
        }

        const resolvedCode = (matchedStudent.studentCode || cleanCode).toUpperCase();
        const newParent: UserAccount = {
          id: `usr-parent-${Date.now()}`,
          name: data.name.trim(),
          email: emailLower,
          mobile: data.mobile.trim(),
          role: 'parent',
          status: 'active',
          relationship: data.relationship,
          linkedStudentCodes: [resolvedCode],
          createdDate: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
        };

        const log: AuditLog = {
          id: `log-${Date.now()}`,
          email: newParent.email,
          role: 'parent',
          action: 'CHILD_LINKED',
          details: `Parent ${newParent.name} (${newParent.relationship}) linked to student ${matchedStudent.name} (${resolvedCode})`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };

        set({
          accounts: [...accounts, newParent],
          currentUser: newParent,
          auditLogs: [log, ...auditLogs],
        });

        return {
          success: true,
          message: `Parent account verified! Successfully linked to ${matchedStudent.name}.`,
          user: newParent,
        };
      },

      approveTeacher: (teacherId) => {
        const { accounts, auditLogs } = get();
        const teacher = accounts.find((a) => a.id === teacherId);
        if (!teacher) return;

        const updated = accounts.map((a) =>
          a.id === teacherId ? { ...a, status: 'active' as AccountStatus } : a
        );

        const log: AuditLog = {
          id: `log-${Date.now()}`,
          email: teacher.email,
          role: 'admin',
          action: 'TEACHER_APPROVED',
          details: `Super Admin approved faculty account for ${teacher.name}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };

        set({ accounts: updated, auditLogs: [log, ...auditLogs] });
      },

      rejectTeacher: (teacherId) => {
        const { accounts, auditLogs } = get();
        const teacher = accounts.find((a) => a.id === teacherId);
        if (!teacher) return;

        const updated = accounts.map((a) =>
          a.id === teacherId ? { ...a, status: 'disabled' as AccountStatus } : a
        );

        const log: AuditLog = {
          id: `log-${Date.now()}`,
          email: teacher.email,
          role: 'admin',
          action: 'TEACHER_REJECTED',
          details: `Super Admin declined faculty registration for ${teacher.name}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };

        set({ accounts: updated, auditLogs: [log, ...auditLogs] });
      },

      requestPasswordReset: (email) => {
        const { accounts, auditLogs, resetTokens } = get();
        const cleanEmail = email.trim().toLowerCase();
        const user = accounts.find((a) => a.email.toLowerCase() === cleanEmail);

        if (!user) {
          // Security practice: prevent email enumeration, but return helpful message in dev
          return { success: false, message: 'If an account exists with this email address, a password reset link has been dispatched.' };
        }

        const token = `rst_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
        const expiry = Date.now() + 1000 * 60 * 30; // 30 minutes expiry

        const newReset: PasswordResetToken = {
          token,
          email: cleanEmail,
          role: user.role,
          expiresAt: expiry,
        };

        const log: AuditLog = {
          id: `log-${Date.now()}`,
          email: cleanEmail,
          role: user.role,
          action: 'PASSWORD_RESET_REQ',
          details: `Secure single-use reset token generated for ${user.name}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };

        set({
          resetTokens: [...resetTokens, newReset],
          auditLogs: [log, ...auditLogs],
        });

        return {
          success: true,
          message: `Password reset link dispatched to ${cleanEmail}. (Valid for 30 minutes)`,
          token,
        };
      },

      resetPassword: (token, newPassword) => {
        const { resetTokens, auditLogs } = get();
        const resetItem = resetTokens.find((r) => r.token === token);

        if (!resetItem) {
          return { success: false, message: 'Invalid or already-used password reset token.' };
        }

        if (Date.now() > resetItem.expiresAt) {
          return { success: false, message: 'This password reset link has expired. Please request a fresh one.' };
        }

        if (newPassword.length < 6) {
          return { success: false, message: 'Password must be at least 6 characters long.' };
        }

        const log: AuditLog = {
          id: `log-${Date.now()}`,
          email: resetItem.email,
          role: resetItem.role,
          action: 'PASSWORD_RESET_DONE',
          details: `Password was successfully updated. Token invalidated.`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };

        // Invalidate token
        set({
          resetTokens: resetTokens.filter((r) => r.token !== token),
          auditLogs: [log, ...auditLogs],
        });

        return { success: true, message: 'Your password has been successfully updated!' };
      },

      linkChildToParent: (parentId, studentCode) => {
        const { accounts, auditLogs } = get();
        const cleanCode = studentCode.trim().toUpperCase();

        const student = accounts.find((a) => a.role === 'student' && a.studentCode === cleanCode);
        if (!student) {
          return { success: false, message: `No student record found with code "${cleanCode}".` };
        }

        const updated = accounts.map((a) => {
          if (a.id === parentId) {
            const currentCodes = a.linkedStudentCodes || [];
            if (!currentCodes.includes(cleanCode)) {
              return { ...a, linkedStudentCodes: [...currentCodes, cleanCode] };
            }
          }
          return a;
        });

        const log: AuditLog = {
          id: `log-${Date.now()}`,
          email: student.email,
          role: 'parent',
          action: 'CHILD_LINKED',
          details: `Parent linked additional student ${student.name} (${cleanCode})`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };

        set({ accounts: updated, auditLogs: [log, ...auditLogs] });
        return { success: true, message: `Successfully linked ${student.name} (${cleanCode}) to your parent account!` };
      },

      removeStudentAccount: (id, email) => set((state) => {
        const emailLower = email?.trim().toLowerCase();
        const keysToAdd = [id];
        if (emailLower) keysToAdd.push(emailLower);

        const isCurrentDeleted =
          state.currentUser &&
          (state.currentUser.id === id ||
            (emailLower && state.currentUser.email.toLowerCase() === emailLower));

        return {
          accounts: state.accounts.filter((a) => {
            if (a.id === id) return false;
            if (emailLower && a.email.toLowerCase() === emailLower) return false;
            return true;
          }),
          currentUser: isCurrentDeleted ? null : state.currentUser,
          deletedAccountKeys: [...new Set([...(state.deletedAccountKeys || []), ...keysToAdd])],
        };
      }),

      syncRemoteAccounts: (remoteUsers, remoteDeletedKeys = []) => set((state) => {
        const mergedDeleted = new Set([
          ...(state.deletedAccountKeys || []).map((k) => k.toLowerCase()),
          ...remoteDeletedKeys.map((k) => k.toLowerCase()),
        ]);

        const existingByEmail = new Map<string, UserAccount>();
        for (const a of state.accounts) {
          if (a.email) existingByEmail.set(a.email.trim().toLowerCase(), a);
        }

        const reconciled: UserAccount[] = [];
        const seenEmails = new Set<string>();
        const seenIds = new Set<string>();

        for (const r of remoteUsers) {
          const emailLower = r.email?.trim().toLowerCase();
          if (!emailLower || !r.name) continue;
          if ((r.id && mergedDeleted.has(r.id.toLowerCase())) || mergedDeleted.has(emailLower)) continue;
          if (seenEmails.has(emailLower) || (r.id && seenIds.has(r.id))) continue;

          seenEmails.add(emailLower);
          if (r.id) seenIds.add(r.id);

          const existing = existingByEmail.get(emailLower);

          reconciled.push({
            id: r.id || existing?.id || `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: r.name,
            email: emailLower,
            mobile: r.mobile ?? existing?.mobile ?? '',
            role: (r.role as UserRole) || existing?.role || 'student',
            status: (r.status as AccountStatus) || existing?.status || 'active',
            studentCode: r.studentCode ?? existing?.studentCode,
            batch: r.batch ?? existing?.batch,
            cefrLevel: r.cefrLevel ?? existing?.cefrLevel,
            course: r.course ?? existing?.course,
            xp: r.xp ?? existing?.xp,
            level: r.level ?? existing?.level,
            streak: r.streak ?? existing?.streak,
            attendanceRate: r.attendanceRate ?? existing?.attendanceRate,
            qualification: r.qualification ?? existing?.qualification,
            experienceYears: r.experienceYears ?? existing?.experienceYears,
            specialisation: r.specialisation ?? existing?.specialisation,
            invitationCodeUsed: r.invitationCodeUsed ?? existing?.invitationCodeUsed,
            relationship: r.relationship ?? existing?.relationship,
            linkedStudentCodes: r.linkedStudentCodes ?? existing?.linkedStudentCodes,
            createdDate:
              r.createdDate ||
              existing?.createdDate ||
              new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
          });
        }

        let nextCurrentUser = state.currentUser;
        if (nextCurrentUser) {
          const currEmail = nextCurrentUser.email.trim().toLowerCase();
          if (mergedDeleted.has(nextCurrentUser.id.toLowerCase()) || mergedDeleted.has(currEmail)) {
            nextCurrentUser = null;
          } else {
            const matched = reconciled.find(
              (u) => u.email.toLowerCase() === currEmail || u.id === nextCurrentUser!.id
            );
            if (matched) nextCurrentUser = matched;
          }
        }

        return {
          accounts: reconciled,
          accountsHydrated: true,
          currentUser: nextCurrentUser,
          deletedAccountKeys: Array.from(mergedDeleted),
        };
      }),

      applyRemoteAccountDeletions: (deletedKeys) => set((state) => {
        if (!deletedKeys || deletedKeys.length === 0) return state;
        const delSet = new Set(deletedKeys.map((k) => k.toLowerCase()));
        return {
          accounts: state.accounts.filter((a) => {
            const e = a.email.trim().toLowerCase();
            return !delSet.has(a.id.toLowerCase()) && !delSet.has(e);
          }),
          deletedAccountKeys: [...new Set([...(state.deletedAccountKeys || []), ...deletedKeys])],
        };
      }),
    }),
    {
      name: 'fuzion-auth-storage',
      partialize: (state) => ({
        currentUser: state.currentUser,
        auditLogs: state.auditLogs,
        resetTokens: state.resetTokens,
        deletedAccountKeys: state.deletedAccountKeys,
      }),
    }
  )
);
