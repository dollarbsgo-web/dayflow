import type { DateStr, TimeStr } from '../lib/date';
import type { Rule } from '../lib/recur';

export type Priority = 'high' | 'medium' | 'low';
export type Task = {
  id: string; title: string; description: string;
  dueDate: DateStr | null; startDate: DateStr | null; startTime: TimeStr | null; endTime: TimeStr | null;
  priority: Priority; categoryId: string; project: string; tags: string[];
  reminder: number | null; rule: Rule | null; goalId: string | null;
  status: 'open' | 'done'; createdAt: number; updatedAt: number; completedAt: number | null; archivedAt: number | null;
};
export type Subtask = { id: string; taskId: string; title: string; done: boolean; order: number; createdAt: number; completedAt: number | null };
/** What makes one date of a repeating task or event differ from its series. */
export type Override = {
  id: string; parentId: string; kind: 'task' | 'event'; date: DateStr;
  completedAt?: number | null; deleted?: boolean; patch?: Record<string, unknown>; subDone?: string[];
};
export type Category = { id: string; name: string; color: string; icon: string; createdAt: number };
/** Start and end are local wall-clock strings 'YYYY-MM-DDTHH:mm'. */
export type CalEvent = {
  id: string; title: string; description: string; start: string; end: string; allDay: boolean;
  location: string; color: string; reminder: number | null; rule: Rule | null; createdAt: number; updatedAt: number;
};
export type Segment = { s: number; e: number };
export type TimeSession = {
  id: string; taskId: string | null; activity: string; categoryId: string; project: string;
  start: number; end: number; segments: Segment[]; pausedMs: number; duration: number;
  description: string; manual: boolean; createdAt: number;
};
export type FocusType = 'focus' | 'short' | 'long';
export type FocusSession = {
  id: string; taskId: string | null; taskTitle: string; type: FocusType; plannedMs: number; actualMs: number;
  start: number; end: number; segments: Segment[]; status: 'completed' | 'ended';
};
export type Habit = {
  id: string; name: string; description: string; icon: string; color: string;
  frequency: 'daily' | 'weekdays' | 'weekly'; weekdays: number[]; dailyTarget: number; weeklyTarget: number;
  reminder: TimeStr | null; createdAt: number;
};
export type HabitLog = { id: string; habitId: string; date: DateStr; count: number; completedAt: number };
export type Goal = {
  id: string; title: string; description: string; type: 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';
  startDate: DateStr; deadline: DateStr | null; target: number; current: number; unit: string; categoryId: string;
  progressFrom: 'manual' | 'tasks' | 'milestones'; createdAt: number; updatedAt: number;
};
export type Milestone = { id: string; goalId: string; title: string; done: boolean; order: number; completedAt: number | null };
export type GoalLog = { id: string; goalId: string; at: number; value: number; delta: number };
export type CheckItem = { id: string; text: string; done: boolean };
export type Note = {
  id: string; title: string; kind: 'text' | 'checklist'; content: string; items: CheckItem[]; category: string;
  pinned: boolean; archived: boolean; taskId: string | null; date: DateStr | null; createdAt: number; updatedAt: number;
};
export type Reflection = { id: DateStr; accomplished: string; wentWell: string; improve: string; tomorrow: string; createdAt: number; updatedAt: number };
export type ImportantDate = {
  id: string; title: string; date: DateStr; time: TimeStr | null; icon: string; color: string; description: string;
  reminder: number | null; yearly: boolean; createdAt: number;
};
export type Notice = { id: string; type: NoticeType; title: string; body: string; at: number; read: boolean; cleared?: boolean; link: string };
export type NoticeType = 'task' | 'event' | 'habit' | 'goal' | 'focus' | 'planning' | 'review' | 'date';
export type KV = { id: string; value: any };

export type ActiveTimer = {
  id: string; activity: string; taskId: string | null; categoryId: string; project: string; description: string;
  startedAt: number; segments: { s: number; e: number | null }[];
};
export type ActiveFocus = {
  id: string; type: FocusType; plannedMs: number; taskId: string | null; taskTitle: string; startedAt: number;
  segments: { s: number; e: number | null }[];
};

export type Tables = {
  tasks: Task; subtasks: Subtask; overrides: Override; categories: Category; events: CalEvent;
  timeSessions: TimeSession; focusSessions: FocusSession; habits: Habit; habitLogs: HabitLog;
  goals: Goal; milestones: Milestone; goalLogs: GoalLog; notes: Note; reflections: Reflection;
  importantDates: ImportantDate; notices: Notice; kv: KV;
};
export type TableName = keyof Tables;

export type SectionId = 'modules' | 'tasks' | 'schedule' | 'focus' | 'habits' | 'dates';
export type Settings = {
  name: string; avatar: string; onboarded: boolean;
  theme: 'light' | 'dark' | 'system'; accent: string; language: 'en' | 'bn';
  timeFormat: '12' | '24'; dateFormat: 'dmy' | 'mdy' | 'ymd' | 'long'; weekStart: number;
  dailyTaskTarget: number; dailyFocusTarget: number;
  focusMin: number; shortMin: number; longMin: number; longEvery: number; defaultReminder: number | null;
  notify: boolean; notifyTasks: boolean; notifyEvents: boolean; notifyHabits: boolean; notifyGoals: boolean; notifyFocus: boolean;
  planning: boolean; planningTime: TimeStr; review: boolean; reviewTime: TimeStr;
  sound: boolean; quiet: boolean; quietFrom: TimeStr; quietTo: TimeStr;
  sections: { id: SectionId; on: boolean }[];
};
