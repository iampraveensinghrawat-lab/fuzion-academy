import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { StudyMaterial } from '@/lib/materialsData';
import { GameItem } from '@/lib/gamesData';

export type UserRole = 'student' | 'teacher' | 'parent' | 'admin';

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  mode: 'online' | 'offline' | 'hybrid';
  timing?: string;
  createdAt: string;
  read: boolean;
}

export interface StudentRecord {
  id: string;
  name: string;
  batch: string;
  attendance: number;
  testMarks: string;
  xp: number;
  remarks: string;
  avatar?: string;
  email?: string;
  phone?: string;
  cefrLevel?: string;
}

export interface SpeakingAssessmentRecord {
  id: string;
  promptTitle: string;
  category: string;
  transcript: string;
  overallScore: number;
  ieltsBand?: number;
  cefrLevel?: string;
  fluencyScore: number;
  grammarScore: number;
  vocabScore: number;
  pronunciationScore: number;
  wordCount: number;
  wpm: number;
  date: string;
  strengths: string[];
  weaknesses?: string[];
  corrections: { original: string; corrected: string; grammarRule?: string; explanation: string }[];
  vocabularyUpgrades?: { used: string; betterAlternative: string; contextExample?: string }[];
  pronunciationNotes?: { word: string; phonetic?: string; coachingTip: string }[];
  fillerAnalysis?: { count: number; detected: string[]; impact?: string };
  teacherAdvice?: string;
}

export interface AppState {
  currentRole: UserRole;
  activeTab: 'dashboard' | 'games' | 'speaking' | 'leaderboard' | 'profile' | 'materials' | 'faculty';
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  setTheme: (theme: 'light' | 'dark') => void;
  
  // Student Profile Info
  studentName: string;
  studentLevel: number;
  studentBatch: string;
  studentCefr: string;
  studentXp: number;
  studentStreak: number;
  studentAttendance: number;
  
  // Active Game Player Modal
  activePlayingGame: { id: string; title: string; filePath: string; xpReward: number } | null;
  certificateModalOpen: boolean;

  // Management Hub data
  students: StudentRecord[];
  speakingHistory: SpeakingAssessmentRecord[];
  
  // Homework & Assignments
  homeworks: { id: string; title: string; batch: string; dueDate: string; completed: boolean }[];
  
  // Custom Uploaded Materials & Games
  customMaterials: StudyMaterial[];
  customGames: GameItem[];
  deletedMaterialIds: string[];
  deletedGameIds: string[];
  deletedStudentKeys: string[];
  
  // Actions
  setRole: (role: UserRole) => void;
  setActiveTab: (tab: AppState['activeTab']) => void;
  addXp: (amount: number) => void;
  openGame: (game: { id: string; title: string; filePath: string; xpReward: number }) => void;
  closeGame: () => void;
  setCertificateModalOpen: (open: boolean) => void;
  
  // Game & Material Upload Actions
  addMaterial: (material: StudyMaterial) => void;
  deleteMaterial: (id: string) => void;
  updateMaterial: (id: string, updated: Partial<StudyMaterial>) => void;
  addGame: (game: GameItem) => void;
  deleteGame: (id: string) => void;
  updateGame: (id: string, updated: Partial<GameItem>) => void;
  
  // Student Management Actions
  addStudent: (student: Omit<StudentRecord, 'id'>) => void;
  updateStudent: (id: string, updates: Partial<StudentRecord>) => void;
  deleteStudent: (id: string) => void;
  syncEnrolledStudents: (
    enrolled: Array<{
      id: string;
      name: string;
      email?: string;
      mobile?: string;
      batch?: string;
      cefrLevel?: string;
      xp?: number;
      attendanceRate?: number;
    }>
  ) => void;
  
  // Speaking Assessments
  saveSpeakingAssessment: (assessment: Omit<SpeakingAssessmentRecord, 'id' | 'date'>) => void;
  
  // Homework Management
  addHomework: (hw: { title: string; batch: string; dueDate: string }) => void;
  toggleHomework: (id: string) => void;

  // Notifications & Batch Updates
  notifications: NotificationItem[];
  addNotification: (item: Omit<NotificationItem, 'id' | 'createdAt' | 'read'>) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  deleteNotification: (id: string) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      currentRole: 'student',
      activeTab: 'dashboard',
      theme: 'light',
      toggleTheme: () => set((state) => ({ theme: state.theme === 'dark' ? 'light' : 'dark' })),
      setTheme: (theme) => set({ theme }),

      // Rahul Sharma (From the screenshot)
      studentName: 'Rahul Sharma',
      studentLevel: 4,
      studentBatch: 'B1-Evening',
      studentCefr: 'B1 Intermediate',
      studentXp: 420,
      studentStreak: 7,
      studentAttendance: 92,

      activePlayingGame: null,
      certificateModalOpen: false,
      customMaterials: [],
      customGames: [],
      deletedMaterialIds: [],
      deletedGameIds: [],
      deletedStudentKeys: [],

      // Initial Student Records matching Screenshot 2026-11-04 004922.png
      students: [
        {
          id: 'std-1',
          name: 'Rahul Sharma',
          batch: 'B1-Evening',
          attendance: 92,
          testMarks: '88/100',
          xp: 420,
          remarks: 'Outstanding fluency and vocabulary usage during roleplay drills. Needs slight focus on past continuous tenses.',
          cefrLevel: 'B1 Intermediate',
          email: 'rahul.sharma@example.com',
          phone: '+91 98765 43210',
        },
        {
          id: 'std-2',
          name: 'Priya Singh',
          batch: 'B1-Evening',
          attendance: 96,
          testMarks: '94/100',
          xp: 680,
          remarks: 'Consistently top performer in grammar and sentence construction. Exceptional confidence in public speaking.',
          cefrLevel: 'B2 Upper Intermediate',
          email: 'priya.singh@example.com',
        },
        {
          id: 'std-3',
          name: 'Aman Verma',
          batch: 'A2-Morning',
          attendance: 85,
          testMarks: '76/100',
          xp: 310,
          remarks: 'Needs regular practice on prepositions and past tense verb endings. Pronunciation is progressing nicely.',
          cefrLevel: 'A2 Elementary',
          email: 'aman.verma@example.com',
        },
        {
          id: 'std-4',
          name: 'Neha Gupta',
          batch: 'B2-Advanced',
          attendance: 98,
          testMarks: '95/100',
          xp: 850,
          remarks: 'Exceptional public speaking and debate skills. Ready for advanced corporate presentation scenarios.',
          cefrLevel: 'C1 Advanced',
          email: 'neha.gupta@example.com',
        },
        {
          id: 'std-5',
          name: 'Deepak Kumar',
          batch: 'A2-Morning',
          attendance: 88,
          testMarks: '80/100',
          xp: 290,
          remarks: 'Shows great enthusiasm during interactive games. Recommend daily speaking wheel practice.',
          cefrLevel: 'A2 Elementary',
          email: 'deepak.kumar@example.com',
        },
        {
          id: 'std-6',
          name: 'Simran Kaur',
          batch: 'IELTS-Batch',
          attendance: 94,
          testMarks: '91/100',
          xp: 720,
          remarks: 'Excellent grasp of phrasal verbs and academic idioms. Band score progression is on target for 7.5+.',
          cefrLevel: 'B2 Upper Intermediate',
          email: 'simran.kaur@example.com',
        },
      ],

      speakingHistory: [
        {
          id: 'spk-1',
          promptTitle: 'Introduce yourself and talk about your career goals.',
          category: 'INTERVIEW',
          transcript: "Hello, my name is Rahul Sharma. I have graduated with a degree in computer applications and currently work as a junior analyst. My long-term goal is to lead international product teams. I want to polish my English speaking skills so I can communicate confidently with global stakeholders and deliver persuasive presentations without hesitation.",
          overallScore: 88,
          fluencyScore: 86,
          grammarScore: 90,
          vocabScore: 89,
          pronunciationScore: 87,
          wordCount: 68,
          wpm: 125,
          date: 'Yesterday at 5:30 PM',
          strengths: ['Clear articulate delivery', 'Excellent use of professional vocabulary like "stakeholders" and "persuasive"'],
          corrections: [
            { original: 'graduated with a degree', corrected: 'graduated with a degree in / hold a degree in', explanation: 'Natural phrasing enhancement' }
          ]
        }
      ],

      homeworks: [
        { id: 'hw-1', title: 'Complete Verb Voltage Level 3 (50 Questions)', batch: 'B1-Evening', dueDate: 'Nov 6, 2026', completed: false },
        { id: 'hw-2', title: 'Record 2-Minute Speech: Restaurant Roleplay', batch: 'B1-Evening', dueDate: 'Nov 7, 2026', completed: true },
        { id: 'hw-3', title: 'Read PDF: B1-B2 The Great Debate (Pages 1-4)', batch: 'B1-Evening', dueDate: 'Nov 9, 2026', completed: false },
      ],

      notifications: [
        {
          id: 'notif-online-1',
          title: 'New Online Spoken English & IELTS Batch (B1–B2)',
          message: 'Live interactive online classes starting Monday. Includes daily speaking drills, AI evaluation & 100+ games access.',
          mode: 'online',
          timing: 'Mon–Fri • 7:00 PM – 8:00 PM IST',
          createdAt: 'Today',
          read: false,
        },
        {
          id: 'notif-offline-1',
          title: 'New Offline Classroom Batch — Pratap Vihar',
          message: 'Admissions open for Morning & Evening classroom batches at Sector-11, Pratap Vihar, Ghaziabad. Limited 12 seats.',
          mode: 'offline',
          timing: '10:00 AM & 5:30 PM • Ghaziabad Center',
          createdAt: 'Today',
          read: false,
        },
        {
          id: 'notif-hybrid-1',
          title: 'Weekend Fluency & Group Discussion Club',
          message: 'Special roleplay, debate & interview prep workshop available both in-center (Offline) and via Zoom (Online).',
          mode: 'hybrid',
          timing: 'Saturday • 11:00 AM IST',
          createdAt: 'Yesterday',
          read: false,
        },
      ],

      setRole: (role) => set({
        currentRole: role,
        activeTab: role === 'teacher' ? 'faculty' : 'dashboard'
      }),

      setActiveTab: (tab) => set({ activeTab: tab }),

      addXp: (amount) => set((state) => {
        const newXp = state.studentXp + amount;
        const newLevel = Math.floor(newXp / 150) + 1;
        return { studentXp: newXp, studentLevel: newLevel };
      }),

      openGame: (game) => set({ activePlayingGame: game }),
      closeGame: () => set({ activePlayingGame: null }),
      setCertificateModalOpen: (open) => set({ certificateModalOpen: open }),

      addStudent: (studentData) => set((state) => ({
        students: [
          ...state.students,
          {
            ...studentData,
            id: `std-${Date.now()}`,
          }
        ]
      })),

      updateStudent: (id, updates) => set((state) => ({
        students: state.students.map((s) => s.id === id ? { ...s, ...updates } : s)
      })),

      deleteStudent: (id) => set((state) => {
        const target = state.students.find((s) => s.id === id);
        const keysToAdd = [id];
        if (target?.email) keysToAdd.push(target.email.toLowerCase());
        return {
          students: state.students.filter((s) => s.id !== id),
          deletedStudentKeys: [...new Set([...(state.deletedStudentKeys || []), ...keysToAdd])],
        };
      }),

      syncEnrolledStudents: (enrolled) => set((state) => {
        const deleted = new Set(state.deletedStudentKeys || []);
        const existingEmails = new Set(
          state.students.map((s) => s.email?.toLowerCase()).filter(Boolean)
        );
        const existingIds = new Set(state.students.map((s) => s.id));

        const newRecords: StudentRecord[] = [];
        for (const u of enrolled) {
          const emailLower = u.email?.trim().toLowerCase();
          if (deleted.has(u.id) || (emailLower && deleted.has(emailLower))) continue;
          if (existingIds.has(u.id) || (emailLower && existingEmails.has(emailLower))) continue;

          if (emailLower) existingEmails.add(emailLower);
          existingIds.add(u.id);

          newRecords.push({
            id: u.id,
            name: u.name,
            email: emailLower,
            phone: u.mobile,
            batch: u.batch || 'B1-Evening',
            attendance: u.attendanceRate ?? 100,
            testMarks: 'Pending',
            xp: u.xp ?? 200,
            cefrLevel: u.cefrLevel || 'B1 Intermediate',
            remarks: 'Newly enrolled student. Ready for interactive speaking & grammar drills.',
          });
        }

        if (newRecords.length === 0) return state;
        return {
          students: [...state.students, ...newRecords],
        };
      }),

      saveSpeakingAssessment: (assessment) => set((state) => ({
        speakingHistory: [
          {
            ...assessment,
            id: `spk-${Date.now()}`,
            date: 'Just now',
          },
          ...state.speakingHistory
        ],
        studentXp: state.studentXp + 60,
      })),

      addHomework: (hw) => set((state) => ({
        homeworks: [
          { ...hw, id: `hw-${Date.now()}`, completed: false },
          ...state.homeworks
        ]
      })),

      toggleHomework: (id) => set((state) => ({
        homeworks: state.homeworks.map((h) => h.id === id ? { ...h, completed: !h.completed } : h)
      })),

      addMaterial: (material) => set((state) => ({
        customMaterials: [material, ...(state.customMaterials || []).filter((m) => m.id !== material.id)],
        deletedMaterialIds: (state.deletedMaterialIds || []).filter((id) => id !== material.id),
      })),

      deleteMaterial: (id) => set((state) => ({
        customMaterials: (state.customMaterials || []).filter((m) => m.id !== id),
        deletedMaterialIds: [...new Set([...(state.deletedMaterialIds || []), id])],
      })),

      updateMaterial: (id, updated) => set((state) => ({
        customMaterials: (state.customMaterials || []).map((m) => m.id === id ? { ...m, ...updated } : m),
      })),

      addGame: (game) => set((state) => ({
        customGames: [game, ...(state.customGames || []).filter((g) => g.id !== game.id)],
        deletedGameIds: (state.deletedGameIds || []).filter((id) => id !== game.id),
      })),

      deleteGame: (id) => set((state) => ({
        customGames: (state.customGames || []).filter((g) => g.id !== id),
        deletedGameIds: [...new Set([...(state.deletedGameIds || []), id])],
      })),

      updateGame: (id, updated) => set((state) => ({
        customGames: (state.customGames || []).map((g) => g.id === id ? { ...g, ...updated } : g),
      })),

      addNotification: (item) => set((state) => ({
        notifications: [
          {
            ...item,
            id: `notif-${Date.now()}`,
            createdAt: 'Just now',
            read: false,
          },
          ...(state.notifications || []),
        ],
      })),

      markNotificationRead: (id) => set((state) => ({
        notifications: (state.notifications || []).map((n) =>
          n.id === id ? { ...n, read: true } : n
        ),
      })),

      markAllNotificationsRead: () => set((state) => ({
        notifications: (state.notifications || []).map((n) => ({ ...n, read: true })),
      })),

      deleteNotification: (id) => set((state) => ({
        notifications: (state.notifications || []).filter((n) => n.id !== id),
      })),
    }),
    {
      name: 'fuzion-academy-storage',
    }
  )
);
