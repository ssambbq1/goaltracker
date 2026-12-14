"use client";

import Image from "next/image";
import { type AgentPersonaId } from "../../lib/agentPersonas";
import { readStoredAgentPreferences, writeStoredAgentPreferences } from "../../lib/agentPreferences";
import bestIcon from "../BEST-transparent.png";
import appIcon from "../icon3-gradient.png";
import youIcon from "../YOU-transparent.png";
import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import AddIcon from "./AddIcon";
import AgentPersonaMenu, { AgentPersonaAvatar } from "./AgentPersonaMenu";
import AppInstallButton from "./AppInstallButton";
import FriendRelationshipDiagram from "./FriendRelationshipDiagram";
import Head from "./head";
import ProgressChart, { type ProgressChartMode } from "./ProgressChart";
import ScheduledRecords from "./ScheduledRecords";
import RoutineTracker from "./RoutineTracker";
import parseKoreanDatePhrase, { removeParsedDatePhrase, type ParsedDatePhrase } from "../../lib/parseDatePhrase";

type ProgressEntry = {
  id: string;
  createdAt: number;
  value: number;
  memo: string;
};

type Goal = {
  id: string;
  title: string;
  memo: string;
  target: number;
  unit: string;
  deadline: string;
  createdAt: number;
  deletedAt?: number;
  archivedAt?: number;
  focused: boolean;
  entries: ProgressEntry[];
  scheduledEntries?: ProgressEntry[];
};

type GoalPatch = Partial<Pick<Goal, "title" | "memo" | "target" | "unit" | "deadline" | "createdAt" | "focused">>;

type GoalDraft = {
  goalId: string;
  title: string;
  memo: string;
  target: string;
  unit: string;
  startDate: string;
  deadline: string;
};

type Todo = {
  id: string;
  title: string;
  completed: boolean;
  createdAt: number;
  targetDate?: string;
  category: string;
  focused: boolean;
  deletedAt?: number;
  archivedAt?: number;
};

type RoutineMark = {
  id: string;
  routineId: string;
  date: string;
  status: "success" | "failure";
  createdAt: number;
};

type RoutineSummary = {
  id: string;
  title: string;
  memo: string;
  startDate: string;
  endDate: string;
  createdAt: number;
  deletedAt?: number;
  archivedAt?: number;
  focused: boolean;
  marks: RoutineMark[];
};

type FriendProfile = {
  loginId: string;
  displayName: string | null;
};

type Friendship = {
  id: string;
  requesterId: string;
  addresseeId: string;
  status: "pending" | "accepted" | "declined";
  createdAt: number;
  respondedAt?: number;
  friend: FriendProfile;
  direction: "sent" | "received";
};

type AssignmentKind = "goal" | "todo" | "routine";

type Assignment = {
  id: string;
  assignerId: string;
  assigneeId: string;
  kind: AssignmentKind;
  title: string;
  memo: string;
  target?: number;
  unit?: string;
  deadline?: string;
  startDate?: string;
  endDate?: string;
  targetDate?: string;
  category: string;
  status: "pending" | "accepted" | "declined";
  appliedItemId?: string;
  createdAt: number;
  respondedAt?: number;
  assigner?: FriendProfile;
  assignee?: FriendProfile;
  observed?: {
    kind: AssignmentKind;
    id: string;
    title: string;
    statusText: string;
    progressText: string;
    updatedAt?: number;
  } | null;
};

type AssignmentDetail = Assignment & {
  detail:
    | { kind: "goal"; item: Goal }
    | { kind: "todo"; item: Todo }
    | { kind: "routine"; item: RoutineSummary };
};

type AgentSettings = {
  llmModel: string;
  hasApiKey: boolean;
  apiKeyPreview?: string;
  updatedAt?: number;
  schemaMissing?: boolean;
  activeKeyId?: string;
  canManage: boolean;
  keys: AgentKeySetting[];
};

type AgentKeySetting = {
  id: string;
  llmModel: string;
  apiKeyPreview: string;
  updatedAt: number;
  isActive: boolean;
};

type AgentAction = {
  type: string;
  id?: string;
  title?: string;
  targetDate?: string;
  category?: string;
  completed?: boolean;
  focused?: boolean;
  memo?: string;
  target?: number;
  value?: number;
  unit?: string;
  goalId?: string;
  routineId?: string;
  entryId?: string;
  date?: string;
  status?: "success" | "failure";
  deadline?: string;
  startDate?: string;
  endDate?: string;
};

type AgentResponse = {
  message: string;
  actions: AgentAction[];
  applied: boolean;
  clarification?: {
    originalPrompt: string;
    question: string;
  };
  data: {
    goals: Goal[];
    todos: Todo[];
    routines: RoutineSummary[];
  };
};

type AgentChatMessage =
  | {
      id: string;
      role: "user";
      content: string;
    }
  | {
      id: string;
      role: "agent";
      response: AgentResponse;
      status?: "cancelled";
    };

type AgentConversationMessage = {
  role: "user" | "agent";
  content: string;
};

type TrackerView = "list" | "todo" | "routine" | "archive" | "bin" | "detail" | "user";
type AgentSelectedList = "goal" | "todo" | "routine" | "archive" | "bin";
type AppLanguage = "en" | "ko";
type SortDirection = "asc" | "desc";
type GoalSortKey = "manual" | "startDate" | "deadline" | "latestRecord" | "progress";
type TodoSortKey = "manual" | "createdAt" | "targetDate";
type TodoDisplayMode = "list" | "calendar";
type GoalChartModeById = Record<string, ProgressChartMode>;
type BrowserSpeechRecognitionAlternative = {
  transcript: string;
};

type BrowserSpeechRecognitionResult = {
  isFinal: boolean;
  [index: number]: BrowserSpeechRecognitionAlternative;
};

type BrowserSpeechRecognitionEvent = {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: BrowserSpeechRecognitionResult;
  };
};

type BrowserSpeechRecognitionErrorEvent = {
  error: string;
};

type BrowserSpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onend: (() => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  abort: () => void;
  start: () => void;
  stop: () => void;
};

type BrowserSpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

type SpeechRecognitionWindow = Window &
  typeof globalThis & {
    SpeechRecognition?: BrowserSpeechRecognitionConstructor;
    webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
  };

const AGENT_VOICE_AUTO_RUN_DELAY_MS = 3200;
const AGENT_VOICE_RESTART_DELAY_MS = 160;
const AGENT_VOICE_ERROR_RESTART_DELAY_MS = 700;

type Session = {
  loginId: string | null;
  displayLoginId?: string | null;
  displayName: string | null;
  isAdmin?: boolean;
  aiEnabled?: boolean;
  aiAccessSchemaMissing?: boolean;
};

type AdminUser = {
  loginId: string;
  displayName: string | null;
  googleEmail: string | null;
  isAdmin: boolean;
  aiEnabled: boolean;
  hasApiKey: boolean;
  apiKeyCount: number;
  activeModel: string;
  createdAt: number;
  lastLoginAt: number;
};

type Announcement = {
  id: string;
  senderId: string;
  message: string;
  targetUserIds: string[] | null;
  createdAt: number;
};

type NavigationState = {
  boostMastery: true;
  view: TrackerView;
  goalId: string | null;
};

type NavDragState = {
  pointerId: number;
  startX: number;
  scrollLeft: number;
  didMove: boolean;
};

type NavItemDragState = {
  pointerId: number;
  itemId: TrackerView;
  startX: number;
  startY: number;
  didLongPress: boolean;
};

type ReorderLongPressState = {
  pointerId: number;
  startX: number;
  startY: number;
  didLongPress: boolean;
  card: HTMLElement;
  captureTarget: HTMLElement;
};

type ScrollLockState = {
  scrollY: number;
  bodyOverflow: string;
  bodyPosition: string;
  bodyTop: string;
  bodyWidth: string;
  bodyTouchAction: string;
  documentOverscrollBehavior: string;
};

type ScreenSwipeState = {
  pointerId: number;
  startX: number;
  startY: number;
  didSwipe: boolean;
};

type ConfettiParticle = {
  id: string;
  left: number;
  size: number;
  x: number;
  rotate: number;
  delay: number;
  duration: number;
  color: string;
};

const emptyGoalForm = {
  title: "",
  memo: "",
  target: "100",
  unit: "units",
  startDate: toDateInputValue(),
  deadline: "",
};

const NAVIGATION_STORAGE_KEY = "boost-mastery.navigation";
const NAV_MENU_ORDER_STORAGE_KEY = "boost-mastery.nav-menu-order";
const THEME_STORAGE_KEY = "boost-mastery.theme";
const LANGUAGE_STORAGE_KEY = "boost-mastery.language";
const AGENT_ENABLED_STORAGE_KEY = "boost-mastery.agent-enabled";
const GOAL_SORT_KEY_STORAGE_KEY = "boost-mastery.goal-sort-key";
const GOAL_SORT_DIRECTION_STORAGE_KEY = "boost-mastery.goal-sort-direction";
const GOAL_CHART_MODES_STORAGE_KEY = "boost-mastery.goal-chart-modes";
const TODO_SORT_KEY_STORAGE_KEY = "boost-mastery.todo-sort-key";
const TODO_SORT_DIRECTION_STORAGE_KEY = "boost-mastery.todo-sort-direction";
const TODO_DISPLAY_MODE_STORAGE_KEY = "boost-mastery.todo-display-mode";
const TODO_CATEGORY_FILTER_STORAGE_KEY = "boost-mastery.todo-category-filter";
const TODO_CATEGORY_ORDER_STORAGE_KEY = "boost-mastery.todo-category-order";
const ADMIN_USER_LIST_EXPANDED_STORAGE_KEY = "boost-mastery.admin-user-list-expanded";
const ADMIN_AGENT_SETTINGS_EXPANDED_STORAGE_KEY = "boost-mastery.admin-agent-settings-expanded";
const DISMISSED_ANNOUNCEMENTS_STORAGE_KEY = "boost-mastery.dismissed-announcements";
const UNCATEGORIZED_TODO_CATEGORY_KEY = "__boostmaster_uncategorized_todo__";
const DEFAULT_NAV_MENU_ORDER: TrackerView[] = ["list", "todo", "routine"];
const SWIPE_NAVIGATION_ORDER: TrackerView[] = DEFAULT_NAV_MENU_ORDER;
const NAV_ITEM_LONG_PRESS_MS = 450;
const NAV_ITEM_DRAG_CANCEL_DISTANCE = 10;
const LIST_REORDER_LONG_PRESS_MS = 450;
const LIST_REORDER_DRAG_CANCEL_DISTANCE = 10;
const SWIPE_MIN_DISTANCE = 72;
const SWIPE_MAX_VERTICAL_DRIFT = 56;
const confettiColors = ["#32684b", "#f59e0b", "#ef4444", "#0ea5e9", "#98c6a8"];

const UI_TEXT = {
  en: {
    appName: "BoostMaster",
    tagline: "Daily growth habits",
    goalList: "Goals",
    goalShort: "Goals",
    todoList: "Tasks",
    todoShort: "Tasks",
    routineList: "Habits",
    routineShort: "Habits",
    archive: "Archive",
    bin: "Bin",
    goalDetail: "Goal detail",
    user: "User",
    add: "ADD+",
    save: "SAVE",
    saveTitle: "Save",
    cancel: "Cancel",
    close: "Close",
    delete: "Delete",
    edit: "Edit",
    empty: "EMPTY",
    emptyBin: "Empty bin",
    restore: "Restore",
    moveToBin: "Move to bin",
    deleteForever: "Delete forever",
    all: "All",
    listView: "List view",
    calendarView: "Calendar view",
    category: "Category",
    noCategory: "No category",
    target: "Target",
    targetDate: "Target date",
    progress: "Progress",
    current: "Current",
    unit: "Unit",
    memo: "Memo",
    expandMemo: "Expand",
    collapseMemo: "Collapse",
    editing: "Editing",
    start: "Start",
    deadline: "Deadline",
    latest: "Latest",
    none: "none",
    notSet: "not set",
    progressChart: "Progress chart",
    progressChartHint: "Records are plotted by saved date. Use value mode for balance/current-state records, or cumulative mode for delta records.",
    chartValueMode: "Value mode",
    chartRawValue: "Record value",
    chartCumulativeValue: "Cumulative",
    recordHistory: "Record history",
    addGoal: "Add goal",
    addTodo: "Add task",
    addProgressRecord: "Add progress record",
    goalName: "Goal name",
    goalMemo: "Goal memo",
    todo: "Task",
    noGoals: "No goals yet. Add the first goal to start tracking.",
    noTodos: "No tasks yet. Add a simple task to keep it on the list.",
    noTodosForCategory: "No tasks match the selected categories.",
    noTodosForDate: "No tasks",
    noProgress: "No progress records yet. Add a record to draw the chart.",
    noRecords: "No records yet. Saved records will be written with their date.",
    noMemo: "No memo",
    archived: "Archived",
    deleted: "Deleted",
    unknown: "unknown",
    archivedEmpty: "Archived items will appear here.",
    deletedEmpty: "Deleted items will appear here.",
    completed: "Completed",
    cancelCompleted: "Undo complete",
    notCompleted: "Not completed",
    remainingDays: "Remaining",
    lastProgress: "Last progress",
    emptyBinTitle: "Empty bin?",
    emptyBinConfirm: (count: number) => `Delete ${count} item${count === 1 ? "" : "s"} forever. This cannot be undone.`,
  },
  ko: {
    appName: "부스트마스터",
    tagline: "매일 성장하는 습관",
    goalList: "목표",
    goalShort: "목표",
    todoList: "단순 할일",
    todoShort: "할일",
    routineList: "습관",
    routineShort: "습관",
    archive: "저장소",
    bin: "휴지통",
    goalDetail: "목표 상세",
    user: "사용자",
    add: "추가+",
    save: "저장",
    saveTitle: "저장",
    cancel: "취소",
    close: "닫기",
    delete: "삭제",
    edit: "수정",
    empty: "비우기",
    emptyBin: "휴지통 비우기",
    restore: "복원",
    moveToBin: "휴지통으로 이동",
    deleteForever: "영구 삭제",
    all: "전체",
    listView: "리스트 보기",
    calendarView: "캘린더 보기",
    category: "카테고리",
    noCategory: "무제",
    target: "목표",
    targetDate: "목표일",
    progress: "진행률",
    current: "현재",
    unit: "단위",
    memo: "메모",
    expandMemo: "펼치기",
    collapseMemo: "접기",
    editing: "수정중",
    start: "시작",
    deadline: "마감",
    latest: "최근",
    none: "없음",
    notSet: "미설정",
    progressChart: "진행 그래프",
    progressChartHint: "저장한 날짜 기준으로 기록이 표시됩니다. 잔액/현재상태 기록은 기록값, 변화량 기록은 누적값을 사용하세요.",
    chartValueMode: "그래프 값",
    chartRawValue: "기록값",
    chartCumulativeValue: "누적값",
    recordHistory: "기록 내역",
    addGoal: "목표 추가",
    addTodo: "할일 추가",
    addProgressRecord: "진행 기록 추가",
    goalName: "목표 이름",
    goalMemo: "목표 메모",
    todo: "할일",
    noGoals: "아직 목표가 없습니다. 첫 목표를 추가해 추적을 시작하세요.",
    noTodos: "아직 할일이 없습니다. 단순 할일을 추가하세요.",
    noTodosForCategory: "선택한 카테고리에 해당하는 할일이 없습니다.",
    noTodosForDate: "할일 없음",
    noProgress: "아직 진행 기록이 없습니다. 기록을 추가하면 그래프가 표시됩니다.",
    noRecords: "아직 기록이 없습니다. 저장한 기록은 날짜와 함께 표시됩니다.",
    noMemo: "메모 없음",
    archived: "저장됨",
    deleted: "삭제됨",
    unknown: "알 수 없음",
    archivedEmpty: "저장한 항목이 여기에 표시됩니다.",
    deletedEmpty: "삭제한 항목이 여기에 표시됩니다.",
    completed: "완료",
    cancelCompleted: "완료 취소",
    notCompleted: "미완료",
    remainingDays: "잔여일",
    lastProgress: "최근 진행",
    emptyBinTitle: "휴지통을 비울까요?",
    emptyBinConfirm: (count: number) => `${count}개 항목을 영구 삭제합니다. 이 작업은 되돌릴 수 없습니다.`,
  },
} as const;

async function fetchSession() {
  const response = await fetch("/api/auth/session", { cache: "no-store" });
  if (!response.ok) throw new Error("Failed to load session");
  return (await response.json()) as Session;
}

async function fetchBootstrap() {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 6000);

  try {
    const response = await fetch("/api/bootstrap", {
      cache: "no-store",
      signal: controller.signal,
    });
    const data = (await response.json()) as {
      error?: string;
      session?: Session;
      goals?: Goal[];
      todos?: Todo[];
      routines?: RoutineSummary[];
    };
    if (!response.ok || !data.session) throw new Error(data.error || "Failed to load app data");
    return {
      session: data.session,
      goals: Array.isArray(data.goals) ? data.goals : [],
      todos: Array.isArray(data.todos) ? data.todos : [],
      routines: Array.isArray(data.routines) ? data.routines : [],
    };
  } finally {
    window.clearTimeout(timeout);
  }
}

async function fetchInitialData() {
  try {
    return await fetchBootstrap();
  } catch {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        (async () => {
          const session = await fetchSession();
          if (!session.loginId) return { session, goals: [], todos: [], routines: [] };
          const [goals, todos, routines] = await Promise.all([fetchGoals(), fetchTodos(), fetchRoutines()]);
          return { session, goals, todos, routines };
        })(),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new Error("Initial data request timed out")), 6000);
        }),
      ]);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }
}

async function fetchAgentSettings() {
  const response = await fetch("/api/agent/settings", { cache: "no-store" });
  const data = (await response.json()) as { error?: string; settings?: AgentSettings };
  if (!response.ok || !data.settings) throw new Error(data.error || "Failed to load agent settings");
  return data.settings;
}

async function saveAgentSettings(input: {
  llmModel: string;
  apiKey?: string;
  clearApiKey?: boolean;
  activeKeyId?: string;
  updateKeyId?: string;
  deleteKeyId?: string;
}) {
  const response = await fetch("/api/agent/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await response.json()) as { error?: string; settings?: AgentSettings };
  if (!response.ok || !data.settings) throw new Error(data.error || "Failed to save agent settings");
  return data.settings;
}

async function fetchAdminUsers() {
  const response = await fetch("/api/admin/users", { cache: "no-store" });
  const data = (await response.json()) as { error?: string; users?: AdminUser[]; aiAccessSchemaMissing?: boolean };
  if (!response.ok || !data.users) throw new Error(data.error || "Failed to load admin users");
  return {
    users: data.users,
    aiAccessSchemaMissing: Boolean(data.aiAccessSchemaMissing),
  };
}

async function saveAdminUserAiAccess(loginId: string, aiEnabled: boolean) {
  const response = await fetch("/api/admin/users", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ loginId, aiEnabled }),
  });
  const data = (await response.json()) as { error?: string; users?: AdminUser[]; aiAccessSchemaMissing?: boolean };
  if (!response.ok || !data.users) throw new Error(data.error || "Failed to update AI access");
  return {
    users: data.users,
    aiAccessSchemaMissing: Boolean(data.aiAccessSchemaMissing),
  };
}

async function fetchAnnouncements() {
  const response = await fetch("/api/announcements", { cache: "no-store" });
  const data = (await response.json()) as { error?: string; announcements?: Announcement[]; schemaMissing?: boolean };
  if (!response.ok || !data.announcements) throw new Error(data.error || "Failed to load announcements");
  return {
    announcements: data.announcements,
    schemaMissing: Boolean(data.schemaMissing),
  };
}

async function sendAnnouncement(input: { message: string; targetUserIds: string[] | null }) {
  const response = await fetch("/api/announcements", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await response.json()) as { error?: string; announcement?: Announcement };
  if (!response.ok || !data.announcement) throw new Error(data.error || "Failed to send announcement");
  return data.announcement;
}

function getAgentSelectedList(view: TrackerView): AgentSelectedList {
  if (view === "todo" || view === "routine" || view === "archive" || view === "bin") return view;
  return "goal";
}

async function runAgentRequest(
  prompt: string,
  apply: boolean,
  selectedList: AgentSelectedList,
  conversationHistory: AgentConversationMessage[],
  persona: AgentPersonaId,
) {
  const response = await fetch("/api/agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, apply, selectedList, conversationHistory, persona }),
  });
  const data = (await response.json()) as { error?: string } & Partial<AgentResponse>;
  if (!response.ok || !data.message || !data.data || !Array.isArray(data.actions)) {
    throw new Error(data.error || "Failed to run agent");
  }
  return data as AgentResponse;
}

function buildAgentConversationHistory(messages: AgentChatMessage[], limit = 10): AgentConversationMessage[] {
  return messages.slice(-limit).map((message) =>
    message.role === "user"
      ? { role: "user", content: message.content }
      : { role: "agent", content: message.response.message },
  );
}

async function applyAgentActionRequest(actions: AgentAction[]) {
  const response = await fetch("/api/agent/actions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ actions }),
  });
  const data = (await response.json()) as { error?: string } & Partial<AgentResponse>;
  if (!response.ok || !data.message || !data.data || !Array.isArray(data.actions)) {
    throw new Error(data.error || "Failed to apply agent actions");
  }
  return data as AgentResponse;
}

function normalizeAgentSpeechTranscript(transcript: string) {
  return transcript.replace(/\s+/g, " ").trim();
}

function appendAgentSpeechTranscript(baseTranscript: string, nextTranscript: string) {
  const base = normalizeAgentSpeechTranscript(baseTranscript);
  const next = normalizeAgentSpeechTranscript(nextTranscript);
  if (!base) return next;
  if (!next || base === next || base.endsWith(next)) return base;
  if (next.startsWith(base)) return next;

  const baseWords = base.split(" ");
  const nextWords = next.split(" ");
  const maxWordOverlap = Math.min(baseWords.length, nextWords.length);
  for (let count = maxWordOverlap; count > 0; count -= 1) {
    if (baseWords.slice(-count).join(" ") === nextWords.slice(0, count).join(" ")) {
      return normalizeAgentSpeechTranscript(`${base} ${nextWords.slice(count).join(" ")}`);
    }
  }

  const maxCharacterOverlap = Math.min(base.length, next.length);
  for (let count = maxCharacterOverlap; count > 0; count -= 1) {
    if (base.endsWith(next.slice(0, count))) {
      return normalizeAgentSpeechTranscript(`${base}${next.slice(count)}`);
    }
  }

  return normalizeAgentSpeechTranscript(`${base} ${next}`);
}

function mergeAgentSpeechTranscripts(transcripts: string[]) {
  return transcripts.reduce((merged, transcript) => appendAgentSpeechTranscript(merged, transcript), "");
}

function buildClarifiedAgentPrompt(originalPrompt: string, question: string, answer: string) {
  return [
    "The user is clarifying an earlier agent request. Combine the original request and the clarification answer, then execute the combined intent.",
    `Original request: ${originalPrompt}`,
    `Clarification question: ${question}`,
    `Clarification answer: ${answer}`,
    `Combined command: ${originalPrompt}`,
    `Use the clarification answer to resolve the missing detail in the original request: ${answer}`,
  ].join("\n");
}

function isAgentClarificationCancel(prompt: string) {
  return /^(cancel|never mind|stop|취소|그만|아니|아니요|중지)$/i.test(prompt.trim());
}

function extendAgentClarificationHistory(originalPrompt: string, answer: string) {
  return `${originalPrompt}\nAdditional clarification: ${answer}`;
}

function getAgentSpeechMessage(response: AgentResponse, language: AppLanguage) {
  if (!response.clarification) return response.message;

  return /tasks?|todos?|goals?|habits?|routines?|\uD560\s*\uC77C|\uBAA9\uD45C|\uC2B5\uAD00|\uB8E8\uD2F4/.test(
    response.message,
  )
    ? language === "ko"
      ? "어느 목록인가요?"
      : "Which list?"
    : language === "ko"
      ? "조금 더 알려주세요."
      : "Please clarify.";
}

function scoreAgentSpeechVoice(voice: SpeechSynthesisVoice, targetLanguage: AppLanguage) {
  const name = voice.name.toLowerCase();
  const language = voice.lang.toLowerCase();
  const targetPrefix = targetLanguage === "ko" ? "ko" : "en";
  let score = 0;

  if (language.startsWith(targetPrefix)) score += 80;
  if (language === (targetLanguage === "ko" ? "ko-kr" : "en-us")) score += 16;
  if (/natural|neural|premium|online|enhanced/.test(name)) score += 40;
  if (/microsoft|google|apple/.test(name)) score += 12;
  if (/aria|jenny|guy|ava|andrew|emma|brian|samantha|yuna|sora|sunhi|heami/.test(name)) score += 10;
  if (voice.localService) score += 2;
  if (!language.startsWith(targetPrefix)) score -= 100;

  return score;
}

function selectAgentSpeechVoice(voices: SpeechSynthesisVoice[], targetLanguage: AppLanguage) {
  return voices
    .filter((voice) => voice.lang.toLowerCase().startsWith(targetLanguage === "ko" ? "ko" : "en"))
    .sort((left, right) => scoreAgentSpeechVoice(right, targetLanguage) - scoreAgentSpeechVoice(left, targetLanguage))[0];
}

function waitForSpeechVoices() {
  if (!("speechSynthesis" in window)) return Promise.resolve<SpeechSynthesisVoice[]>([]);

  const voices = window.speechSynthesis.getVoices();
  if (voices.length > 0) return Promise.resolve(voices);

  return new Promise<SpeechSynthesisVoice[]>((resolve) => {
    const timeout = window.setTimeout(() => {
      window.speechSynthesis.onvoiceschanged = null;
      resolve(window.speechSynthesis.getVoices());
    }, 600);

    window.speechSynthesis.onvoiceschanged = () => {
      window.clearTimeout(timeout);
      window.speechSynthesis.onvoiceschanged = null;
      resolve(window.speechSynthesis.getVoices());
    };
  });
}

async function login(loginId: string, password: string) {
  const response = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ loginId, password }),
  });
  const data = (await response.json()) as { error?: string; loginId?: string };
  if (!response.ok || !data.loginId) throw new Error(data.error || "Failed to login");
  return data.loginId;
}

async function signup(loginId: string, password: string, displayName: string) {
  const response = await fetch("/api/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ loginId, password, displayName }),
  });
  const data = (await response.json()) as { error?: string; loginId?: string };
  if (!response.ok || !data.loginId) throw new Error(data.error || "Failed to sign up");
  return data.loginId;
}

async function updateAccountDisplayName(displayName: string) {
  const response = await fetch("/api/auth/account", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ displayName }),
  });
  const data = (await response.json()) as { error?: string; displayName?: string | null };
  if (!response.ok) throw new Error(data.error || "Failed to update nickname");
  return data.displayName ?? "";
}

async function logout() {
  const response = await fetch("/api/auth/logout", { method: "POST" });
  if (!response.ok) throw new Error("Failed to logout");
}

async function deleteAccount(password: string) {
  const response = await fetch("/api/auth/account", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const data = (await response.json()) as { error?: string; ok?: boolean };
  if (!response.ok) throw new Error(data.error || "Failed to delete account");
}

function formatDate(ts: number) {
  return new Intl.DateTimeFormat("ko-KR", {
    dateStyle: "medium",
  }).format(new Date(ts));
}

const PROGRESS_VALUE_PRECISION = 1_000_000_000;

function normalizeProgressValue(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * PROGRESS_VALUE_PRECISION) / PROGRESS_VALUE_PRECISION;
}

function clampProgress(value: number, target: number, startValue = 0) {
  if (!Number.isFinite(value) || !Number.isFinite(target) || !Number.isFinite(startValue)) return 0;

  const range = target - startValue;
  if (range === 0) return value === target ? 100 : 0;

  return Math.max(0, Math.round(((value - startValue) / range) * 100));
}

function getLatestEntry(entries: ProgressEntry[]) {
  return entries.reduce<ProgressEntry | null>(
    (latest, entry) => (!latest || entry.createdAt > latest.createdAt ? entry : latest),
    null,
  );
}

function getSortDirectionMultiplier(direction: SortDirection) {
  return direction === "asc" ? 1 : -1;
}

function compareNullableValues(left: number | string | null, right: number | string | null, direction: SortDirection) {
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  if (left === right) return 0;
  return (left < right ? -1 : 1) * getSortDirectionMultiplier(direction);
}

function sortWithStableFallback<T extends { id: string }>(
  items: T[],
  getValue: (item: T) => number | string | null,
  direction: SortDirection,
) {
  return items
    .map((item, index) => ({ item, index }))
    .sort((left, right) => {
      const compared = compareNullableValues(getValue(left.item), getValue(right.item), direction);
      return compared || left.index - right.index;
    })
    .map(({ item }) => item);
}

function getGoalChartEntries(entries: ProgressEntry[], mode: ProgressChartMode) {
  const sorted = entries.slice().sort((left, right) => left.createdAt - right.createdAt);

  return sorted.reduce<Array<ProgressEntry & { chartValue: number }>>((items, entry) => {
    const previousValue = items.at(-1)?.chartValue ?? 0;
    items.push({
      ...entry,
      chartValue: normalizeProgressValue(mode === "cumulative" ? previousValue + entry.value : entry.value),
    });
    return items;
  }, []);
}

function getGoalCurrentValue(goal: Goal, mode: ProgressChartMode) {
  return getGoalChartEntries(goal.entries, mode).at(-1)?.chartValue ?? 0;
}

function getGoalProgressValue(goal: Goal, mode: ProgressChartMode = "raw") {
  const chartEntries = getGoalChartEntries(goal.entries, mode);
  const current = chartEntries.at(-1)?.chartValue ?? 0;
  const first = chartEntries[0];
  const startValue = first && (first.chartValue < 0 || goal.target <= 0) ? first.chartValue : 0;
  return clampProgress(current, goal.target, startValue);
}

function parseDeadlineEnd(deadline: string) {
  if (!deadline) return null;
  const timestamp = new Date(`${deadline}T23:59:59.999`).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

function MiniGoalProgressChart({ goal, mode, label }: { goal: Goal; mode: ProgressChartMode; label: string }) {
  const [todayTs] = useState(() => Date.now());
  const chartEntries = getGoalChartEntries(goal.entries, mode);
  const scheduledEntries = goal.scheduledEntries ?? [];
  const width = 192;
  const height = 72;
  const padding = { top: 1, right: 6, bottom: 1, left: 6 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const deadlineTs = parseDeadlineEnd(goal.deadline);
  const times = [
    goal.createdAt,
    todayTs,
    ...(deadlineTs === null ? [] : [deadlineTs]),
    ...chartEntries.map((entry) => entry.createdAt),
    ...scheduledEntries.map((entry) => entry.createdAt),
  ];
  const minTs = Math.min(...times);
  const maxTs = Math.max(...times);
  const values = [0, goal.target, ...chartEntries.map((entry) => entry.chartValue), ...scheduledEntries.map((entry) => entry.value)];
  const rawMinValue = Math.min(...values);
  const rawMaxValue = Math.max(...values);
  const rawValueRange = rawMaxValue - rawMinValue || Math.max(Math.abs(rawMaxValue), 1);
  const yMin = rawMinValue - rawValueRange * 0.08;
  const yMax = rawMaxValue + rawValueRange * 0.08;
  const yRange = yMax - yMin || 1;

  function xFor(ts: number) {
    if (maxTs === minTs) return padding.left + plotWidth / 2;
    return padding.left + ((ts - minTs) / (maxTs - minTs)) * plotWidth;
  }

  function yFor(value: number) {
    return padding.top + plotHeight - ((value - yMin) / yRange) * plotHeight;
  }

  const linePath = chartEntries
    .map((entry, index) => `${index === 0 ? "M" : "L"} ${xFor(entry.createdAt)} ${yFor(entry.chartValue)}`)
    .join(" ");
  const baselineY = yFor(0);
  const areaPath = linePath
    ? `${linePath} L ${xFor(chartEntries.at(-1)?.createdAt ?? minTs)} ${baselineY} L ${xFor(
        chartEntries[0].createdAt,
      )} ${baselineY} Z`
    : "";
  const targetY = yFor(goal.target);
  const todayX = xFor(todayTs);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className="block h-[4.5rem] w-48 shrink-0"
    >
      <rect x={0.5} y={0.5} width={width - 1} height={height - 1} rx="6" fill="none" className="stroke-stone-200" strokeWidth="1" />
      <line
        x1={padding.left}
        x2={padding.left + plotWidth}
        y1={targetY}
        y2={targetY}
        className="goal-chart-target-line"
        stroke="var(--chart-target)"
        strokeDasharray="4 4"
        strokeWidth="1.5"
      />
      <line
        x1={todayX}
        x2={todayX}
        y1={padding.top}
        y2={padding.top + plotHeight}
        className="goal-chart-today-line"
        stroke="var(--chart-today)"
        strokeDasharray="3 4"
        strokeWidth="1.5"
      />
      {areaPath && <path d={areaPath} fill="var(--chart-primary-fill-start)" opacity="0.2" />}
      {linePath ? (
        <path
          d={linePath}
          fill="none"
          stroke="var(--chart-primary)"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2.5"
        />
      ) : (
        <line
          x1={padding.left}
          x2={padding.left + plotWidth}
          y1={baselineY}
          y2={baselineY}
          className="stroke-stone-300"
          strokeDasharray="3 4"
          strokeWidth="1.5"
        />
      )}
      {chartEntries.map((entry) => (
        <circle key={entry.id} cx={xFor(entry.createdAt)} cy={yFor(entry.chartValue)} r="2.5" fill="var(--chart-primary)" />
      ))}
      {scheduledEntries.map((entry) => (
        <circle key={entry.id} cx={xFor(entry.createdAt)} cy={yFor(entry.value)} r="2.5" fill="white" stroke="gray" strokeWidth="1.5">
          <title>{`${formatDate(entry.createdAt)}: ${entry.value} ${goal.unit}`}</title>
        </circle>
      ))}
    </svg>
  );
}

function getGoalSortValue(goal: Goal, sortKey: GoalSortKey, progressMode: ProgressChartMode) {
  if (sortKey === "startDate") return goal.createdAt;
  if (sortKey === "deadline") return /^\d{4}-\d{2}-\d{2}$/.test(goal.deadline) ? goal.deadline : null;
  if (sortKey === "latestRecord") return getLatestEntry(goal.entries)?.createdAt ?? null;
  if (sortKey === "progress") return getGoalProgressValue(goal, progressMode);
  return null;
}

function sortGoals(
  goals: Goal[],
  sortKey: GoalSortKey,
  direction: SortDirection,
  getProgressMode: (goal: Goal) => ProgressChartMode,
) {
  return sortKey === "manual"
    ? goals
    : sortWithStableFallback(goals, (goal) => getGoalSortValue(goal, sortKey, getProgressMode(goal)), direction);
}

function getTodoSortValue(todo: Todo, sortKey: TodoSortKey) {
  if (sortKey === "createdAt") return todo.createdAt;
  if (sortKey === "targetDate") return todo.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(todo.targetDate) ? todo.targetDate : null;
  return null;
}

function sortTodos(todos: Todo[], sortKey: TodoSortKey, direction: SortDirection) {
  const sortedTodos =
    sortKey === "manual" ? todos : sortWithStableFallback(todos, (todo) => getTodoSortValue(todo, sortKey), direction);

  return [...sortedTodos.filter((todo) => !todo.completed), ...sortedTodos.filter((todo) => todo.completed)];
}

function getTodoCategoryKey(todo: Pick<Todo, "category">) {
  return todo.category.trim() || UNCATEGORIZED_TODO_CATEGORY_KEY;
}

function getTodoCategoryLabel(categoryKey: string, language: AppLanguage) {
  return categoryKey === UNCATEGORIZED_TODO_CATEGORY_KEY ? UI_TEXT[language].noCategory : categoryKey;
}

function isSortDirection(value: string | null): value is SortDirection {
  return value === "asc" || value === "desc";
}

function isGoalSortKey(value: string | null): value is GoalSortKey {
  return value === "manual" || value === "startDate" || value === "deadline" || value === "latestRecord" || value === "progress";
}

function isTodoSortKey(value: string | null): value is TodoSortKey {
  return value === "manual" || value === "createdAt" || value === "targetDate";
}

function isTodoDisplayMode(value: string | null): value is TodoDisplayMode {
  return value === "list" || value === "calendar";
}

function isProgressChartMode(value: unknown): value is ProgressChartMode {
  return value === "raw" || value === "cumulative";
}

function toDateInputValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function toMonthInputValue(date = new Date()) {
  return toDateInputValue(date).slice(0, 7);
}

function addDaysToDate(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function addMonthsToMonthValue(monthValue: string, months: number) {
  const [year, month] = monthValue.split("-").map(Number);
  return toMonthInputValue(new Date(year, month - 1 + months, 1));
}

function formatCalendarMonth(monthValue: string, language: AppLanguage) {
  const [year, month] = monthValue.split("-").map(Number);
  return new Intl.DateTimeFormat(language === "ko" ? "ko-KR" : "en-US", {
    year: "numeric",
    month: "long",
  }).format(new Date(year, month - 1, 1));
}

function getCalendarDates(monthValue: string) {
  const [year, month] = monthValue.split("-").map(Number);
  const firstDate = new Date(year, month - 1, 1);
  const calendarStart = addDaysToDate(firstDate, -firstDate.getDay());
  return Array.from({ length: 42 }, (_, index) => {
    const date = addDaysToDate(calendarStart, index);
    const iso = toDateInputValue(date);
    return {
      iso,
      day: date.getDate(),
      isCurrentMonth: iso.slice(0, 7) === monthValue,
      isToday: iso === toDateInputValue(),
    };
  });
}

function parseDateInputValue(value: string) {
  const timestamp = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`).getTime() : NaN;
  return Number.isFinite(timestamp) ? timestamp : Date.now();
}

function getTodoTargetStatus(targetDate: string | undefined, language: AppLanguage = "en", completed = false) {
  if (!targetDate || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    return language === "ko" ? "목표일 미설정" : "Target not set";
  }

  if (completed) return `${UI_TEXT[language].target}: ${targetDate}`;

  return `${UI_TEXT[language].target}: ${targetDate} · ${getTodoTargetTiming(targetDate, language)}`;
}

function getTodoTargetTiming(targetDate: string, language: AppLanguage = "en") {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return language === "ko" ? "목표일 필요" : "target date required";

  const timingState = getTodoTargetTimingState(targetDate);
  if (timingState === "future") {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(`${targetDate}T00:00:00`);
    const diffDays = Math.round((target.getTime() - today.getTime()) / 86_400_000);
    return language === "ko" ? `${diffDays}일 남음` : `${diffDays} day${diffDays === 1 ? "" : "s"} left`;
  }

  if (timingState === "past") {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(`${targetDate}T00:00:00`);
    const delayedDays = Math.abs(Math.round((target.getTime() - today.getTime()) / 86_400_000));
    return language === "ko" ? `${delayedDays}일 지연` : `${delayedDays} day${delayedDays === 1 ? "" : "s"} delayed`;
  }

  return language === "ko" ? "오늘까지" : "due today";
}

function getTodoTargetTimingState(targetDate: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return "unset";

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${targetDate}T00:00:00`);
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86_400_000);

  if (diffDays > 0) return "future";
  if (diffDays < 0) return "past";
  return "today";
}

function hasTodoTargetDate(todo: Todo): todo is Todo & { targetDate: string } {
  return Boolean(todo.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(todo.targetDate));
}

function formatTodoCalendarTitle(title: string) {
  const trimmed = title.trim();
  return trimmed.length > 18 ? `${trimmed.slice(0, 18).trimEnd()}.` : trimmed;
}

function toGoalDraft(goal: Goal): GoalDraft {
  return {
    goalId: goal.id,
    title: goal.title,
    memo: goal.memo,
    target: String(goal.target),
    unit: goal.unit,
    startDate: toDateInputValue(new Date(goal.createdAt)),
    deadline: goal.deadline,
  };
}

function moveToIndex<T>(items: T[], fromIndex: number, toIndex: number) {
  if (fromIndex < 0 || toIndex < 0 || toIndex >= items.length || fromIndex === toIndex) return items;
  const nextItems = [...items];
  const [item] = nextItems.splice(fromIndex, 1);
  nextItems.splice(toIndex, 0, item);
  return nextItems;
}

function updateTodoCompletionAndMoveCompletedLast(todos: Todo[], todoIds: string[], completed: boolean) {
  const todoIdSet = new Set(todoIds);
  const updatedTodos = todos.map((todo) => (todoIdSet.has(todo.id) ? { ...todo, completed } : todo));
  if (!completed) return updatedTodos;

  return [...updatedTodos.filter((todo) => !todoIdSet.has(todo.id)), ...updatedTodos.filter((todo) => todoIdSet.has(todo.id))];
}

function pseudoRandom(seed: number) {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

function makeNavigationState(view: TrackerView, goalId: string | null): NavigationState {
  return {
    boostMastery: true,
    view,
    goalId: view === "detail" ? goalId : null,
  };
}

function isNavigationState(value: unknown): value is NavigationState {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    record.boostMastery === true &&
    typeof record.view === "string" &&
    ["list", "todo", "routine", "archive", "bin", "detail", "user"].includes(record.view)
  );
}

function navigationKey(state: NavigationState) {
  return `${state.view}:${state.goalId ?? ""}`;
}

function readStoredNavigationState() {
  try {
    const stored = window.localStorage.getItem(NAVIGATION_STORAGE_KEY);
    if (!stored) return null;
    const parsed = JSON.parse(stored) as unknown;
    return isNavigationState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredNavigationState(state: NavigationState) {
  try {
    window.localStorage.setItem(NAVIGATION_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore unavailable storage. Browser history still works for the current session.
  }
}

function clearStoredNavigationState() {
  try {
    window.localStorage.removeItem(NAVIGATION_STORAGE_KEY);
  } catch {
    // Ignore unavailable storage.
  }
}

function readDismissedAnnouncementIds() {
  try {
    const stored = window.localStorage.getItem(DISMISSED_ANNOUNCEMENTS_STORAGE_KEY);
    if (!stored) return [];
    const parsed = JSON.parse(stored) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function writeDismissedAnnouncementIds(ids: string[]) {
  try {
    window.localStorage.setItem(DISMISSED_ANNOUNCEMENTS_STORAGE_KEY, JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // Ignore unavailable storage. The notice can still be closed for this session.
  }
}

function normalizeNavMenuOrder(value: unknown): TrackerView[] {
  const storedOrder = Array.isArray(value) ? value : [];
  const validStoredItems = storedOrder.filter(
    (item): item is TrackerView => typeof item === "string" && DEFAULT_NAV_MENU_ORDER.includes(item as TrackerView),
  );
  return [
    ...validStoredItems.filter((item, index) => validStoredItems.indexOf(item) === index),
    ...DEFAULT_NAV_MENU_ORDER.filter((item) => !validStoredItems.includes(item)),
  ];
}

function readStoredNavMenuOrder() {
  try {
    const stored = window.localStorage.getItem(NAV_MENU_ORDER_STORAGE_KEY);
    if (!stored) return DEFAULT_NAV_MENU_ORDER;
    return normalizeNavMenuOrder(JSON.parse(stored) as unknown);
  } catch {
    return DEFAULT_NAV_MENU_ORDER;
  }
}

function writeStoredNavMenuOrder(order: TrackerView[]) {
  try {
    window.localStorage.setItem(NAV_MENU_ORDER_STORAGE_KEY, JSON.stringify(normalizeNavMenuOrder(order)));
  } catch {
    // Ignore unavailable storage.
  }
}

function readStoredDarkMode() {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === "dark";
  } catch {
    return false;
  }
}

function writeStoredDarkMode(isDarkMode: boolean) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, isDarkMode ? "dark" : "light");
  } catch {
    // Ignore unavailable storage.
  }
}

function readStoredLanguage(): AppLanguage {
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === "ko" ? "ko" : "en";
  } catch {
    return "en";
  }
}

function writeStoredLanguage(language: AppLanguage) {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Ignore unavailable storage.
  }
}

function readStoredAdminUserListExpanded() {
  try {
    const stored = window.localStorage.getItem(ADMIN_USER_LIST_EXPANDED_STORAGE_KEY);
    return stored === null ? true : stored === "true";
  } catch {
    return true;
  }
}

function writeStoredAdminUserListExpanded(isExpanded: boolean) {
  try {
    window.localStorage.setItem(ADMIN_USER_LIST_EXPANDED_STORAGE_KEY, isExpanded ? "true" : "false");
  } catch {
    // Ignore unavailable storage.
  }
}

function readStoredAdminAgentSettingsExpanded() {
  try {
    const stored = window.localStorage.getItem(ADMIN_AGENT_SETTINGS_EXPANDED_STORAGE_KEY);
    return stored === null ? true : stored === "true";
  } catch {
    return true;
  }
}

function writeStoredAdminAgentSettingsExpanded(isExpanded: boolean) {
  try {
    window.localStorage.setItem(ADMIN_AGENT_SETTINGS_EXPANDED_STORAGE_KEY, isExpanded ? "true" : "false");
  } catch {
    // Ignore unavailable storage.
  }
}

function readStoredAgentEnabled() {
  try {
    const stored = window.localStorage.getItem(AGENT_ENABLED_STORAGE_KEY);
    return stored === null ? true : stored === "true";
  } catch {
    return true;
  }
}

function writeStoredAgentEnabled(isEnabled: boolean) {
  try {
    window.localStorage.setItem(AGENT_ENABLED_STORAGE_KEY, isEnabled ? "true" : "false");
  } catch {
    // Ignore unavailable storage.
  }
}

function readStoredGoalSortKey(): GoalSortKey {
  try {
    const stored = window.localStorage.getItem(GOAL_SORT_KEY_STORAGE_KEY);
    return isGoalSortKey(stored) ? stored : "manual";
  } catch {
    return "manual";
  }
}

function readStoredGoalSortDirection(): SortDirection {
  try {
    const stored = window.localStorage.getItem(GOAL_SORT_DIRECTION_STORAGE_KEY);
    return isSortDirection(stored) ? stored : "asc";
  } catch {
    return "asc";
  }
}

function readStoredGoalChartModes(): GoalChartModeById {
  try {
    const stored = window.localStorage.getItem(GOAL_CHART_MODES_STORAGE_KEY);
    const parsed: unknown = stored ? JSON.parse(stored) : null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};

    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, ProgressChartMode] => typeof entry[0] === "string" && isProgressChartMode(entry[1]),
      ),
    );
  } catch {
    return {};
  }
}

function readStoredTodoSortKey(): TodoSortKey {
  try {
    const stored = window.localStorage.getItem(TODO_SORT_KEY_STORAGE_KEY);
    return isTodoSortKey(stored) ? stored : "manual";
  } catch {
    return "manual";
  }
}

function readStoredTodoSortDirection(): SortDirection {
  try {
    const stored = window.localStorage.getItem(TODO_SORT_DIRECTION_STORAGE_KEY);
    return isSortDirection(stored) ? stored : "asc";
  } catch {
    return "asc";
  }
}

function readStoredTodoDisplayMode(): TodoDisplayMode {
  try {
    const stored = window.localStorage.getItem(TODO_DISPLAY_MODE_STORAGE_KEY);
    return isTodoDisplayMode(stored) ? stored : "list";
  } catch {
    return "list";
  }
}

function writeStoredGoalSortKey(sortKey: GoalSortKey) {
  try {
    window.localStorage.setItem(GOAL_SORT_KEY_STORAGE_KEY, sortKey);
  } catch {
    // Ignore unavailable storage.
  }
}

function writeStoredGoalSortDirection(direction: SortDirection) {
  try {
    window.localStorage.setItem(GOAL_SORT_DIRECTION_STORAGE_KEY, direction);
  } catch {
    // Ignore unavailable storage.
  }
}

function writeStoredGoalChartModes(modesByGoalId: GoalChartModeById) {
  try {
    window.localStorage.setItem(GOAL_CHART_MODES_STORAGE_KEY, JSON.stringify(modesByGoalId));
  } catch {
    // Ignore unavailable storage.
  }
}

function writeStoredTodoSortKey(sortKey: TodoSortKey) {
  try {
    window.localStorage.setItem(TODO_SORT_KEY_STORAGE_KEY, sortKey);
  } catch {
    // Ignore unavailable storage.
  }
}

function writeStoredTodoSortDirection(direction: SortDirection) {
  try {
    window.localStorage.setItem(TODO_SORT_DIRECTION_STORAGE_KEY, direction);
  } catch {
    // Ignore unavailable storage.
  }
}

function writeStoredTodoDisplayMode(mode: TodoDisplayMode) {
  try {
    window.localStorage.setItem(TODO_DISPLAY_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore unavailable storage.
  }
}

function normalizeTodoCategoryFilter(value: unknown) {
  if (!Array.isArray(value)) return [];
  const categories = value
    .filter((category): category is string => typeof category === "string")
    .map((category) => category.trim())
    .filter(Boolean);
  return categories.filter((category, index) => categories.indexOf(category) === index);
}

function readStoredTodoCategoryFilter() {
  try {
    const stored = window.localStorage.getItem(TODO_CATEGORY_FILTER_STORAGE_KEY);
    if (!stored) return [];
    return normalizeTodoCategoryFilter(JSON.parse(stored) as unknown);
  } catch {
    return [];
  }
}

function writeStoredTodoCategoryFilter(categories: string[]) {
  try {
    window.localStorage.setItem(TODO_CATEGORY_FILTER_STORAGE_KEY, JSON.stringify(normalizeTodoCategoryFilter(categories)));
  } catch {
    // Ignore unavailable storage.
  }
}

function normalizeTodoCategoryOrder(value: unknown, categoryKeys: string[]) {
  const storedOrder = Array.isArray(value) ? value : [];
  const validStoredCategories = storedOrder.filter(
    (category): category is string => typeof category === "string" && categoryKeys.includes(category),
  );
  return [
    ...validStoredCategories.filter((category, index) => validStoredCategories.indexOf(category) === index),
    ...categoryKeys.filter((category) => !validStoredCategories.includes(category)),
  ];
}

function readStoredTodoCategoryOrder() {
  try {
    const stored = window.localStorage.getItem(TODO_CATEGORY_ORDER_STORAGE_KEY);
    if (!stored) return [];
    const parsed = JSON.parse(stored) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((category): category is string => typeof category === "string");
  } catch {
    return [];
  }
}

function formatSavedAt(timestamp: number | undefined, language: AppLanguage) {
  if (!timestamp) return language === "ko" ? "저장 이력 없음" : "No saved history";
  return new Intl.DateTimeFormat(language === "ko" ? "ko-KR" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(timestamp));
}

function isEditableTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  const tagName = target.tagName.toLowerCase();
  return tagName === "input" || tagName === "textarea" || tagName === "select" || target.isContentEditable;
}

function clearTextSelection() {
  window.getSelection()?.removeAllRanges();
}

function resizeTextareaToFitContent(textarea: HTMLTextAreaElement | null) {
  if (!textarea) return;
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight + 2}px`;
}

function preventDoubleClickTextSelection(event: ReactMouseEvent<HTMLElement>) {
  if (event.detail < 2) return;
  event.preventDefault();
  clearTextSelection();
}

function safeReleasePointerCapture(element: Element, pointerId: number) {
  if (!(element instanceof HTMLElement) || !element.hasPointerCapture(pointerId)) return;
  try {
    element.releasePointerCapture(pointerId);
  } catch {
    // The browser may cancel pointer capture before React's pointer-up handler runs.
  }
}

function isSwipeNavigationBlockedTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return true;
  if (isEditableTarget(target)) return true;
  if (target.closest("[data-reorder-card]")) return true;
  if (target.closest("[data-screen-swipe-surface]")) return false;
  return Boolean(
    target.closest(
      "button, a, input, textarea, select, label, summary, [data-swipe-ignore]",
    ),
  );
}

function getSwipeTargetView(currentView: TrackerView, deltaX: number, navigationOrder = SWIPE_NAVIGATION_ORDER) {
  if (currentView === "detail") return deltaX > 0 ? "list" : null;

  const currentIndex = navigationOrder.indexOf(currentView);
  if (currentIndex < 0) return null;

  const nextIndex = deltaX < 0 ? currentIndex + 1 : currentIndex - 1;
  return navigationOrder[nextIndex] ?? null;
}

function preventListReorderScrollEvent(event: Event) {
  event.preventDefault();
}

async function fetchGoals() {
  const response = await fetch("/api/goals", { cache: "no-store" });
  const data = (await response.json()) as { error?: string; goals?: Goal[] };
  if (!response.ok) throw new Error(data.error || "Failed to load goals");
  return Array.isArray(data.goals) ? data.goals : [];
}

async function fetchDeletedGoals() {
  const response = await fetch("/api/goals/bin", { cache: "no-store" });
  const data = (await response.json()) as { error?: string; goals?: Goal[] };
  if (!response.ok) throw new Error(data.error || "Failed to load bin");
  return Array.isArray(data.goals) ? data.goals : [];
}

async function fetchArchivedGoals() {
  const response = await fetch("/api/goals/archive", { cache: "no-store" });
  const data = (await response.json()) as { error?: string; goals?: Goal[] };
  if (!response.ok) throw new Error(data.error || "Failed to load archive");
  return Array.isArray(data.goals) ? data.goals : [];
}

async function fetchArchivedTodos() {
  const response = await fetch("/api/todos/archive", { cache: "no-store" });
  const data = (await response.json()) as { error?: string; todos?: Todo[] };
  if (!response.ok) throw new Error(data.error || "Failed to load archived tasks");
  return Array.isArray(data.todos) ? data.todos : [];
}

async function fetchDeletedTodos() {
  const response = await fetch("/api/todos/bin", { cache: "no-store" });
  const data = (await response.json()) as { error?: string; todos?: Todo[] };
  if (!response.ok) throw new Error(data.error || "Failed to load deleted tasks");
  return Array.isArray(data.todos) ? data.todos : [];
}

async function fetchArchivedRoutines() {
  const response = await fetch("/api/routines/archive", { cache: "no-store" });
  const data = (await response.json()) as { error?: string; routines?: RoutineSummary[] };
  if (!response.ok) throw new Error(data.error || "Failed to load archived habits");
  return Array.isArray(data.routines) ? data.routines : [];
}

async function fetchDeletedRoutines() {
  const response = await fetch("/api/routines/bin", { cache: "no-store" });
  const data = (await response.json()) as { error?: string; routines?: RoutineSummary[] };
  if (!response.ok) throw new Error(data.error || "Failed to load deleted habits");
  return Array.isArray(data.routines) ? data.routines : [];
}

async function fetchRoutines() {
  const response = await fetch("/api/routines", { cache: "no-store" });
  const data = (await response.json()) as { error?: string; routines?: RoutineSummary[] };
  if (!response.ok) throw new Error(data.error || "Failed to load habits");
  return Array.isArray(data.routines) ? data.routines : [];
}

type CreateGoalPayload = Omit<typeof emptyGoalForm, "startDate" | "target"> & {
  target: number;
  createdAt: number;
};

async function createGoal(input: CreateGoalPayload) {
  const response = await fetch("/api/goals", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  if (!response.ok) throw new Error("Failed to add goal");
  return (await response.json()) as { goal: Goal; goals: Goal[] };
}

async function reorderGoalList(goalIds: string[]) {
  const response = await fetch("/api/goals", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ goalIds }),
  });
  const data = (await response.json()) as { error?: string; goals?: Goal[] };
  if (!response.ok) throw new Error(data.error || "Failed to reorder goals");
  return Array.isArray(data.goals) ? data.goals : [];
}

async function fetchTodos() {
  const response = await fetch("/api/todos", { cache: "no-store" });
  const data = (await response.json()) as { error?: string; todos?: Todo[] };
  if (!response.ok) throw new Error(data.error || "Failed to load tasks");
  return Array.isArray(data.todos) ? data.todos : [];
}

async function createTodo(title: string, targetDate: string, category: string) {
  const response = await fetch("/api/todos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, targetDate, category }),
  });
  const data = (await response.json()) as { error?: string; todo?: Todo; todos?: Todo[] };
  if (!response.ok || !data.todo) throw new Error(data.error || "Failed to add task");
  return { todo: data.todo, todos: Array.isArray(data.todos) ? data.todos : [] };
}

async function reorderTodoList(todoIds: string[]) {
  const response = await fetch("/api/todos", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ todoIds }),
  });
  const data = (await response.json()) as { error?: string; todos?: Todo[] };
  if (!response.ok) throw new Error(data.error || "Failed to reorder tasks");
  return Array.isArray(data.todos) ? data.todos : [];
}

async function patchTodo(todoId: string, patch: Partial<Pick<Todo, "title" | "completed" | "targetDate" | "category" | "focused">>) {
  const response = await fetch(`/api/todos/${todoId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  const data = (await response.json()) as { error?: string; todos?: Todo[] };
  if (!response.ok) throw new Error(data.error || "Failed to update task");
  return Array.isArray(data.todos) ? data.todos : [];
}

async function removeTodo(todoId: string) {
  const response = await fetch(`/api/todos/${todoId}`, { method: "DELETE" });
  const data = (await response.json()) as { error?: string; todos?: Todo[]; deletedTodos?: Todo[] };
  if (!response.ok) throw new Error(data.error || "Failed to delete task");
  return {
    todos: Array.isArray(data.todos) ? data.todos : [],
    deletedTodos: Array.isArray(data.deletedTodos) ? data.deletedTodos : [],
  };
}

async function restoreStoredTodo(todoId: string) {
  const response = await fetch(`/api/todos/${todoId}/restore`, { method: "PATCH" });
  const data = (await response.json()) as { error?: string; todos?: Todo[]; archivedTodos?: Todo[]; deletedTodos?: Todo[] };
  if (!response.ok) throw new Error(data.error || "Failed to restore task");
  return data;
}

async function archiveExistingTodo(todoId: string) {
  const response = await fetch(`/api/todos/${todoId}/archive`, { method: "PATCH" });
  const data = (await response.json()) as { error?: string; todos: Todo[]; archivedTodos: Todo[] };
  if (!response.ok) throw new Error(data.error || "Failed to archive task");
  return data;
}

async function permanentlyRemoveTodo(todoId: string) {
  const response = await fetch(`/api/todos/${todoId}/permanent`, { method: "DELETE" });
  const data = (await response.json()) as { error?: string; deletedTodos?: Todo[] };
  if (!response.ok) throw new Error(data.error || "Failed to permanently delete task");
  return data;
}

async function patchGoal(goalId: string, patch: GoalPatch) {
  const response = await fetch(`/api/goals/${goalId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });

  if (!response.ok) throw new Error("Failed to update goal");
  const data = (await response.json()) as { goals?: Goal[] };
  return Array.isArray(data.goals) ? data.goals : [];
}

async function removeGoal(goalId: string) {
  const response = await fetch(`/api/goals/${goalId}`, { method: "DELETE" });
  if (!response.ok) throw new Error("Failed to delete goal");
  const data = (await response.json()) as { deletedGoals?: Goal[]; goals?: Goal[] };
  return {
    goals: Array.isArray(data.goals) ? data.goals : [],
    deletedGoals: Array.isArray(data.deletedGoals) ? data.deletedGoals : [],
  };
}

async function archiveExistingGoal(goalId: string) {
  const response = await fetch(`/api/goals/${goalId}/archive`, { method: "PATCH" });
  if (!response.ok) throw new Error("Failed to archive goal");
  const data = (await response.json()) as { archivedGoals?: Goal[]; goals?: Goal[] };
  return {
    goals: Array.isArray(data.goals) ? data.goals : [],
    archivedGoals: Array.isArray(data.archivedGoals) ? data.archivedGoals : [],
  };
}

async function restoreDeletedGoal(goalId: string) {
  const response = await fetch(`/api/goals/${goalId}/restore`, { method: "PATCH" });
  if (!response.ok) throw new Error("Failed to restore goal");
  const data = (await response.json()) as { archivedGoals?: Goal[]; deletedGoals?: Goal[]; goals?: Goal[] };
  return {
    goals: Array.isArray(data.goals) ? data.goals : [],
    deletedGoals: Array.isArray(data.deletedGoals) ? data.deletedGoals : [],
    archivedGoals: Array.isArray(data.archivedGoals) ? data.archivedGoals : [],
  };
}

async function permanentlyRemoveGoal(goalId: string) {
  const response = await fetch(`/api/goals/${goalId}/permanent`, { method: "DELETE" });
  if (!response.ok) throw new Error("Failed to permanently delete goal");
  const data = (await response.json()) as { deletedGoals?: Goal[]; goals?: Goal[] };
  return {
    goals: Array.isArray(data.goals) ? data.goals : [],
    deletedGoals: Array.isArray(data.deletedGoals) ? data.deletedGoals : [],
  };
}

async function restoreStoredRoutine(routineId: string) {
  const response = await fetch(`/api/routines/${routineId}/restore`, { method: "PATCH" });
  const data = (await response.json()) as {
    error?: string;
    routines?: RoutineSummary[];
    archivedRoutines?: RoutineSummary[];
    deletedRoutines?: RoutineSummary[];
  };
  if (!response.ok) throw new Error(data.error || "Failed to restore habit");
  return data;
}

async function permanentlyRemoveRoutine(routineId: string) {
  const response = await fetch(`/api/routines/${routineId}/permanent`, { method: "DELETE" });
  const data = (await response.json()) as { error?: string; deletedRoutines?: RoutineSummary[] };
  if (!response.ok) throw new Error(data.error || "Failed to permanently delete habit");
  return data;
}

async function removeRoutine(routineId: string) {
  const response = await fetch(`/api/routines/${routineId}`, { method: "DELETE" });
  const data = (await response.json()) as { error?: string; routines?: RoutineSummary[] };
  if (!response.ok) throw new Error(data.error || "Failed to delete habit");
  return Array.isArray(data.routines) ? data.routines : [];
}

async function createEntry(goalId: string, input: Pick<ProgressEntry, "value" | "memo" | "createdAt">) {
  const response = await fetch(`/api/goals/${goalId}/entries`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  if (!response.ok) throw new Error("Failed to add record");
  const data = (await response.json()) as { goals?: Goal[] };
  return Array.isArray(data.goals) ? data.goals : [];
}

async function patchEntry(goalId: string, entryId: string, patch: Pick<ProgressEntry, "value" | "memo" | "createdAt">) {
  const response = await fetch(`/api/goals/${goalId}/entries/${entryId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });

  if (!response.ok) throw new Error("Failed to update record");
  const data = (await response.json()) as { goals?: Goal[] };
  return Array.isArray(data.goals) ? data.goals : [];
}

async function removeEntry(goalId: string, entryId: string) {
  const response = await fetch(`/api/goals/${goalId}/entries/${entryId}`, { method: "DELETE" });
  if (!response.ok) throw new Error("Failed to delete record");
  const data = (await response.json()) as { goals?: Goal[] };
  return Array.isArray(data.goals) ? data.goals : [];
}

async function fetchFriendships() {
  const response = await fetch("/api/friends", { cache: "no-store" });
  const data = (await response.json()) as { error?: string; friendships?: Friendship[] };
  if (!response.ok) throw new Error(data.error || "Failed to load friends");
  return Array.isArray(data.friendships) ? data.friendships : [];
}

async function searchFriends(query: string) {
  const response = await fetch(`/api/friends?q=${encodeURIComponent(query)}`, { cache: "no-store" });
  const data = (await response.json()) as { error?: string; users?: FriendProfile[] };
  if (!response.ok) throw new Error(data.error || "Failed to search users");
  return Array.isArray(data.users) ? data.users : [];
}

async function requestFriendship(addresseeId: string) {
  const response = await fetch("/api/friends", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ addresseeId }),
  });
  const data = (await response.json()) as { error?: string; friendships?: Friendship[] };
  if (!response.ok) throw new Error(data.error || "Failed to request friend");
  return Array.isArray(data.friendships) ? data.friendships : [];
}

async function updateFriendship(friendshipId: string, status: "accepted" | "declined") {
  const response = await fetch(`/api/friends/${friendshipId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
  const data = (await response.json()) as { error?: string; friendships?: Friendship[] };
  if (!response.ok) throw new Error(data.error || "Failed to update friend request");
  return Array.isArray(data.friendships) ? data.friendships : [];
}

async function fetchAssignments() {
  const response = await fetch("/api/assignments", { cache: "no-store" });
  const data = (await response.json()) as { error?: string; assignments?: Assignment[] };
  if (!response.ok) throw new Error(data.error || "Failed to load assignments");
  return Array.isArray(data.assignments) ? data.assignments : [];
}

async function createFriendAssignment(payload: Record<string, unknown>) {
  const response = await fetch("/api/assignments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as { error?: string; assignments?: Assignment[] };
  if (!response.ok) throw new Error(data.error || "Failed to assign item");
  return Array.isArray(data.assignments) ? data.assignments : [];
}

async function updateAssignment(assignmentId: string, status: "accepted" | "declined") {
  const response = await fetch(`/api/assignments/${assignmentId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
  const data = (await response.json()) as { error?: string; assignments?: Assignment[] };
  if (!response.ok) throw new Error(data.error || "Failed to update assignment");
  return Array.isArray(data.assignments) ? data.assignments : [];
}

async function fetchAssignmentDetail(assignmentId: string) {
  const response = await fetch(`/api/assignments/${assignmentId}/detail`, { cache: "no-store" });
  const data = (await response.json()) as { error?: string; assignment?: AssignmentDetail };
  if (!response.ok || !data.assignment) throw new Error(data.error || "Failed to load assignment detail");
  return data.assignment;
}

export default function GoalTracker() {
  const [loginId, setLoginId] = useState<string | null>(null);
  const [displayLoginId, setDisplayLoginId] = useState<string | null>(null);
  const [loginForm, setLoginForm] = useState("");
  const [passwordForm, setPasswordForm] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [displayNameDraft, setDisplayNameDraft] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [hasAiAccess, setHasAiAccess] = useState(false);
  const [aiAccessSchemaMissing, setAiAccessSchemaMissing] = useState(false);
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [isAdminUserListExpanded, setIsAdminUserListExpanded] = useState(() =>
    typeof window === "undefined" ? true : readStoredAdminUserListExpanded(),
  );
  const [isAdminAgentSettingsExpanded, setIsAdminAgentSettingsExpanded] = useState(() =>
    typeof window === "undefined" ? true : readStoredAdminAgentSettingsExpanded(),
  );
  const [announcementQueue, setAnnouncementQueue] = useState<Announcement[]>([]);
  const [activeAnnouncement, setActiveAnnouncement] = useState<Announcement | null>(null);
  const [shouldDismissActiveAnnouncement, setShouldDismissActiveAnnouncement] = useState(false);
  const [announcementsSchemaMissing, setAnnouncementsSchemaMissing] = useState(false);
  const [isAnnouncementModalOpen, setIsAnnouncementModalOpen] = useState(false);
  const [announcementMessage, setAnnouncementMessage] = useState("");
  const [announcementTargetMode, setAnnouncementTargetMode] = useState<"all" | "selected">("all");
  const [selectedAnnouncementUserIds, setSelectedAnnouncementUserIds] = useState<string[]>([]);
  const [isEditingDisplayName, setIsEditingDisplayName] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [isAccountDeleteOpen, setIsAccountDeleteOpen] = useState(false);
  const [accountDeletePassword, setAccountDeletePassword] = useState("");
  const [accountDeleteConfirm, setAccountDeleteConfirm] = useState("");
  const [goals, setGoals] = useState<Goal[]>([]);
  const [deletedGoals, setDeletedGoals] = useState<Goal[]>([]);
  const [archivedGoals, setArchivedGoals] = useState<Goal[]>([]);
  const [todos, setTodos] = useState<Todo[]>([]);
  const [deletedTodos, setDeletedTodos] = useState<Todo[]>([]);
  const [archivedTodos, setArchivedTodos] = useState<Todo[]>([]);
  const [routines, setRoutines] = useState<RoutineSummary[]>([]);
  const [deletedRoutines, setDeletedRoutines] = useState<RoutineSummary[]>([]);
  const [archivedRoutines, setArchivedRoutines] = useState<RoutineSummary[]>([]);
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [isRelationshipDiagramOpen, setIsRelationshipDiagramOpen] = useState(false);
  const [friendSearchQuery, setFriendSearchQuery] = useState("");
  const [friendSearchResults, setFriendSearchResults] = useState<FriendProfile[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [startupAssignmentIds, setStartupAssignmentIds] = useState<string[]>([]);
  const [assignmentResponseError, setAssignmentResponseError] = useState("");
  const [isSentAssignmentsExpanded, setIsSentAssignmentsExpanded] = useState(false);
  const [assignmentDetail, setAssignmentDetail] = useState<AssignmentDetail | null>(null);
  const [assignmentKind, setAssignmentKind] = useState<AssignmentKind>("todo");
  const [assignmentAssigneeId, setAssignmentAssigneeId] = useState("");
  const [assignmentTitle, setAssignmentTitle] = useState("");
  const [assignmentMemo, setAssignmentMemo] = useState("");
  const [assignmentTarget, setAssignmentTarget] = useState("1");
  const [assignmentUnit, setAssignmentUnit] = useState("units");
  const [assignmentDeadline, setAssignmentDeadline] = useState(toDateInputValue());
  const [assignmentStartDate, setAssignmentStartDate] = useState(toDateInputValue());
  const [assignmentEndDate, setAssignmentEndDate] = useState(toDateInputValue());
  const [assignmentTargetDate, setAssignmentTargetDate] = useState(toDateInputValue());
  const [assignmentCategory, setAssignmentCategory] = useState("");
  const [agentSettings, setAgentSettings] = useState<AgentSettings>({
    llmModel: "gpt-4o-mini",
    hasApiKey: false,
    canManage: false,
    keys: [],
  });
  const [agentSettingsModel, setAgentSettingsModel] = useState("gpt-4o-mini");
  const [agentSettingsApiKey, setAgentSettingsApiKey] = useState("");
  const [agentKeyToEdit, setAgentKeyToEdit] = useState<AgentKeySetting | null>(null);
  const [agentKeyToDelete, setAgentKeyToDelete] = useState<AgentKeySetting | null>(null);
  const [initialAgentPreferences] = useState(readStoredAgentPreferences);
  const [agentPersona, setAgentPersona] = useState<AgentPersonaId>(initialAgentPreferences.persona);
  const [agentPersonaPhoto, setAgentPersonaPhoto] = useState(initialAgentPreferences.usePhoto);
  const [agentPrompt, setAgentPrompt] = useState("");
  const [agentApplyChanges, setAgentApplyChanges] = useState(initialAgentPreferences.applyChanges);
  const [agentChatMessages, setAgentChatMessages] = useState<AgentChatMessage[]>([]);
  const [pendingAgentClarification, setPendingAgentClarification] = useState<AgentResponse["clarification"] | null>(null);
  const [isAgentPanelExpanded, setIsAgentPanelExpanded] = useState(initialAgentPreferences.panelExpanded);
  const [isAgentRunning, setIsAgentRunning] = useState(false);
  const [isAgentListening, setIsAgentListening] = useState(false);
  const [isSpeechRecognitionAvailable, setIsSpeechRecognitionAvailable] = useState(() => {
    if (typeof window === "undefined") return false;
    const speechWindow = window as SpeechRecognitionWindow;
    return Boolean(speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition);
  });
  const [routineListResetKey, setRoutineListResetKey] = useState(0);
  const [routineReloadKey, setRoutineReloadKey] = useState(0);
  const [activeGoalId, setActiveGoalId] = useState<string | null>(null);
  const [currentView, setCurrentView] = useState<TrackerView>("list");
  const [isEditingGoal, setIsEditingGoal] = useState(false);
  const [expandedGoalMemoId, setExpandedGoalMemoId] = useState<string | null>(null);
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [isTodoModalOpen, setIsTodoModalOpen] = useState(false);
  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [isAssignmentModalOpen, setIsAssignmentModalOpen] = useState(false);
  const [isAgentSettingsModalOpen, setIsAgentSettingsModalOpen] = useState(false);
  const [isEmptyBinModalOpen, setIsEmptyBinModalOpen] = useState(false);
  const [todoToDelete, setTodoToDelete] = useState<Todo | null>(null);
  const [selectedCalendarTodoId, setSelectedCalendarTodoId] = useState<string | null>(null);
  const [editingTodoId, setEditingTodoId] = useState<string | null>(null);
  const [todoActionMenuId, setTodoActionMenuId] = useState<string | null>(null);
  const [editingTodoTitle, setEditingTodoTitle] = useState("");
  const [editingTodoTargetDate, setEditingTodoTargetDate] = useState("");
  const [editingTodoCategory, setEditingTodoCategory] = useState("");
  const [highlightedGoalId, setHighlightedGoalId] = useState<string | null>(null);
  const [highlightedTodoId, setHighlightedTodoId] = useState<string | null>(null);
  const [draggingGoalId, setDraggingGoalId] = useState<string | null>(null);
  const [draggingTodoId, setDraggingTodoId] = useState<string | null>(null);
  const [goalDropTargetId, setGoalDropTargetId] = useState<string | null>(null);
  const [todoDropTargetId, setTodoDropTargetId] = useState<string | null>(null);
  const [goalForm, setGoalForm] = useState(emptyGoalForm);
  const [detectedGoalDate, setDetectedGoalDate] = useState<ParsedDatePhrase | null>(null);
  const [todoTitle, setTodoTitle] = useState("");
  const [detectedTodoDate, setDetectedTodoDate] = useState<ParsedDatePhrase | null>(null);
  const [todoTargetDate, setTodoTargetDate] = useState(() => toDateInputValue());
  const [todoCategory, setTodoCategory] = useState("");
  const [selectedTodoCategories, setSelectedTodoCategories] = useState<string[]>(() =>
    typeof window === "undefined" ? [] : readStoredTodoCategoryFilter(),
  );
  const [todoCategoryOrder] = useState<string[]>(() =>
    typeof window === "undefined" ? [] : readStoredTodoCategoryOrder(),
  );
  const [selectedTodoIds, setSelectedTodoIds] = useState<string[]>([]);
  const [goalSortKey, setGoalSortKey] = useState<GoalSortKey>(() =>
    typeof window === "undefined" ? "manual" : readStoredGoalSortKey(),
  );
  const [goalSortDirection, setGoalSortDirection] = useState<SortDirection>(() =>
    typeof window === "undefined" ? "asc" : readStoredGoalSortDirection(),
  );
  const [todoSortKey, setTodoSortKey] = useState<TodoSortKey>(() =>
    typeof window === "undefined" ? "manual" : readStoredTodoSortKey(),
  );
  const [todoSortDirection, setTodoSortDirection] = useState<SortDirection>(() =>
    typeof window === "undefined" ? "asc" : readStoredTodoSortDirection(),
  );
  const [todoDisplayMode, setTodoDisplayMode] = useState<TodoDisplayMode>(() =>
    typeof window === "undefined" ? "list" : readStoredTodoDisplayMode(),
  );
  const [todoCalendarMonth, setTodoCalendarMonth] = useState(() => toMonthInputValue());
  const [goalChartModesByGoalId, setGoalChartModesByGoalId] = useState<GoalChartModeById>(() =>
    typeof window === "undefined" ? {} : readStoredGoalChartModes(),
  );
  const [goalDraft, setGoalDraft] = useState<GoalDraft | null>(null);
  const [entryValue, setEntryValue] = useState("0");
  const [entryMemo, setEntryMemo] = useState("");
  const [entryRecordedAt, setEntryRecordedAt] = useState(() => toDateInputValue());
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editEntryValue, setEditEntryValue] = useState("0");
  const [editEntryMemo, setEditEntryMemo] = useState("");
  const [editEntryRecordedAt, setEditEntryRecordedAt] = useState(() => toDateInputValue());
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [isDarkMode, setIsDarkMode] = useState(() =>
    typeof window === "undefined" ? false : readStoredDarkMode(),
  );
  const [language, setLanguage] = useState<AppLanguage>(() =>
    typeof window === "undefined" ? "en" : readStoredLanguage(),
  );
  const [isAgentEnabled, setIsAgentEnabled] = useState(() =>
    typeof window === "undefined" ? true : readStoredAgentEnabled(),
  );
  const [navMenuOrder, setNavMenuOrder] = useState<TrackerView[]>(() =>
    typeof window === "undefined" ? DEFAULT_NAV_MENU_ORDER : readStoredNavMenuOrder(),
  );
  const [draggingNavItemId, setDraggingNavItemId] = useState<TrackerView | null>(null);
  const [navItemDropTargetId, setNavItemDropTargetId] = useState<TrackerView | null>(null);
  const [screenSwipeOffset, setScreenSwipeOffset] = useState(0);
  const [isScreenSwipeAnimating, setIsScreenSwipeAnimating] = useState(false);
  const [confettiParticles, setConfettiParticles] = useState<ConfettiParticle[]>([]);
  const [isBestDayMessageVisible, setIsBestDayMessageVisible] = useState(false);
  const goalSaveTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const pendingGoalPatches = useRef<Record<string, GoalPatch>>({});
  const goalSaveVersions = useRef<Record<string, number>>({});
  const highlightTimers = useRef<Record<"goal" | "todo", ReturnType<typeof setTimeout> | null>>({
    goal: null,
    todo: null,
  });
  const hasNavigationState = useRef(false);
  const isApplyingBrowserNavigation = useRef(false);
  const lastNavigationKey = useRef("");
  const previousView = useRef<TrackerView>("list");
  const agentChatScrollRef = useRef<HTMLDivElement | null>(null);
  const goalMemoDoubleTapTime = useRef(0);
  const suppressGoalClickAfterDrag = useRef(false);
  const goalsBeforeDrag = useRef<Goal[] | null>(null);
  const todosBeforeDrag = useRef<Todo[] | null>(null);
  const latestDraggedGoals = useRef<Goal[] | null>(null);
  const latestDraggedTodos = useRef<Todo[] | null>(null);
  const goalReorderLongPressState = useRef<ReorderLongPressState | null>(null);
  const todoReorderLongPressState = useRef<ReorderLongPressState | null>(null);
  const goalReorderLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const todoReorderLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listReorderScrollLock = useRef<ScrollLockState | null>(null);
  const dragImageClone = useRef<HTMLElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const navDragState = useRef<NavDragState | null>(null);
  const navItemDragState = useRef<NavItemDragState | null>(null);
  const latestNavMenuOrder = useRef<TrackerView[]>(
    typeof window === "undefined" ? DEFAULT_NAV_MENU_ORDER : readStoredNavMenuOrder(),
  );
  const navItemLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const screenSwipeState = useRef<ScreenSwipeState | null>(null);
  const screenSwipeAnimationTimer = useRef<number | null>(null);
  const suppressNextNavClick = useRef(false);
  const suppressNextScreenClick = useRef(false);
  const confettiTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bestDayMessageTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confettiBurstId = useRef(0);
  const agentSpeechRecognition = useRef<BrowserSpeechRecognition | null>(null);
  const agentVoiceSilenceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const agentVoiceRestartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const agentVoiceDraft = useRef("");
  const agentVoiceFinalTranscript = useRef("");
  const agentVoiceFinalResults = useRef<Record<number, string>>({});
  const isAcceptingAgentVoiceResults = useRef(false);
  const agentSpeechGeneration = useRef(0);
  const text = UI_TEXT[language];
  const currentAgentSelectedList = getAgentSelectedList(currentView);
  const canManageAgentSettings = isAdmin && agentSettings.canManage;
  const canRunAgentRequest = hasAiAccess && agentSettings.hasApiKey;
  const agentVoiceButtonTitle = isSpeechRecognitionAvailable
    ? isAgentListening
      ? language === "ko"
        ? "음성 입력 중지"
        : "Stop voice input"
      : language === "ko"
        ? "음성으로 Agent 명령 입력"
        : "Dictate agent command"
    : language === "ko"
      ? "이 브라우저는 음성 입력을 지원하지 않습니다"
      : "Voice input is not supported in this browser";
  const agentVoiceButtonClassName = `grid h-9 w-9 shrink-0 place-items-center rounded-md border text-stone-700 transition disabled:cursor-not-allowed disabled:opacity-40 ${
    isAgentListening
      ? "border-red-300 bg-red-50 text-red-700 hover:bg-red-100"
      : "border-stone-300 hover:bg-stone-100"
  }`;
  const navItems = useMemo(
    () => {
      const items: Array<{ id: TrackerView; label: string; shortLabel: string; count: number | null }> = [
      { id: "list", label: text.goalList, shortLabel: text.goalShort, count: null },
      { id: "todo", label: text.todoList, shortLabel: text.todoShort, count: null },
      { id: "routine", label: text.routineList, shortLabel: text.routineShort, count: null },
      ];
      const order = normalizeNavMenuOrder(navMenuOrder);
      return order
        .map((itemId) => items.find((item) => item.id === itemId))
        .filter((item): item is (typeof items)[number] => Boolean(item));
    },
    [navMenuOrder, text],
  );

  const flashMovedItem = useCallback((kind: "goal" | "todo", itemId: string) => {
    if (highlightTimers.current[kind]) clearTimeout(highlightTimers.current[kind]);

    if (kind === "goal") {
      setHighlightedGoalId(itemId);
      highlightTimers.current.goal = setTimeout(() => setHighlightedGoalId(null), 1100);
      return;
    }

    setHighlightedTodoId(itemId);
    highlightTimers.current.todo = setTimeout(() => setHighlightedTodoId(null), 1100);
  }, []);

  useEffect(() => {
    let isActive = true;
    let secondaryLoadHandle: number | null = null;
    let usesIdleCallback = false;

    async function loadInitialData() {
      try {
        const authError = new URLSearchParams(window.location.search).get("authError");
        if (authError) {
          setError(authError);
          window.history.replaceState(null, "", window.location.pathname);
        }

        const bootstrap = await fetchInitialData();
        const { session } = bootstrap;
        if (!isActive) return;

        if (!session.loginId) {
          setLoginId(null);
          setDisplayLoginId(null);
          setDisplayName("");
          setDisplayNameDraft("");
          setIsAdmin(false);
          setHasAiAccess(false);
          setAiAccessSchemaMissing(false);
          setAdminUsers([]);
          setIsAdminUserListExpanded(true);
          setIsAdminAgentSettingsExpanded(true);
          setAnnouncementQueue([]);
          setActiveAnnouncement(null);
          setAnnouncementsSchemaMissing(false);
          resetGoalState();
          setIsLoading(false);
          return;
        }

        setLoginId(session.loginId);
        setDisplayLoginId(session.displayLoginId ?? session.loginId);
        setLoginForm(session.loginId);
        setDisplayName(session.displayName ?? "");
        setDisplayNameDraft(session.displayName ?? "");
        setIsAdmin(Boolean(session.isAdmin));
        setHasAiAccess(false);
        setAiAccessSchemaMissing(Boolean(session.aiAccessSchemaMissing));
        void loadAnnouncements();
        if (session.isAdmin) {
          fetchAdminUsers()
            .then((result) => {
              if (!isActive) return;
              setAdminUsers(result.users);
              setAiAccessSchemaMissing(result.aiAccessSchemaMissing);
            })
            .catch((adminError) => {
              if (!isActive) return;
              setError(adminError instanceof Error ? adminError.message : "Failed to load admin users");
            });
        }
        fetchAgentSettings()
          .then((settings) => {
            if (!isActive) return;
            setAgentSettings(settings);
            setAgentSettingsModel(settings.llmModel);
            setHasAiAccess(Boolean(settings.hasApiKey && (session.aiEnabled || session.isAdmin)));
          })
          .catch((settingsError) => {
            if (!isActive) return;
            setError(settingsError instanceof Error ? settingsError.message : "Failed to load agent settings");
          });
        const loadedGoals = bootstrap.goals;
        const loadedTodos = bootstrap.todos;
        const loadedRoutines = bootstrap.routines;
        const firstGoal = loadedGoals[0] ?? null;
        const storedNavigation = readStoredNavigationState();
        const storedGoalId =
          storedNavigation?.goalId && loadedGoals.some((goal) => goal.id === storedNavigation.goalId)
            ? storedNavigation.goalId
            : null;
        const nextGoal = storedGoalId
          ? loadedGoals.find((goal) => goal.id === storedGoalId) ?? firstGoal
          : firstGoal;
        const nextView =
          storedNavigation?.view === "detail" && !nextGoal ? "list" : storedNavigation?.view ?? "list";
        const nextLatestEntry = nextGoal ? getLatestEntry(nextGoal.entries) : null;
        if (!isActive) return;
        setGoals(loadedGoals);
        setTodos(loadedTodos);
        setRoutines(loadedRoutines);
        setActiveGoalId(nextGoal?.id ?? null);
        setCurrentView(nextView);
        previousView.current = nextView;
        setIsEditingGoal(false);
        setGoalDraft(nextGoal ? toGoalDraft(nextGoal) : null);
        setEntryValue(String(nextLatestEntry?.value ?? 0));

        const loadSecondaryData = () => {
          void Promise.allSettled([
            fetchDeletedGoals(),
            fetchArchivedGoals(),
            fetchDeletedTodos(),
            fetchArchivedTodos(),
            fetchDeletedRoutines(),
            fetchArchivedRoutines(),
            fetchFriendships(),
            fetchAssignments(),
          ]).then((results) => {
            if (!isActive) return;
            const value = <T,>(index: number, fallback: T): T =>
              results[index].status === "fulfilled" ? (results[index] as PromiseFulfilledResult<T>).value : fallback;
            setDeletedGoals(value(0, []));
            setArchivedGoals(value(1, []));
            setDeletedTodos(value(2, []));
            setArchivedTodos(value(3, []));
            setDeletedRoutines(value(4, []));
            setArchivedRoutines(value(5, []));
            setFriendships(value(6, []));
            const loadedAssignments = value<Assignment[]>(7, []);
            setAssignments(loadedAssignments);
            setStartupAssignmentIds(
              loadedAssignments
                .filter((assignment) => assignment.assigneeId === session.loginId && assignment.status === "pending")
                .map((assignment) => assignment.id),
            );
          });
        };

        const idleWindow = window as Window & {
          requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number;
          cancelIdleCallback?: (handle: number) => void;
        };
        if (typeof idleWindow.requestIdleCallback === "function") {
          usesIdleCallback = true;
          secondaryLoadHandle = idleWindow.requestIdleCallback(loadSecondaryData, { timeout: 1200 });
        } else {
          secondaryLoadHandle = window.setTimeout(loadSecondaryData, 200);
        }
      } catch (loadError) {
        if (!isActive) return;
        setError(loadError instanceof Error ? loadError.message : "Failed to load data");
      } finally {
        if (!isActive) return;
        setIsLoading(false);
      }
    }

    loadInitialData();

    return () => {
      isActive = false;
      if (secondaryLoadHandle !== null) {
        if (usesIdleCallback) window.cancelIdleCallback?.(secondaryLoadHandle);
        else window.clearTimeout(secondaryLoadHandle);
      }
    };
  }, []);

  useEffect(() => {
    if (!isLoading) return;

    const loadingWatchdog = window.setTimeout(() => {
      setIsLoading(false);
      setError((currentError) => currentError || "Loading took too long. Please try again.");
    }, 8000);

    return () => window.clearTimeout(loadingWatchdog);
  }, [isLoading]);

  useEffect(() => {
    const timers = goalSaveTimers.current;
    const highlights = highlightTimers.current;
    return () => {
      Object.values(timers).forEach((timer) => clearTimeout(timer));
      Object.values(highlights).forEach((timer) => {
        if (timer) clearTimeout(timer);
      });
      if (screenSwipeAnimationTimer.current) clearTimeout(screenSwipeAnimationTimer.current);
      if (confettiTimer.current) clearTimeout(confettiTimer.current);
      if (bestDayMessageTimer.current) clearTimeout(bestDayMessageTimer.current);
      if (agentVoiceSilenceTimer.current) clearTimeout(agentVoiceSilenceTimer.current);
      if (agentVoiceRestartTimer.current) clearTimeout(agentVoiceRestartTimer.current);
      if (navItemLongPressTimer.current) clearTimeout(navItemLongPressTimer.current);
      clearListReorderLongPressTimer(goalReorderLongPressTimer);
      clearListReorderLongPressTimer(todoReorderLongPressTimer);
      window.removeEventListener("touchmove", preventListReorderScrollEvent);
      unlockListReorderScroll();
      isAcceptingAgentVoiceResults.current = false;
      agentSpeechRecognition.current?.abort();
      window.speechSynthesis?.cancel();
    };
  }, []);

  useEffect(() => {
    latestNavMenuOrder.current = normalizeNavMenuOrder(navMenuOrder);
  }, [navMenuOrder]);

  useEffect(() => {
    if (!todoActionMenuId) return;

    function closeTodoActionMenuOnOutsidePress(event: PointerEvent) {
      if (event.target instanceof HTMLElement && event.target.closest("[data-todo-action-menu]")) return;
      setTodoActionMenuId(null);
    }

    document.addEventListener("pointerdown", closeTodoActionMenuOnOutsidePress, true);
    return () => document.removeEventListener("pointerdown", closeTodoActionMenuOnOutsidePress, true);
  }, [todoActionMenuId]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark-mode", isDarkMode);
    document.body.classList.toggle("dark-mode", isDarkMode);
    document.documentElement.dataset.theme = isDarkMode ? "dark" : "light";
    document.body.dataset.theme = isDarkMode ? "dark" : "light";
    document.documentElement.style.colorScheme = isDarkMode ? "dark" : "light";
    writeStoredDarkMode(isDarkMode);
  }, [isDarkMode]);

  useEffect(() => {
    writeStoredLanguage(language);
  }, [language]);

  useEffect(() => {
    writeStoredAdminUserListExpanded(isAdminUserListExpanded);
  }, [isAdminUserListExpanded]);

  useEffect(() => {
    writeStoredAdminAgentSettingsExpanded(isAdminAgentSettingsExpanded);
  }, [isAdminAgentSettingsExpanded]);

  useEffect(() => {
    writeStoredAgentEnabled(isAgentEnabled);
  }, [isAgentEnabled]);

  useEffect(() => {
    writeStoredAgentPreferences({
      persona: agentPersona,
      usePhoto: agentPersonaPhoto,
      applyChanges: agentApplyChanges,
      panelExpanded: isAgentPanelExpanded,
    });
  }, [agentPersona, agentPersonaPhoto, agentApplyChanges, isAgentPanelExpanded]);

  useEffect(() => {
    writeStoredGoalSortKey(goalSortKey);
  }, [goalSortKey]);

  useEffect(() => {
    writeStoredGoalSortDirection(goalSortDirection);
  }, [goalSortDirection]);

  useEffect(() => {
    writeStoredGoalChartModes(goalChartModesByGoalId);
  }, [goalChartModesByGoalId]);

  useEffect(() => {
    writeStoredTodoSortKey(todoSortKey);
  }, [todoSortKey]);

  useEffect(() => {
    writeStoredTodoSortDirection(todoSortDirection);
  }, [todoSortDirection]);

  useEffect(() => {
    writeStoredTodoDisplayMode(todoDisplayMode);
  }, [todoDisplayMode]);

  useEffect(() => {
    writeStoredTodoCategoryFilter(selectedTodoCategories);
  }, [selectedTodoCategories]);

  useEffect(() => {
    const chat = agentChatScrollRef.current;
    if (!chat) return;

    chat.scrollTop = chat.scrollHeight;
  }, [agentChatMessages]);

  useEffect(() => {
    function applyBrowserNavigation(event: PopStateEvent) {
      if (!isNavigationState(event.state)) return;

      const nextView = event.state.view === "detail" && !event.state.goalId ? "list" : event.state.view;
      const nextGoal = event.state.goalId && goals.some((goal) => goal.id === event.state.goalId)
        ? event.state.goalId
        : goals[0]?.id ?? null;

      isApplyingBrowserNavigation.current = true;
      lastNavigationKey.current = navigationKey(event.state);
      setCurrentView(nextView === "detail" && !nextGoal ? "list" : nextView);
      if (nextView === "detail") setActiveGoalId(nextGoal);
      setIsEditingGoal(false);
      setIsGoalModalOpen(false);
      setIsTodoModalOpen(false);
      setIsEntryModalOpen(false);
      setIsEmptyBinModalOpen(false);
      setTodoToDelete(null);
      setSelectedCalendarTodoId(null);
      setSelectedTodoIds([]);
      setEditingTodoId(null);
      setEditingTodoTitle("");
    }

    window.addEventListener("popstate", applyBrowserNavigation);
    return () => window.removeEventListener("popstate", applyBrowserNavigation);
  }, [goals]);

  useEffect(() => {
    if (!loginId || isLoading) return;

    const state = makeNavigationState(currentView, activeGoalId);
    const key = navigationKey(state);
    writeStoredNavigationState(state);

    if (!hasNavigationState.current) {
      window.history.replaceState(state, "", window.location.href);
      hasNavigationState.current = true;
      lastNavigationKey.current = key;
      return;
    }

    if (isApplyingBrowserNavigation.current) {
      isApplyingBrowserNavigation.current = false;
      return;
    }

    if (lastNavigationKey.current === key) return;

    window.history.pushState(state, "", window.location.href);
    lastNavigationKey.current = key;
  }, [activeGoalId, currentView, isLoading, loginId]);

  useEffect(() => {
    function handleNavigationKeys(event: KeyboardEvent) {
      if (isEditableTarget(event.target)) return;

      const key = event.key.toLowerCase();
      const isUndo = (event.ctrlKey || event.metaKey) && key === "z" && !event.shiftKey;
      const isRedo = (event.ctrlKey || event.metaKey) && (key === "y" || (key === "z" && event.shiftKey));
      const isBackspaceBack = event.key === "Backspace" && !event.ctrlKey && !event.metaKey && !event.altKey;

      if (isUndo || isBackspaceBack) {
        event.preventDefault();
        window.history.back();
      }

      if (isRedo) {
        event.preventDefault();
        window.history.forward();
      }
    }

    window.addEventListener("keydown", handleNavigationKeys);
    return () => window.removeEventListener("keydown", handleNavigationKeys);
  }, []);

  const activeGoal = useMemo(
    () => goals.find((goal) => goal.id === activeGoalId) ?? null,
    [goals, activeGoalId],
  );
  const getGoalChartMode = useCallback(
    (goalId: string) => goalChartModesByGoalId[goalId] ?? "raw",
    [goalChartModesByGoalId],
  );
  const setGoalChartMode = useCallback((goalId: string, mode: ProgressChartMode) => {
    setGoalChartModesByGoalId((current) => {
      if ((current[goalId] ?? "raw") === mode) return current;

      const next = { ...current };
      if (mode === "raw") {
        delete next[goalId];
      } else {
        next[goalId] = mode;
      }
      return next;
    });
  }, []);

  const latestEntry = activeGoal ? getLatestEntry(activeGoal.entries) : null;
  const activeGoalChartMode = activeGoal ? getGoalChartMode(activeGoal.id) : "raw";
  const currentGoalValue = activeGoal ? getGoalCurrentValue(activeGoal, activeGoalChartMode) : 0;
  const progressPercent = activeGoal ? getGoalProgressValue(activeGoal, activeGoalChartMode) : 0;
  const numericEntryValue = isNumberInputValueValid(entryValue) ? Number(entryValue) : 0;
  const entryRangeMin = activeGoal ? Math.min(activeGoal.target, numericEntryValue, 0) : 0;
  const entryRangeMax = activeGoal ? Math.max(activeGoal.target, numericEntryValue, 0) : 1;
  const activeGoalDraft = goalDraft?.goalId === activeGoal?.id ? goalDraft : activeGoal ? toGoalDraft(activeGoal) : null;
  const isGoalMemoExpanded = activeGoal ? expandedGoalMemoId === activeGoal.id : false;
  const archivedItemCount = archivedGoals.length + archivedTodos.length + archivedRoutines.length;
  const deletedItemCount = deletedGoals.length + deletedTodos.length + deletedRoutines.length;
  const acceptedFriends = useMemo(
    () => friendships.filter((friendship) => friendship.status === "accepted"),
    [friendships],
  );
  const pendingReceivedFriendships = useMemo(
    () => friendships.filter((friendship) => friendship.status === "pending" && friendship.direction === "received"),
    [friendships],
  );
  const receivedAssignments = useMemo(
    () => assignments.filter((assignment) => assignment.assigneeId === loginId && assignment.status === "pending"),
    [assignments, loginId],
  );
  const sentAssignments = useMemo(
    () => assignments.filter((assignment) => assignment.assignerId === loginId),
    [assignments, loginId],
  );

  const visibleGoals = useMemo(
    () => sortGoals(goals, goalSortKey, goalSortDirection, (goal) => getGoalChartMode(goal.id)),
    [getGoalChartMode, goalSortDirection, goalSortKey, goals],
  );
  const todoCategoryKeys = useMemo(
    () =>
      Array.from(new Set(todos.map(getTodoCategoryKey))).sort((left, right) => {
        if (left === UNCATEGORIZED_TODO_CATEGORY_KEY) return 1;
        if (right === UNCATEGORIZED_TODO_CATEGORY_KEY) return -1;
        return left.localeCompare(right);
      }),
    [todos],
  );
  const orderedTodoCategoryKeys = useMemo(
    () => normalizeTodoCategoryOrder(todoCategoryOrder, todoCategoryKeys),
    [todoCategoryKeys, todoCategoryOrder],
  );
  const relationshipFriends = useMemo(
    () => acceptedFriends.map((friendship) => ({
      id: friendship.friend.loginId,
      name: friendship.friend.displayName || friendship.friend.loginId,
      sent: assignments.filter(
        (assignment) => assignment.assignerId === loginId && assignment.assigneeId === friendship.friend.loginId,
      ),
      received: assignments.filter(
        (assignment) => assignment.assignerId === friendship.friend.loginId && assignment.assigneeId === loginId,
      ),
    })),
    [acceptedFriends, assignments, loginId],
  );
  const activeStartupAssignment = receivedAssignments.find((assignment) => startupAssignmentIds.includes(assignment.id)) ?? null;

  const activeSelectedTodoCategories = useMemo(
    () => selectedTodoCategories.filter((category) => todoCategoryKeys.includes(category)),
    [selectedTodoCategories, todoCategoryKeys],
  );
  const selectedTodoCategorySet = useMemo(() => new Set(activeSelectedTodoCategories), [activeSelectedTodoCategories]);
  const visibleTodos = useMemo(
    () => sortTodos(todos, todoSortKey, todoSortDirection),
    [todoSortDirection, todoSortKey, todos],
  );
  const filteredVisibleTodos = useMemo(
    () =>
      selectedTodoCategorySet.size === 0
        ? visibleTodos
        : visibleTodos.filter((todo) => selectedTodoCategorySet.has(getTodoCategoryKey(todo))),
    [selectedTodoCategorySet, visibleTodos],
  );
  const selectedTodoIdSet = useMemo(() => new Set(selectedTodoIds), [selectedTodoIds]);
  const selectedTodos = useMemo(
    () => todos.filter((todo) => selectedTodoIdSet.has(todo.id)),
    [selectedTodoIdSet, todos],
  );
  const selectedCalendarTodo = useMemo(
    () => todos.find((todo) => todo.id === selectedCalendarTodoId) ?? null,
    [selectedCalendarTodoId, todos],
  );
  const selectedTodoCount = selectedTodos.length;
  const selectedCompletedTodoCount = selectedTodos.filter((todo) => todo.completed).length;
  const selectedIncompleteTodoCount = selectedTodoCount - selectedCompletedTodoCount;

  useEffect(() => {
    const previous = previousView.current;
    if (currentView === "list" && previous === "detail" && activeGoalId) {
      flashMovedItem("goal", activeGoalId);
    }
    previousView.current = currentView;
  }, [activeGoalId, currentView, flashMovedItem]);

  function navigateToView(view: TrackerView) {
    setCurrentView(view);
    setIsEditingGoal(false);
    setIsAccountDeleteOpen(false);
    setIsGoalModalOpen(false);
    setIsTodoModalOpen(false);
    setIsEntryModalOpen(false);
    setIsAssignmentModalOpen(false);
    setIsAgentSettingsModalOpen(false);
    setIsEmptyBinModalOpen(false);
    setTodoToDelete(null);
    setSelectedCalendarTodoId(null);
    setSelectedTodoIds([]);
    setEditingTodoId(null);
    setEditingTodoTitle("");
    setEditingTodoTargetDate("");
    setEditingTodoCategory("");
    setAgentKeyToEdit(null);
    setAgentKeyToDelete(null);
    if (view === "routine") setRoutineListResetKey((key) => key + 1);
    if (view === "user") void fetchRoutines().then(setRoutines).catch(() => undefined);
    if (view === "archive" || view === "bin") void refreshArchiveBinData();
  }

  function resetGoalState() {
    clearStoredNavigationState();
    hasNavigationState.current = false;
    isApplyingBrowserNavigation.current = false;
    lastNavigationKey.current = "";
    previousView.current = "list";
    setGoals([]);
    setDeletedGoals([]);
    setArchivedGoals([]);
    setTodos([]);
    setDeletedTodos([]);
    setArchivedTodos([]);
    setRoutines([]);
    setIsEditingDisplayName(false);
    setIsAdmin(false);
    setHasAiAccess(false);
    setAiAccessSchemaMissing(false);
    setAdminUsers([]);
    setIsAdminUserListExpanded(true);
    setIsAdminAgentSettingsExpanded(true);
    setAnnouncementQueue([]);
    setActiveAnnouncement(null);
    setAnnouncementsSchemaMissing(false);
    setIsAnnouncementModalOpen(false);
    setAnnouncementMessage("");
    setAnnouncementTargetMode("all");
    setSelectedAnnouncementUserIds([]);
    setDeletedRoutines([]);
    setArchivedRoutines([]);
    setFriendships([]);
    setIsRelationshipDiagramOpen(false);
    setFriendSearchQuery("");
    setFriendSearchResults([]);
    setAssignments([]);
    setStartupAssignmentIds([]);
    setAssignmentResponseError("");
    setAssignmentDetail(null);
    setAssignmentKind("todo");
    setAssignmentAssigneeId("");
    setAssignmentTitle("");
    setAssignmentMemo("");
    setAssignmentTarget("1");
    setAssignmentUnit("units");
    setAssignmentDeadline(toDateInputValue());
    setAssignmentStartDate(toDateInputValue());
    setAssignmentEndDate(toDateInputValue());
    setAssignmentTargetDate(toDateInputValue());
    setAssignmentCategory("");
    setAgentSettings({ llmModel: "gpt-4o-mini", hasApiKey: false, canManage: false, keys: [] });
    setAgentSettingsModel("gpt-4o-mini");
    setAgentSettingsApiKey("");
    setAgentPrompt("");
    setAgentChatMessages([]);
    setPendingAgentClarification(null);
    setAgentKeyToEdit(null);
    setAgentKeyToDelete(null);
    setActiveGoalId(null);
    setCurrentView("list");
    setIsEditingGoal(false);
    setIsGoalModalOpen(false);
    setIsTodoModalOpen(false);
    setIsEntryModalOpen(false);
    setIsAssignmentModalOpen(false);
    setIsAgentSettingsModalOpen(false);
    setIsEmptyBinModalOpen(false);
    setTodoToDelete(null);
    setSelectedCalendarTodoId(null);
    setEditingTodoId(null);
    setEditingTodoTitle("");
    setEditingTodoTargetDate("");
    setEditingTodoCategory("");
    setHighlightedGoalId(null);
    setHighlightedTodoId(null);
    setTodoTitle("");
    setTodoTargetDate(toDateInputValue());
    setTodoCategory("");
    setSelectedTodoCategories([]);
    setGoalDraft(null);
    setEntryValue("0");
    setEntryMemo("");
    setEditingEntryId(null);
  }

  function applyLoadedGoals(loadedGoals: Goal[], loadedDeletedGoals: Goal[], loadedArchivedGoals: Goal[]) {
    const firstGoal = loadedGoals[0] ?? null;
    const firstLatestEntry = firstGoal ? getLatestEntry(firstGoal.entries) : null;
    setGoals(loadedGoals);
    setDeletedGoals(loadedDeletedGoals);
    setArchivedGoals(loadedArchivedGoals);
    setActiveGoalId(firstGoal?.id ?? null);
    setIsEditingGoal(false);
    setGoalDraft(firstGoal ? toGoalDraft(firstGoal) : null);
    setEntryValue(String(firstLatestEntry?.value ?? 0));
  }

  async function loadGoalData(userId: string) {
    const [
      loadedGoals,
      loadedDeletedGoals,
      loadedArchivedGoals,
      loadedDeletedTodos,
      loadedArchivedTodos,
      loadedRoutines,
      loadedDeletedRoutines,
      loadedArchivedRoutines,
      loadedFriendships,
      loadedAssignments,
    ] = await Promise.all([
      fetchGoals(),
      fetchDeletedGoals(),
      fetchArchivedGoals(),
      fetchDeletedTodos(),
      fetchArchivedTodos(),
      fetchRoutines(),
      fetchDeletedRoutines(),
      fetchArchivedRoutines(),
      fetchFriendships(),
      fetchAssignments(),
    ]);
    applyLoadedGoals(loadedGoals, loadedDeletedGoals, loadedArchivedGoals);
    setDeletedTodos(loadedDeletedTodos);
    setArchivedTodos(loadedArchivedTodos);
    setRoutines(loadedRoutines);
    setDeletedRoutines(loadedDeletedRoutines);
    setArchivedRoutines(loadedArchivedRoutines);
    setFriendships(loadedFriendships);
    setAssignments(loadedAssignments);
    setStartupAssignmentIds(
      loadedAssignments
        .filter((assignment) => assignment.assigneeId === userId && assignment.status === "pending")
        .map((assignment) => assignment.id),
    );

    try {
      setTodos(await fetchTodos());
    } catch (todoError) {
      setTodos([]);
      setError(todoError instanceof Error ? todoError.message : "Failed to load tasks");
    }
  }

  async function loadAgentSettingsForSession(session: Session) {
    try {
      const settings = await fetchAgentSettings();
      setAgentSettings(settings);
      setAgentSettingsModel(settings.llmModel);
      setHasAiAccess(Boolean(settings.hasApiKey && (session.aiEnabled || session.isAdmin)));
    } catch (settingsError) {
      setError(settingsError instanceof Error ? settingsError.message : "Failed to load agent settings");
    }
  }

  async function submitLogin() {
    const nextLoginId = loginForm.trim();
    if (!nextLoginId || !passwordForm) return;
    if (passwordForm.length < 8 && !(nextLoginId.toLowerCase() === "test" && passwordForm === "TEST")) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setIsSaving(true);
    setError("");

    try {
      const loggedInId = await login(nextLoginId, passwordForm);
      const session = await fetchSession();
      setLoginId(loggedInId);
      setDisplayLoginId(session.displayLoginId ?? loggedInId);
      setLoginForm(loggedInId);
      setDisplayName(session.displayName ?? "");
      setDisplayNameDraft(session.displayName ?? "");
      setIsAdmin(Boolean(session.isAdmin));
      setHasAiAccess(false);
      setAiAccessSchemaMissing(Boolean(session.aiAccessSchemaMissing));
      await loadAgentSettingsForSession(session);
      if (session.isAdmin) {
        const adminResult = await fetchAdminUsers();
        setAdminUsers(adminResult.users);
        setAiAccessSchemaMissing(adminResult.aiAccessSchemaMissing);
      } else {
        setAdminUsers([]);
      }
      void loadAnnouncements();
      setIsEditingDisplayName(false);
      setPasswordForm("");
      await loadGoalData(loggedInId);
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : "Failed to login");
    } finally {
      setIsSaving(false);
    }
  }

  async function submitSignup() {
    const nextLoginId = loginForm.trim();
    if (!nextLoginId || !passwordForm) return;
    if (passwordForm.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setIsSaving(true);
    setError("");

    try {
      const signedUpId = await signup(nextLoginId, passwordForm, displayNameDraft);
      const session = await fetchSession();
      setLoginId(signedUpId);
      setDisplayLoginId(session.displayLoginId ?? signedUpId);
      setLoginForm(signedUpId);
      setDisplayName(displayNameDraft.trim());
      setDisplayNameDraft(displayNameDraft.trim());
      setIsAdmin(Boolean(session.isAdmin));
      setHasAiAccess(false);
      setAiAccessSchemaMissing(Boolean(session.aiAccessSchemaMissing));
      await loadAgentSettingsForSession(session);
      setAdminUsers([]);
      void loadAnnouncements();
      setIsEditingDisplayName(false);
      setPasswordForm("");
      await loadGoalData(signedUpId);
    } catch (signupError) {
      setError(signupError instanceof Error ? signupError.message : "Failed to sign up");
    } finally {
      setIsSaving(false);
    }
  }

  async function submitLogout() {
    setIsSaving(true);
    setError("");

    try {
      await logout();
      setLoginId(null);
      setDisplayLoginId(null);
      setDisplayName("");
      setDisplayNameDraft("");
      setIsAdmin(false);
      setHasAiAccess(false);
      setAiAccessSchemaMissing(false);
      setAdminUsers([]);
      setIsAdminUserListExpanded(true);
      setIsAdminAgentSettingsExpanded(true);
      setAnnouncementQueue([]);
      setActiveAnnouncement(null);
      setAnnouncementsSchemaMissing(false);
      setIsEditingDisplayName(false);
      setPasswordForm("");
      resetGoalState();
    } catch (logoutError) {
      setError(logoutError instanceof Error ? logoutError.message : "Failed to logout");
    } finally {
      setIsSaving(false);
    }
  }

  async function submitAccountDeletion() {
    if (accountDeleteConfirm !== "DELETE") {
      setError("Type DELETE to confirm account deletion.");
      return;
    }

    setIsSaving(true);
    setError("");

    try {
      await deleteAccount(accountDeletePassword);
      setLoginId(null);
      setDisplayLoginId(null);
      setLoginForm("");
      setDisplayName("");
      setDisplayNameDraft("");
      setIsAdmin(false);
      setHasAiAccess(false);
      setAiAccessSchemaMissing(false);
      setAdminUsers([]);
      setIsAdminUserListExpanded(true);
      setIsAdminAgentSettingsExpanded(true);
      setAnnouncementQueue([]);
      setActiveAnnouncement(null);
      setAnnouncementsSchemaMissing(false);
      setIsEditingDisplayName(false);
      setPasswordForm("");
      setAccountDeletePassword("");
      setAccountDeleteConfirm("");
      setIsAccountDeleteOpen(false);
      resetGoalState();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Failed to delete account");
    } finally {
      setIsSaving(false);
    }
  }

  async function submitAgentSettings() {
    if (!canManageAgentSettings) {
      setError(language === "ko" ? "관리자만 AI Agent 설정을 변경할 수 있습니다." : "Only admins can change AI Agent settings.");
      return;
    }
    const model = agentSettingsModel.trim();
    if (!model) {
      setError("LLM model name is required.");
      return;
    }
    if (!agentKeyToEdit && !agentSettingsApiKey.trim()) {
      setError("API key is required.");
      return;
    }

    setIsSaving(true);
    setError("");

    try {
      const settings = await saveAgentSettings({
        llmModel: model,
        apiKey: agentSettingsApiKey,
        clearApiKey: false,
        activeKeyId: agentSettings.activeKeyId,
        updateKeyId: agentKeyToEdit?.id,
      });
      setAgentSettings(settings);
      setAgentSettingsModel(settings.llmModel);
      setAgentSettingsApiKey("");
      setAgentKeyToEdit(null);
      setIsAgentSettingsModalOpen(false);
    } catch (settingsError) {
      setError(settingsError instanceof Error ? settingsError.message : "Failed to save agent settings");
    } finally {
      setIsSaving(false);
    }
  }

  function toggleAgentEnabled(isEnabled: boolean) {
    setIsAgentEnabled(isEnabled);
    if (!isEnabled) setIsAgentPanelExpanded(false);
  }

  function openAgentSettingsModal() {
    if (!canManageAgentSettings) return;
    setAgentKeyToEdit(null);
    setAgentSettingsModel(agentSettings.llmModel || "gpt-4o-mini");
    setAgentSettingsApiKey("");
    setIsAgentSettingsModalOpen(true);
  }

  function openAgentKeyEditModal(key: AgentKeySetting) {
    if (!canManageAgentSettings) return;
    setAgentKeyToEdit(key);
    setAgentSettingsModel(key.llmModel || "gpt-4o-mini");
    setAgentSettingsApiKey("");
    setIsAgentSettingsModalOpen(true);
  }

  function closeAgentSettingsModal() {
    setIsAgentSettingsModalOpen(false);
    setAgentKeyToEdit(null);
    setAgentSettingsModel(agentSettings.llmModel || "gpt-4o-mini");
    setAgentSettingsApiKey("");
  }

  async function selectAgentApiKey(keyId: string, llmModel?: string) {
    if (!canManageAgentSettings) return;
    setIsSaving(true);
    setError("");

    try {
      const settings = await saveAgentSettings({
        llmModel: llmModel?.trim() || agentSettingsModel.trim() || agentSettings.llmModel,
        activeKeyId: keyId,
      });
      setAgentSettings(settings);
      setAgentSettingsModel(settings.llmModel);
      setAgentSettingsApiKey("");
    } catch (settingsError) {
      setError(settingsError instanceof Error ? settingsError.message : "Failed to select API key");
    } finally {
      setIsSaving(false);
    }
  }

  async function confirmDeleteAgentApiKey() {
    if (!agentKeyToDelete || !canManageAgentSettings) return;

    setIsSaving(true);
    setError("");

    try {
      const settings = await saveAgentSettings({
        llmModel: agentSettingsModel.trim() || agentSettings.llmModel,
        deleteKeyId: agentKeyToDelete.id,
      });
      setAgentSettings(settings);
      setAgentSettingsModel(settings.llmModel);
      setAgentSettingsApiKey("");
      setAgentKeyToDelete(null);
    } catch (settingsError) {
      setError(settingsError instanceof Error ? settingsError.message : "Failed to delete API key");
    } finally {
      setIsSaving(false);
    }
  }

  async function reloadAdminUsers() {
    if (!isAdmin) return;
    setIsSaving(true);
    setError("");

    try {
      const result = await fetchAdminUsers();
      setAdminUsers(result.users);
      setAiAccessSchemaMissing(result.aiAccessSchemaMissing);
    } catch (adminError) {
      setError(adminError instanceof Error ? adminError.message : "Failed to load admin users");
    } finally {
      setIsSaving(false);
    }
  }

  async function updateAdminUserAiAccess(loginIdToUpdate: string, aiEnabled: boolean) {
    setIsSaving(true);
    setError("");

    try {
      const result = await saveAdminUserAiAccess(loginIdToUpdate, aiEnabled);
      setAdminUsers(result.users);
      setAiAccessSchemaMissing(result.aiAccessSchemaMissing);
      if (loginIdToUpdate === loginId) setHasAiAccess(Boolean(aiEnabled && agentSettings.hasApiKey));
    } catch (adminError) {
      setError(adminError instanceof Error ? adminError.message : "Failed to update AI access");
    } finally {
      setIsSaving(false);
    }
  }

  async function loadAnnouncements() {
    try {
      const result = await fetchAnnouncements();
      const dismissedIds = readDismissedAnnouncementIds();
      const visibleAnnouncements = result.announcements.filter((announcement) => !dismissedIds.includes(announcement.id));
      setAnnouncementsSchemaMissing(result.schemaMissing);
      setAnnouncementQueue(visibleAnnouncements);
      setActiveAnnouncement(visibleAnnouncements[0] ?? null);
      setShouldDismissActiveAnnouncement(false);
    } catch {
      setAnnouncementsSchemaMissing(true);
    }
  }

  function closeActiveAnnouncement() {
    if (!activeAnnouncement) return;
    const nextQueue = announcementQueue.filter((announcement) => announcement.id !== activeAnnouncement.id);
    if (shouldDismissActiveAnnouncement) {
      writeDismissedAnnouncementIds([...readDismissedAnnouncementIds(), activeAnnouncement.id]);
    }
    setAnnouncementQueue(nextQueue);
    setActiveAnnouncement(nextQueue[0] ?? null);
    setShouldDismissActiveAnnouncement(false);
  }

  function toggleAnnouncementRecipient(loginIdToToggle: string) {
    setSelectedAnnouncementUserIds((current) =>
      current.includes(loginIdToToggle)
        ? current.filter((item) => item !== loginIdToToggle)
        : [...current, loginIdToToggle],
    );
  }

  async function submitAnnouncement() {
    const message = announcementMessage.trim();
    if (!message) {
      setError(language === "ko" ? "공지 내용을 입력하세요." : "Enter an announcement message.");
      return;
    }
    if (announcementTargetMode === "selected" && selectedAnnouncementUserIds.length === 0) {
      setError(language === "ko" ? "공지 받을 회원을 선택하세요." : "Select at least one recipient.");
      return;
    }

    setIsSaving(true);
    setError("");

    try {
      await sendAnnouncement({
        message,
        targetUserIds: announcementTargetMode === "all" ? null : selectedAnnouncementUserIds,
      });
      setAnnouncementMessage("");
      setAnnouncementTargetMode("all");
      setSelectedAnnouncementUserIds([]);
      setIsAnnouncementModalOpen(false);
      setAnnouncementsSchemaMissing(false);
    } catch (announcementError) {
      setError(announcementError instanceof Error ? announcementError.message : "Failed to send announcement");
    } finally {
      setIsSaving(false);
    }
  }

  async function speakAgentResponse(message: string) {
    if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) return;

    const speechGeneration = (agentSpeechGeneration.current += 1);
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(message);
    utterance.lang = language === "ko" ? "ko-KR" : "en-US";
    utterance.voice = selectAgentSpeechVoice(await waitForSpeechVoices(), language) ?? null;
    if (speechGeneration !== agentSpeechGeneration.current) return;
    utterance.rate = language === "ko" ? 0.92 : 0.94;
    utterance.pitch = language === "ko" ? 1.02 : 1;
    utterance.volume = 1;
    window.speechSynthesis.speak(utterance);
  }

  function createAgentChatMessageId() {
    if ("crypto" in window && "randomUUID" in window.crypto) return window.crypto.randomUUID();
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function stopAgentSpeech() {
    agentSpeechGeneration.current += 1;
    window.speechSynthesis?.cancel();
  }

  function updateAgentPromptInput(value: string) {
    stopAgentSpeech();
    setAgentPrompt(value);
  }

  async function executeAgentPrompt(prompt: string, options?: { speakResponse?: boolean }) {
    const request = prompt.trim();
    if (!request) return;
    stopAgentSpeech();
    const clarification = pendingAgentClarification;
    if (clarification && isAgentClarificationCancel(request)) {
      setPendingAgentClarification(null);
      setAgentPrompt("");
      setError("");
      return;
    }

    const agentRequest = clarification
      ? buildClarifiedAgentPrompt(clarification.originalPrompt, clarification.question, request)
      : request;
    if (!hasAiAccess) {
      setError(
        language === "ko"
          ? "AI 사용 권한이 없습니다. 관리자에게 권한을 요청하세요."
          : "AI access is not enabled for this account. Ask an admin for access.",
      );
      return;
    }
    if (!agentSettings.hasApiKey) {
      setError(
        language === "ko"
          ? "Agent를 실행하려면 Settings에서 API key를 저장해야 합니다."
          : "Save an API key in Settings before running the agent.",
      );
      return;
    }

    setIsSaving(true);
    setIsAgentRunning(true);
    setError("");

    try {
      const conversationHistory = buildAgentConversationHistory(agentChatMessages);
      const result = await runAgentRequest(agentRequest, agentApplyChanges, currentAgentSelectedList, conversationHistory, agentPersona);
      setAgentPrompt("");
      setAgentChatMessages((messages) => [
        ...messages,
        { id: createAgentChatMessageId(), role: "user", content: request },
        { id: createAgentChatMessageId(), role: "agent", response: result },
      ]);
      setPendingAgentClarification(
        result.clarification
          ? {
              originalPrompt: clarification
                ? extendAgentClarificationHistory(clarification.originalPrompt, request)
                : result.clarification.originalPrompt,
              question: result.clarification.question,
            }
          : null,
      );
      setGoals(result.data.goals);
      setTodos(result.data.todos);
      setRoutineReloadKey((key) => key + 1);
      if (result.data.goals.length && !result.data.goals.some((goal) => goal.id === activeGoalId)) {
        setActiveGoalId(result.data.goals[0].id);
      }
      if (result.applied) {
        await refreshArchiveBinData();
      }
      if (options?.speakResponse) void speakAgentResponse(getAgentSpeechMessage(result, language));
    } catch (agentError) {
      setError(agentError instanceof Error ? agentError.message : "Failed to run agent");
    } finally {
      setIsAgentRunning(false);
      setIsSaving(false);
    }
  }

  function scheduleAgentVoiceAutoRun() {
    if (agentVoiceSilenceTimer.current) clearTimeout(agentVoiceSilenceTimer.current);

    agentVoiceSilenceTimer.current = setTimeout(() => {
      const prompt = agentVoiceDraft.current.trim();
      agentVoiceSilenceTimer.current = null;
      if (agentVoiceRestartTimer.current) clearTimeout(agentVoiceRestartTimer.current);
      agentVoiceRestartTimer.current = null;
      agentVoiceDraft.current = "";
      agentVoiceFinalTranscript.current = "";
      agentVoiceFinalResults.current = {};
      isAcceptingAgentVoiceResults.current = false;
      agentSpeechRecognition.current?.stop();
      setIsAgentListening(false);
      void executeAgentPrompt(prompt, { speakResponse: true });
    }, AGENT_VOICE_AUTO_RUN_DELAY_MS);
  }

  async function submitDisplayName() {
    setIsSaving(true);
    setError("");

    try {
      const nextDisplayName = await updateAccountDisplayName(displayNameDraft);
      setDisplayName(nextDisplayName);
      setDisplayNameDraft(nextDisplayName);
      setIsEditingDisplayName(false);
    } catch (displayNameError) {
      setError(displayNameError instanceof Error ? displayNameError.message : "Failed to update nickname");
    } finally {
      setIsSaving(false);
    }
  }

  function cancelDisplayNameEdit() {
    setDisplayNameDraft(displayName);
    setIsEditingDisplayName(false);
    setError("");
  }

  async function submitFriendSearch() {
    if (friendSearchQuery.trim().length < 2) return;

    setIsSaving(true);
    setError("");

    try {
      setFriendSearchResults(await searchFriends(friendSearchQuery));
    } catch (friendError) {
      setError(friendError instanceof Error ? friendError.message : "Failed to search users");
    } finally {
      setIsSaving(false);
    }
  }

  async function sendFriendRequest(addresseeId: string) {
    setIsSaving(true);
    setError("");

    try {
      setFriendships(await requestFriendship(addresseeId));
      setFriendSearchResults((users) => users.filter((user) => user.loginId !== addresseeId));
    } catch (friendError) {
      setError(friendError instanceof Error ? friendError.message : "Failed to request friend");
    } finally {
      setIsSaving(false);
    }
  }

  async function respondFriendRequest(friendshipId: string, status: "accepted" | "declined") {
    setIsSaving(true);
    setError("");

    try {
      setFriendships(await updateFriendship(friendshipId, status));
    } catch (friendError) {
      setError(friendError instanceof Error ? friendError.message : "Failed to update friend request");
    } finally {
      setIsSaving(false);
    }
  }

  async function submitAssignment() {
    if (!assignmentAssigneeId || !assignmentTitle.trim()) return;

    setIsSaving(true);
    setError("");

    try {
      const base = {
        kind: assignmentKind,
        assigneeId: assignmentAssigneeId,
        title: assignmentTitle.trim(),
        memo: assignmentMemo,
      };
      const payload =
        assignmentKind === "goal"
          ? {
              ...base,
              target: Number(assignmentTarget),
              unit: assignmentUnit,
              deadline: assignmentDeadline,
            }
          : assignmentKind === "todo"
            ? {
                ...base,
                targetDate: assignmentTargetDate,
                category: assignmentCategory,
              }
            : {
                ...base,
                startDate: assignmentStartDate,
                endDate: assignmentEndDate,
              };

      setAssignments(await createFriendAssignment(payload));
      setAssignmentTitle("");
      setAssignmentMemo("");
      setAssignmentCategory("");
      setIsAssignmentModalOpen(false);
    } catch (assignmentError) {
      setError(assignmentError instanceof Error ? assignmentError.message : "Failed to assign item");
    } finally {
      setIsSaving(false);
    }
  }

  async function respondAssignmentRequest(assignmentId: string, status: "accepted" | "declined") {
    setIsSaving(true);
    setError("");
    setAssignmentResponseError("");

    try {
      setAssignments(await updateAssignment(assignmentId, status));
      setStartupAssignmentIds((ids) => ids.filter((id) => id !== assignmentId));
      if (status === "accepted") {
        const [loadedGoals, loadedTodos, loadedRoutines] = await Promise.all([fetchGoals(), fetchTodos(), fetchRoutines()]);
        setGoals(loadedGoals);
        setTodos(loadedTodos);
        setRoutines(loadedRoutines);
        setRoutineReloadKey((key) => key + 1);
      }
    } catch (assignmentError) {
      const message = assignmentError instanceof Error ? assignmentError.message : "Failed to update assignment";
      setError(message);
      setAssignmentResponseError(message);
    } finally {
      setIsSaving(false);
    }
  }

  async function openAssignmentDetail(assignment: Assignment) {
    if (assignment.status !== "accepted" || !assignment.appliedItemId) return;

    setIsSaving(true);
    setError("");

    try {
      setAssignmentDetail(await fetchAssignmentDetail(assignment.id));
    } catch (assignmentError) {
      setError(assignmentError instanceof Error ? assignmentError.message : "Failed to load assignment detail");
    } finally {
      setIsSaving(false);
    }
  }

  function toggleAgentVoiceInput() {
    stopAgentSpeech();

    if (isAgentListening) {
      if (agentVoiceSilenceTimer.current) clearTimeout(agentVoiceSilenceTimer.current);
      if (agentVoiceRestartTimer.current) clearTimeout(agentVoiceRestartTimer.current);
      agentVoiceSilenceTimer.current = null;
      agentVoiceRestartTimer.current = null;
      agentVoiceDraft.current = "";
      agentVoiceFinalTranscript.current = "";
      agentVoiceFinalResults.current = {};
      isAcceptingAgentVoiceResults.current = false;
      agentSpeechRecognition.current?.stop();
      setIsAgentListening(false);
      return;
    }

    const speechWindow = window as SpeechRecognitionWindow;
    const SpeechRecognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setIsSpeechRecognitionAvailable(false);
      setError(
        language === "ko"
          ? "이 브라우저는 음성 입력을 지원하지 않습니다. Chrome 또는 Edge에서 시도해 주세요."
          : "This browser does not support voice input. Try Chrome or Edge.",
      );
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = language === "ko" ? "ko-KR" : "en-US";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      if (!isAcceptingAgentVoiceResults.current) return;

      const interimTranscripts: string[] = [];
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const transcript = result[0]?.transcript.trim();
        if (!transcript) continue;
        if (result.isFinal) {
          agentVoiceFinalResults.current[index] = transcript;
        } else {
          interimTranscripts.push(transcript);
        }
      }

      agentVoiceFinalTranscript.current = Object.keys(agentVoiceFinalResults.current)
        .map(Number)
        .sort((left, right) => left - right)
        .map((index) => agentVoiceFinalResults.current[index])
        .reduce((merged, transcript) => appendAgentSpeechTranscript(merged, transcript), "");

      const visiblePrompt = mergeAgentSpeechTranscripts([agentVoiceFinalTranscript.current, ...interimTranscripts]);
      if (!visiblePrompt) return;

      agentVoiceDraft.current = visiblePrompt;
      setAgentPrompt(visiblePrompt);
      scheduleAgentVoiceAutoRun();
    };
    recognition.onerror = (event) => {
      if (event.error === "no-speech" && isAcceptingAgentVoiceResults.current) {
        if (agentVoiceRestartTimer.current) clearTimeout(agentVoiceRestartTimer.current);
        agentVoiceRestartTimer.current = setTimeout(() => {
          agentVoiceRestartTimer.current = null;
          if (!isAcceptingAgentVoiceResults.current || agentSpeechRecognition.current !== recognition) return;

          try {
            recognition.start();
          } catch {
            isAcceptingAgentVoiceResults.current = false;
            agentSpeechRecognition.current = null;
            setIsAgentListening(false);
          }
        }, AGENT_VOICE_ERROR_RESTART_DELAY_MS);
        return;
      }

      if (agentVoiceSilenceTimer.current) clearTimeout(agentVoiceSilenceTimer.current);
      if (agentVoiceRestartTimer.current) clearTimeout(agentVoiceRestartTimer.current);
      agentVoiceSilenceTimer.current = null;
      agentVoiceRestartTimer.current = null;
      agentVoiceDraft.current = "";
      agentVoiceFinalTranscript.current = "";
      agentVoiceFinalResults.current = {};
      isAcceptingAgentVoiceResults.current = false;
      setError(
        language === "ko"
          ? `음성 입력을 사용할 수 없습니다: ${event.error}`
          : `Voice input failed: ${event.error}`,
      );
      setIsAgentListening(false);
    };
    recognition.onend = () => {
      if (agentSpeechRecognition.current !== recognition) return;

      if (isAcceptingAgentVoiceResults.current) {
        if (agentVoiceRestartTimer.current) clearTimeout(agentVoiceRestartTimer.current);
        agentVoiceRestartTimer.current = setTimeout(() => {
          agentVoiceRestartTimer.current = null;
          if (!isAcceptingAgentVoiceResults.current || agentSpeechRecognition.current !== recognition) return;

          try {
            recognition.start();
          } catch {
            isAcceptingAgentVoiceResults.current = false;
            agentSpeechRecognition.current = null;
            setIsAgentListening(false);
          }
        }, AGENT_VOICE_RESTART_DELAY_MS);
        return;
      }

      isAcceptingAgentVoiceResults.current = false;
      setIsAgentListening(false);
      agentSpeechRecognition.current = null;
    };

    agentSpeechRecognition.current = recognition;
    agentVoiceDraft.current = "";
    agentVoiceFinalTranscript.current = "";
    agentVoiceFinalResults.current = {};
    isAcceptingAgentVoiceResults.current = true;
    setError("");
    setIsAgentListening(true);
    try {
      recognition.start();
    } catch (voiceError) {
      agentSpeechRecognition.current = null;
      isAcceptingAgentVoiceResults.current = false;
      setIsAgentListening(false);
      setError(voiceError instanceof Error ? voiceError.message : "Failed to start voice input");
    }
  }

  async function submitAgentRequest() {
    await executeAgentPrompt(agentPrompt);
  }

  function handleAgentPromptKeyDown(event: ReactKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (isSaving || !agentPrompt.trim() || !canRunAgentRequest) return;
    void submitAgentRequest();
  }

  function handleInputSaveKeyDown(
    event: ReactKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    action: () => void | Promise<void>,
    disabled = false,
  ) {
    if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (disabled) return;
    void action();
  }

  async function applyProposedAgentActions(messageId: string, response: AgentResponse) {
    if (response.applied || response.actions.length === 0) return;

    setIsSaving(true);
    setIsAgentRunning(true);
    setError("");

    try {
      const result = await applyAgentActionRequest(response.actions);
      setAgentChatMessages((messages) =>
        messages.map((message) =>
          message.id === messageId && message.role === "agent"
            ? { ...message, response: result, status: undefined }
            : message,
        ),
      );
      setGoals(result.data.goals);
      setTodos(result.data.todos);
      setRoutineReloadKey((key) => key + 1);
      if (result.data.goals.length && !result.data.goals.some((goal) => goal.id === activeGoalId)) {
        setActiveGoalId(result.data.goals[0].id);
      }
      await refreshArchiveBinData();
    } catch (agentError) {
      setError(agentError instanceof Error ? agentError.message : "Failed to apply agent actions");
    } finally {
      setIsAgentRunning(false);
      setIsSaving(false);
    }
  }

  function cancelProposedAgentActions(messageId: string) {
    setAgentChatMessages((messages) =>
      messages.map((message) =>
        message.id === messageId && message.role === "agent" ? { ...message, status: "cancelled" } : message,
      ),
    );
    setError("");
  }

  function getAgentActionItemTitle(action: AgentAction, response?: AgentResponse) {
    if (action.title?.trim()) return action.title.trim();

    const itemId = action.id;
    if (itemId) {
      if (action.type.endsWith("_todo")) {
        const todo = [...todos, ...archivedTodos, ...deletedTodos, ...(response?.data.todos ?? [])].find(
          (item) => item.id === itemId,
        );
        return todo?.title ?? "";
      }

      if (action.type.endsWith("_routine")) {
        const routine = [
          ...archivedRoutines,
          ...deletedRoutines,
          ...(response?.data.routines ?? []),
        ].find((item) => item.id === itemId);
        return routine?.title ?? "";
      }

      const goal = [...goals, ...archivedGoals, ...deletedGoals, ...(response?.data.goals ?? [])].find(
        (item) => item.id === itemId,
      );
      return goal?.title ?? "";
    }

    if (action.goalId) {
      const goal = [...goals, ...archivedGoals, ...deletedGoals, ...(response?.data.goals ?? [])].find(
        (item) => item.id === action.goalId,
      );
      return goal ? `${goal.title} ${language === "ko" ? "기록" : "record"}` : "";
    }

    if (action.routineId) {
      const routine = [...archivedRoutines, ...deletedRoutines, ...(response?.data.routines ?? [])].find(
        (item) => item.id === action.routineId,
      );
      return routine ? `${routine.title} ${action.date ?? ""}`.trim() : "";
    }

    return "";
  }

  function formatAgentAction(action: AgentAction, response?: AgentResponse) {
    const itemTitle = getAgentActionItemTitle(action, response);
    return itemTitle ? `${action.type} · ${itemTitle}` : action.type;
  }

  function updateGoalTitleInput(title: string) {
    const parsed = parseKoreanDatePhrase(title);
    setDetectedGoalDate(parsed);
    setGoalForm((form) => ({ ...form, title, deadline: parsed?.iso ?? form.deadline }));
  }

  async function addGoal() {
    const parsedDate = parseKoreanDatePhrase(goalForm.title) ?? detectedGoalDate;
    const title = removeParsedDatePhrase(goalForm.title, parsedDate).trim() || goalForm.title.trim();
    const target = Number(goalForm.target);
    if (!title || !Number.isFinite(target)) return;

    setIsSaving(true);
    setError("");

    try {
      const result = await createGoal({
        title,
        memo: goalForm.memo,
        target,
        unit: goalForm.unit.trim() || "units",
        createdAt: parseDateInputValue(goalForm.startDate),
        deadline: parsedDate?.iso ?? goalForm.deadline,
      });
      setGoals(result.goals);
      setDeletedGoals((current) => current.filter((goal) => goal.id !== result.goal.id));
      setArchivedGoals((current) => current.filter((goal) => goal.id !== result.goal.id));
      setActiveGoalId(result.goal.id);
      setIsEditingGoal(false);
      setGoalDraft(toGoalDraft(result.goal));
      setEntryValue("0");
      setEntryMemo("");
      setEntryRecordedAt(toDateInputValue());
      setEditingEntryId(null);
      setGoalForm({ ...emptyGoalForm, startDate: toDateInputValue() });
      setDetectedGoalDate(null);
      setIsGoalModalOpen(false);
      setCurrentView("detail");
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : "Failed to add goal");
    } finally {
      setIsSaving(false);
    }
  }

  async function saveGoalOrder(nextGoals: Goal[], previousGoals: Goal[], movedGoalId: string) {
    if (nextGoals.map((goal) => goal.id).join("|") === previousGoals.map((goal) => goal.id).join("|")) return;

    setIsSaving(true);
    setError("");

    try {
      setGoals(await reorderGoalList(nextGoals.map((goal) => goal.id)));
      flashMovedItem("goal", movedGoalId);
    } catch (reorderError) {
      setGoals(previousGoals);
      setHighlightedGoalId(null);
      setError(reorderError instanceof Error ? reorderError.message : "Failed to reorder goals");
    } finally {
      setIsSaving(false);
    }
  }

  async function refreshArchiveBinData() {
    try {
      const [
        loadedDeletedGoals,
        loadedArchivedGoals,
        loadedDeletedTodos,
        loadedArchivedTodos,
        loadedDeletedRoutines,
        loadedArchivedRoutines,
      ] = await Promise.all([
        fetchDeletedGoals(),
        fetchArchivedGoals(),
        fetchDeletedTodos(),
        fetchArchivedTodos(),
        fetchDeletedRoutines(),
        fetchArchivedRoutines(),
      ]);
      setDeletedGoals(loadedDeletedGoals);
      setArchivedGoals(loadedArchivedGoals);
      setDeletedTodos(loadedDeletedTodos);
      setArchivedTodos(loadedArchivedTodos);
      setDeletedRoutines(loadedDeletedRoutines);
      setArchivedRoutines(loadedArchivedRoutines);
    } catch (archiveError) {
      setError(archiveError instanceof Error ? archiveError.message : "Failed to load archive and bin");
    }
  }

  function makeFloatingDragCard(card: HTMLElement, clientX: number, clientY: number) {
    const rect = card.getBoundingClientRect();
    const clone = card.cloneNode(true) as HTMLElement;
    clone.style.position = "fixed";
    clone.style.top = `${rect.top}px`;
    clone.style.left = `${rect.left}px`;
    clone.style.width = `${rect.width}px`;
    clone.style.opacity = "1";
    clone.style.background = "white";
    clone.style.boxShadow = "0 18px 40px rgba(15, 23, 42, 0.22)";
    clone.style.pointerEvents = "none";
    clone.style.zIndex = "9999";
    clone.style.transform = "scale(1.01)";
    clone.style.transition = "none";
    document.body.appendChild(clone);
    dragImageClone.current = clone;

    return {
      offsetX: clientX - rect.left,
      offsetY: clientY - rect.top,
    };
  }

  function removeDragImageClone() {
    dragImageClone.current?.remove();
    dragImageClone.current = null;
  }

  function moveFloatingDragCard(clientX: number, clientY: number, offsetX: number, offsetY: number) {
    if (!dragImageClone.current) return;
    dragImageClone.current.style.left = `${clientX - offsetX}px`;
    dragImageClone.current.style.top = `${clientY - offsetY}px`;
  }

  function getListReorderTargetId(clientX: number, clientY: number, kind: "goal" | "todo", draggedId: string) {
    const selector = `[data-reorder-kind="${kind}"]`;
    for (const element of document.elementsFromPoint(clientX, clientY)) {
      const targetCard = element.closest<HTMLElement>(selector);
      const targetId = targetCard?.dataset.reorderId;
      if (targetId && targetId !== draggedId) return targetId;
    }
    return null;
  }

  function lockListReorderScroll() {
    if (listReorderScrollLock.current) return;
    const body = document.body;
    const documentElement = document.documentElement;
    const scrollY = window.scrollY;
    listReorderScrollLock.current = {
      scrollY,
      bodyOverflow: body.style.overflow,
      bodyPosition: body.style.position,
      bodyTop: body.style.top,
      bodyWidth: body.style.width,
      bodyTouchAction: body.style.touchAction,
      documentOverscrollBehavior: documentElement.style.overscrollBehavior,
    };
    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.width = "100%";
    body.style.touchAction = "none";
    documentElement.style.overscrollBehavior = "none";
    window.addEventListener("touchmove", preventListReorderScrollEvent, { passive: false });
    window.addEventListener("wheel", preventListReorderScrollEvent, { passive: false });
  }

  function unlockListReorderScroll() {
    const lock = listReorderScrollLock.current;
    if (!lock) return;
    const body = document.body;
    const documentElement = document.documentElement;
    body.style.overflow = lock.bodyOverflow;
    body.style.position = lock.bodyPosition;
    body.style.top = lock.bodyTop;
    body.style.width = lock.bodyWidth;
    body.style.touchAction = lock.bodyTouchAction;
    documentElement.style.overscrollBehavior = lock.documentOverscrollBehavior;
    window.removeEventListener("touchmove", preventListReorderScrollEvent);
    window.removeEventListener("wheel", preventListReorderScrollEvent);
    listReorderScrollLock.current = null;
    window.scrollTo(0, lock.scrollY);
  }

  function isListReorderBlockedTarget(target: EventTarget | null) {
    if (!(target instanceof HTMLElement)) return true;
    return Boolean(target.closest("button, input, textarea, select, label, a"));
  }

  function clearListReorderLongPressTimer(timerRef: { current: ReturnType<typeof setTimeout> | null }) {
    if (!timerRef.current) return;
    clearTimeout(timerRef.current);
    timerRef.current = null;
  }

  function startListReorderLongPress(
    event: ReactPointerEvent<HTMLElement>,
    stateRef: { current: ReorderLongPressState | null },
    timerRef: { current: ReturnType<typeof setTimeout> | null },
    onLongPress: (card: HTMLElement, clientX: number, clientY: number) => void,
    disabled = false,
  ) {
    if (disabled || isListReorderBlockedTarget(event.target)) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const card = event.currentTarget.closest<HTMLElement>("[data-reorder-card]");
    if (!card) return;

    clearListReorderLongPressTimer(timerRef);
    stateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      didLongPress: false,
      card,
      captureTarget: event.currentTarget,
    };
    timerRef.current = setTimeout(() => {
      const pressState = stateRef.current;
      if (!pressState || pressState.pointerId !== event.pointerId) return;
      pressState.didLongPress = true;
      try {
        pressState.captureTarget.setPointerCapture(pressState.pointerId);
      } catch {
        stateRef.current = null;
        return;
      }
      onLongPress(pressState.card, pressState.startX, pressState.startY);
    }, LIST_REORDER_LONG_PRESS_MS);
  }

  function moveListReorderLongPress(
    event: ReactPointerEvent<HTMLElement>,
    stateRef: { current: ReorderLongPressState | null },
    timerRef: { current: ReturnType<typeof setTimeout> | null },
  ) {
    const pressState = stateRef.current;
    if (!pressState || pressState.pointerId !== event.pointerId) return;
    if (pressState.didLongPress) {
      event.preventDefault();
      return;
    }

    const distance = Math.hypot(event.clientX - pressState.startX, event.clientY - pressState.startY);
    if (distance > LIST_REORDER_DRAG_CANCEL_DISTANCE) {
      clearListReorderLongPressTimer(timerRef);
      stateRef.current = null;
    }
  }

  function endListReorderLongPress(
    event: ReactPointerEvent<HTMLElement>,
    stateRef: { current: ReorderLongPressState | null },
    timerRef: { current: ReturnType<typeof setTimeout> | null },
  ) {
    const pressState = stateRef.current;
    if (!pressState || pressState.pointerId !== event.pointerId) return;
    clearListReorderLongPressTimer(timerRef);
    safeReleasePointerCapture(pressState.captureTarget, event.pointerId);
    stateRef.current = null;
  }

  function clearNavItemLongPressTimer() {
    if (!navItemLongPressTimer.current) return;
    clearTimeout(navItemLongPressTimer.current);
    navItemLongPressTimer.current = null;
  }

  function saveNavMenuOrder(nextOrder: TrackerView[]) {
    const normalizedOrder = normalizeNavMenuOrder(nextOrder);
    latestNavMenuOrder.current = normalizedOrder;
    setNavMenuOrder(normalizedOrder);
    writeStoredNavMenuOrder(normalizedOrder);
  }

  function startNavItemDrag(event: ReactPointerEvent<HTMLButtonElement>, itemId: TrackerView) {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.stopPropagation();
    clearNavItemLongPressTimer();
    navItemDragState.current = {
      pointerId: event.pointerId,
      itemId,
      startX: event.clientX,
      startY: event.clientY,
      didLongPress: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    navItemLongPressTimer.current = setTimeout(() => {
      const dragState = navItemDragState.current;
      if (!dragState || dragState.pointerId !== event.pointerId) return;
      dragState.didLongPress = true;
      suppressNextNavClick.current = true;
      setDraggingNavItemId(itemId);
      setNavItemDropTargetId(itemId);
    }, NAV_ITEM_LONG_PRESS_MS);
  }

  function moveNavItemDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const dragState = navItemDragState.current;
    if (!dragState || dragState.pointerId !== event.pointerId) return;

    const movedBeforeLongPress =
      Math.hypot(event.clientX - dragState.startX, event.clientY - dragState.startY) > NAV_ITEM_DRAG_CANCEL_DISTANCE;
    if (!dragState.didLongPress && movedBeforeLongPress) {
      clearNavItemLongPressTimer();
      return;
    }
    if (!dragState.didLongPress) return;

    event.preventDefault();
    const targetItemId = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-nav-item-id]")
      ?.dataset.navItemId as TrackerView | undefined;
    if (!targetItemId || targetItemId === dragState.itemId || !DEFAULT_NAV_MENU_ORDER.includes(targetItemId)) return;

    setNavItemDropTargetId(targetItemId);
    setNavMenuOrder((currentOrder) => {
      const normalizedOrder = normalizeNavMenuOrder(currentOrder);
      const fromIndex = normalizedOrder.indexOf(dragState.itemId);
      const toIndex = normalizedOrder.indexOf(targetItemId);
      const nextOrder = moveToIndex(normalizedOrder, fromIndex, toIndex);
      latestNavMenuOrder.current = nextOrder;
      return nextOrder;
    });
  }

  function endNavItemDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const dragState = navItemDragState.current;
    if (!dragState || dragState.pointerId !== event.pointerId) return;

    clearNavItemLongPressTimer();
    safeReleasePointerCapture(event.currentTarget, event.pointerId);
    navItemDragState.current = null;

    if (dragState.didLongPress) {
      saveNavMenuOrder(latestNavMenuOrder.current);
      window.setTimeout(() => {
        suppressNextNavClick.current = false;
      }, 0);
    }
    setDraggingNavItemId(null);
    setNavItemDropTargetId(null);
  }

  function startNavDrag(event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    const nav = navRef.current;
    if (!nav || nav.scrollWidth <= nav.clientWidth) return;

    navDragState.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      scrollLeft: nav.scrollLeft,
      didMove: false,
    };
    nav.setPointerCapture(event.pointerId);
  }

  function moveNavDrag(event: ReactPointerEvent<HTMLElement>) {
    const dragState = navDragState.current;
    const nav = navRef.current;
    if (!dragState || !nav || dragState.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - dragState.startX;
    if (Math.abs(deltaX) > 4) {
      dragState.didMove = true;
      suppressNextNavClick.current = true;
    }
    if (dragState.didMove) event.preventDefault();
    nav.scrollLeft = dragState.scrollLeft - deltaX;
  }

  function endNavDrag(event: ReactPointerEvent<HTMLElement>) {
    const dragState = navDragState.current;
    const nav = navRef.current;
    if (!dragState || !nav || dragState.pointerId !== event.pointerId) return;

    safeReleasePointerCapture(nav, event.pointerId);
    navDragState.current = null;
    if (dragState.didMove) {
      window.setTimeout(() => {
        suppressNextNavClick.current = false;
      }, 0);
    }
  }

  function startScreenSwipe(event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
    if (isSwipeNavigationBlockedTarget(event.target)) return;
    if (currentView !== "detail" && !normalizeNavMenuOrder(navMenuOrder).includes(currentView)) return;

    if (screenSwipeAnimationTimer.current) clearTimeout(screenSwipeAnimationTimer.current);
    setIsScreenSwipeAnimating(false);
    setScreenSwipeOffset(0);
    screenSwipeState.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      didSwipe: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveScreenSwipe(event: ReactPointerEvent<HTMLElement>) {
    const swipeState = screenSwipeState.current;
    if (!swipeState || swipeState.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - swipeState.startX;
    const deltaY = event.clientY - swipeState.startY;
    if (Math.abs(deltaX) > 14 && Math.abs(deltaX) > Math.abs(deltaY) * 1.25) {
      swipeState.didSwipe = true;
      event.preventDefault();
      const viewportWidth = window.innerWidth || 1;
      setScreenSwipeOffset(Math.max(-viewportWidth, Math.min(viewportWidth, deltaX)));
    }
  }

  function endScreenSwipe(event: ReactPointerEvent<HTMLElement>) {
    const swipeState = screenSwipeState.current;
    if (!swipeState || swipeState.pointerId !== event.pointerId) return;

    safeReleasePointerCapture(event.currentTarget, event.pointerId);
    screenSwipeState.current = null;

    const deltaX = event.clientX - swipeState.startX;
    const deltaY = event.clientY - swipeState.startY;
    const isHorizontalSwipe =
      Math.abs(deltaX) >= SWIPE_MIN_DISTANCE &&
      Math.abs(deltaY) <= SWIPE_MAX_VERTICAL_DRIFT &&
      Math.abs(deltaX) > Math.abs(deltaY) * 1.25;
    if (!isHorizontalSwipe) {
      settleScreenSwipe(0);
      return;
    }

    const nextView = getSwipeTargetView(currentView, deltaX, normalizeNavMenuOrder(navMenuOrder));
    if (!nextView) {
      settleScreenSwipe(0);
      return;
    }

    suppressNextScreenClick.current = true;
    setIsScreenSwipeAnimating(true);
    setScreenSwipeOffset(deltaX > 0 ? window.innerWidth : -window.innerWidth);
    screenSwipeAnimationTimer.current = window.setTimeout(() => {
      navigateToView(nextView);
      window.requestAnimationFrame(() => window.scrollTo({ top: 0, left: 0, behavior: "auto" }));
      setIsScreenSwipeAnimating(false);
      setScreenSwipeOffset(0);
      screenSwipeAnimationTimer.current = null;
    }, 220);
    window.setTimeout(() => {
      suppressNextScreenClick.current = false;
    }, 300);
  }

  function settleScreenSwipe(offset: number) {
    setIsScreenSwipeAnimating(true);
    setScreenSwipeOffset(offset);
    if (screenSwipeAnimationTimer.current) clearTimeout(screenSwipeAnimationTimer.current);
    screenSwipeAnimationTimer.current = window.setTimeout(() => {
      setIsScreenSwipeAnimating(false);
      setScreenSwipeOffset(0);
      screenSwipeAnimationTimer.current = null;
    }, 180);
  }

  function cancelScreenSwipe(event: ReactPointerEvent<HTMLElement>) {
    const swipeState = screenSwipeState.current;
    if (!swipeState || swipeState.pointerId !== event.pointerId) return;

    safeReleasePointerCapture(event.currentTarget, event.pointerId);
    screenSwipeState.current = null;
    settleScreenSwipe(0);
  }

  function startGoalDrag(card: HTMLElement, clientX: number, clientY: number, goalId: string) {
    if (isSaving) {
      return;
    }

    const dragOffset = makeFloatingDragCard(card, clientX, clientY);
    if (!dragOffset) return;

    lockListReorderScroll();
    goalsBeforeDrag.current = goals;
    latestDraggedGoals.current = goals;
    setDraggingGoalId(goalId);
    setGoalDropTargetId(goalId);
    suppressGoalClickAfterDrag.current = true;

    const handlePointerMove = (pointerEvent: PointerEvent) => {
      pointerEvent.preventDefault();
      moveFloatingDragCard(pointerEvent.clientX, pointerEvent.clientY, dragOffset.offsetX, dragOffset.offsetY);

      const targetGoalId = getListReorderTargetId(pointerEvent.clientX, pointerEvent.clientY, "goal", goalId);
      if (!targetGoalId) return;

      setGoalDropTargetId(targetGoalId);
      setGoals((currentGoals) => {
        const fromIndex = currentGoals.findIndex((goal) => goal.id === goalId);
        const toIndex = currentGoals.findIndex((goal) => goal.id === targetGoalId);
        const nextGoals = moveToIndex(currentGoals, fromIndex, toIndex);
        latestDraggedGoals.current = nextGoals;
        return nextGoals;
      });
    };

    const handlePointerUp = () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);

      const previousGoals = goalsBeforeDrag.current;
      const nextGoals = latestDraggedGoals.current;

      setDraggingGoalId(null);
      setGoalDropTargetId(null);
      removeDragImageClone();
      unlockListReorderScroll();
      goalsBeforeDrag.current = null;
      latestDraggedGoals.current = null;

      if (previousGoals && nextGoals) {
        void saveGoalOrder(nextGoals, previousGoals, goalId);
      }

      window.setTimeout(() => {
        suppressGoalClickAfterDrag.current = false;
      }, 0);
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: false });
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
  }

  function updateTodoTitleInput(title: string) {
    const parsed = parseKoreanDatePhrase(title);
    setDetectedTodoDate(parsed);
    setTodoTitle(title);
    if (parsed) setTodoTargetDate(parsed.iso);
  }

  async function toggleGoalFocus(goal: Goal) {
    const previousGoals = goals;
    const focused = !goal.focused;
    setGoals((current) => current.map((item) => (item.id === goal.id ? { ...item, focused } : item)));
    setIsSaving(true);
    setError("");

    try {
      setGoals(await patchGoal(goal.id, { focused }));
    } catch (updateError) {
      setGoals(previousGoals);
      setError(updateError instanceof Error ? updateError.message : "Failed to update focus mark");
    } finally {
      setIsSaving(false);
    }
  }

  async function toggleTodoFocus(todo: Todo) {
    const previousTodos = todos;
    const focused = !todo.focused;
    setTodos((current) => current.map((item) => (item.id === todo.id ? { ...item, focused } : item)));
    setIsSaving(true);
    setError("");

    try {
      setTodos(await patchTodo(todo.id, { focused }));
    } catch (updateError) {
      setTodos(previousTodos);
      setError(updateError instanceof Error ? updateError.message : "Failed to update focus mark");
    } finally {
      setIsSaving(false);
    }
  }

  async function addTodoItem() {
    const parsedDate = parseKoreanDatePhrase(todoTitle) ?? detectedTodoDate;
    const title = removeParsedDatePhrase(todoTitle, parsedDate).trim() || todoTitle.trim();
    const targetDate = (parsedDate?.iso ?? todoTargetDate).trim();
    const category = todoCategory.trim();
    if (!title || !targetDate || !loginId) return;

    setIsSaving(true);
    setError("");

    try {
      const result = await createTodo(title, targetDate, category);
      setTodos(result.todos);
      setTodoTitle("");
      setDetectedTodoDate(null);
      setTodoTargetDate(toDateInputValue());
      setTodoCategory("");
      setIsTodoModalOpen(false);
      setCurrentView("todo");
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : "Failed to add task");
    } finally {
      setIsSaving(false);
    }
  }

  function startEditingTodo(todo: Todo) {
    setEditingTodoId(todo.id);
    setEditingTodoTitle(todo.title);
    setEditingTodoTargetDate(todo.targetDate ?? toDateInputValue());
    setEditingTodoCategory(todo.category);
    setTodoToDelete(null);
    setTodoActionMenuId(null);
  }

  function cancelEditingTodo() {
    setEditingTodoId(null);
    setEditingTodoTitle("");
    setEditingTodoTargetDate("");
    setEditingTodoCategory("");
  }

  function toggleTodoCategoryFilter(category: string) {
    setSelectedTodoCategories((current) =>
      current.includes(category) ? current.filter((item) => item !== category) : [...current, category],
    );
  }

  async function saveTodoTitle(todo: Todo) {
    if (!loginId) return;

    const parsedDate = parseKoreanDatePhrase(editingTodoTitle);
    const title = removeParsedDatePhrase(editingTodoTitle, parsedDate).trim() || editingTodoTitle.trim();
    const targetDate = (parsedDate?.iso ?? editingTodoTargetDate).trim();
    const category = editingTodoCategory.trim();
    if (!title) {
      setError("Todo title is required");
      return;
    }

    if (!targetDate) {
      setError("Todo target date is required");
      return;
    }

    if (title === todo.title && targetDate === (todo.targetDate ?? "") && category === todo.category) {
      cancelEditingTodo();
      return;
    }

    const previousTodos = todos;
    setTodos((current) => current.map((item) => (item.id === todo.id ? { ...item, title, targetDate, category } : item)));
    setIsSaving(true);
    setError("");

    try {
      setTodos(await patchTodo(todo.id, { title, targetDate, category }));
      cancelEditingTodo();
    } catch (updateError) {
      setTodos(previousTodos);
      setError(updateError instanceof Error ? updateError.message : "Failed to update task");
    } finally {
      setIsSaving(false);
    }
  }

  async function saveTodoOrder(nextTodos: Todo[], previousTodos: Todo[], movedTodoId: string) {
    if (nextTodos.map((todo) => todo.id).join("|") === previousTodos.map((todo) => todo.id).join("|")) return;

    setIsSaving(true);
    setError("");

    try {
      setTodos(await reorderTodoList(nextTodos.map((todo) => todo.id)));
      flashMovedItem("todo", movedTodoId);
    } catch (reorderError) {
      setTodos(previousTodos);
      setHighlightedTodoId(null);
      setError(reorderError instanceof Error ? reorderError.message : "Failed to reorder tasks");
    } finally {
      setIsSaving(false);
    }
  }

  function startTodoDrag(card: HTMLElement, clientX: number, clientY: number, todoId: string) {
    if (isSaving || editingTodoId !== null) {
      return;
    }

    const dragOffset = makeFloatingDragCard(card, clientX, clientY);
    if (!dragOffset) return;

    lockListReorderScroll();
    todosBeforeDrag.current = todos;
    latestDraggedTodos.current = todos;
    setDraggingTodoId(todoId);
    setTodoDropTargetId(todoId);

    const handlePointerMove = (pointerEvent: PointerEvent) => {
      pointerEvent.preventDefault();
      moveFloatingDragCard(pointerEvent.clientX, pointerEvent.clientY, dragOffset.offsetX, dragOffset.offsetY);

      const targetTodoId = getListReorderTargetId(pointerEvent.clientX, pointerEvent.clientY, "todo", todoId);
      if (!targetTodoId) return;

      setTodoDropTargetId(targetTodoId);
      setTodos((currentTodos) => {
        const fromIndex = currentTodos.findIndex((todo) => todo.id === todoId);
        const toIndex = currentTodos.findIndex((todo) => todo.id === targetTodoId);
        const nextTodos = moveToIndex(currentTodos, fromIndex, toIndex);
        latestDraggedTodos.current = nextTodos;
        return nextTodos;
      });
    };

    const handlePointerUp = () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);

      const previousTodos = todosBeforeDrag.current;
      const nextTodos = latestDraggedTodos.current;

      setDraggingTodoId(null);
      setTodoDropTargetId(null);
      removeDragImageClone();
      unlockListReorderScroll();
      todosBeforeDrag.current = null;
      latestDraggedTodos.current = null;

      if (previousTodos && nextTodos) {
        void saveTodoOrder(nextTodos, previousTodos, todoId);
      }
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: false });
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
  }

  function triggerSuccessConfetti() {
    const burstId = confettiBurstId.current + 1;
    confettiBurstId.current = burstId;
    const particles = Array.from({ length: 34 }, (_, index) => ({
      id: `${burstId}-${index}`,
      left: 12 + pseudoRandom(burstId * 100 + index) * 76,
      size: 6 + pseudoRandom(burstId * 200 + index) * 8,
      x: -120 + pseudoRandom(burstId * 300 + index) * 240,
      rotate: -180 + pseudoRandom(burstId * 400 + index) * 360,
      delay: pseudoRandom(burstId * 500 + index) * 0.16,
      duration: 1.9 + pseudoRandom(burstId * 600 + index) * 0.85,
      color: confettiColors[index % confettiColors.length],
    }));

    setConfettiParticles(particles);
    if (confettiTimer.current) clearTimeout(confettiTimer.current);
    confettiTimer.current = setTimeout(() => setConfettiParticles([]), 3000);
  }

  function triggerTodayChecklistCompleteReaction() {
    triggerSuccessConfetti();
    setIsBestDayMessageVisible(true);
    if (bestDayMessageTimer.current) clearTimeout(bestDayMessageTimer.current);
    bestDayMessageTimer.current = setTimeout(() => setIsBestDayMessageVisible(false), 3000);
  }

  function stopTodayChecklistCompleteReaction() {
    setConfettiParticles([]);
    setIsBestDayMessageVisible(false);
    if (confettiTimer.current) {
      clearTimeout(confettiTimer.current);
      confettiTimer.current = null;
    }
    if (bestDayMessageTimer.current) {
      clearTimeout(bestDayMessageTimer.current);
      bestDayMessageTimer.current = null;
    }
  }

  function handleTodoCardDoubleClick(
    event: ReactMouseEvent<HTMLElement>,
    todo: Todo,
    isEditingTodo: boolean,
  ) {
    const target = event.target;
    if (target instanceof Element && target.closest("button,[data-todo-action-menu]")) return;
    if (selectedTodoCount > 0 || isSaving) return;
    event.preventDefault();
    clearTextSelection();

    if (isEditingTodo) {
      if (!editingTodoTitle.trim() || !editingTodoTargetDate.trim()) return;
      void saveTodoTitle(todo);
      return;
    }

    if (editingTodoId !== null) return;
    startEditingTodo(todo);
  }

  function toggleTodoSelection(todoId: string) {
    setSelectedTodoIds((current) =>
      current.includes(todoId) ? current.filter((id) => id !== todoId) : [...current, todoId],
    );
  }

  async function toggleTodoCompleted(todo: Todo) {
    if (!loginId) return;

    const previousTodos = todos;
    const nextCompleted = !todo.completed;
    setTodos((current) => updateTodoCompletionAndMoveCompletedLast(current, [todo.id], nextCompleted));
    setIsSaving(true);
    setError("");

    try {
      const updatedTodos = await patchTodo(todo.id, { completed: nextCompleted });
      setTodos(
        nextCompleted
          ? await reorderTodoList(updateTodoCompletionAndMoveCompletedLast(updatedTodos, [todo.id], true).map((item) => item.id))
          : updatedTodos,
      );
      if (nextCompleted) triggerSuccessConfetti();
    } catch (updateError) {
      setTodos(previousTodos);
      setError(updateError instanceof Error ? updateError.message : "Failed to update task");
    } finally {
      setIsSaving(false);
    }
  }

  async function completeSelectedTodos() {
    if (!loginId || selectedTodos.length === 0) return;

    const todoIds = selectedTodos.filter((todo) => !todo.completed).map((todo) => todo.id);
    if (todoIds.length === 0) {
      setSelectedTodoIds([]);
      return;
    }

    const previousTodos = todos;
    setTodos((current) => updateTodoCompletionAndMoveCompletedLast(current, todoIds, true));
    setIsSaving(true);
    setError("");

    try {
      let latestTodos = previousTodos;
      for (const todoId of todoIds) {
        latestTodos = await patchTodo(todoId, { completed: true });
      }
      setTodos(await reorderTodoList(updateTodoCompletionAndMoveCompletedLast(latestTodos, todoIds, true).map((todo) => todo.id)));
      setSelectedTodoIds([]);
      triggerSuccessConfetti();
    } catch (updateError) {
      setTodos(previousTodos);
      setError(updateError instanceof Error ? updateError.message : "Failed to update task");
    } finally {
      setIsSaving(false);
    }
  }

  async function uncompleteSelectedTodos() {
    if (!loginId || selectedTodos.length === 0) return;

    const todoIds = selectedTodos.filter((todo) => todo.completed).map((todo) => todo.id);
    if (todoIds.length === 0) {
      setSelectedTodoIds([]);
      return;
    }

    const previousTodos = todos;
    setTodos((current) => updateTodoCompletionAndMoveCompletedLast(current, todoIds, false));
    setIsSaving(true);
    setError("");

    try {
      let latestTodos = previousTodos;
      for (const todoId of todoIds) {
        latestTodos = await patchTodo(todoId, { completed: false });
      }
      setTodos(latestTodos);
      setSelectedTodoIds([]);
    } catch (updateError) {
      setTodos(previousTodos);
      setError(updateError instanceof Error ? updateError.message : "Failed to update task");
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteSelectedTodos() {
    if (!loginId || selectedTodos.length === 0) return;

    const todoIds = selectedTodos.map((todo) => todo.id);
    const previousTodos = todos;
    const previousDeletedTodos = deletedTodos;
    setTodos((current) => current.filter((todo) => !todoIds.includes(todo.id)));
    setIsSaving(true);
    setError("");

    try {
      let latestTodos = previousTodos;
      let latestDeletedTodos = previousDeletedTodos;
      for (const todoId of todoIds) {
        const result = await removeTodo(todoId);
        latestTodos = result.todos;
        latestDeletedTodos = result.deletedTodos;
      }
      setTodos(latestTodos);
      setDeletedTodos(latestDeletedTodos);
      setSelectedTodoIds([]);
    } catch (deleteError) {
      setTodos(previousTodos);
      setDeletedTodos(previousDeletedTodos);
      setError(deleteError instanceof Error ? deleteError.message : "Failed to delete task");
    } finally {
      setIsSaving(false);
    }
  }

  function editSelectedTodo() {
    const [todo] = selectedTodos;
    if (selectedTodos.length !== 1 || !todo) return;
    startEditingTodo(todo);
  }

  async function archiveTodoItem(todoId: string) {
    if (!loginId || isSaving) return;
    setTodoActionMenuId(null);
    setIsSaving(true);
    setError("");

    try {
      const result = await archiveExistingTodo(todoId);
      setTodos(result.todos);
      setArchivedTodos(result.archivedTodos);
      setSelectedTodoIds((current) => current.filter((id) => id !== todoId));
      cancelEditingTodo();
      setSelectedCalendarTodoId(null);
    } catch (archiveError) {
      setError(archiveError instanceof Error ? archiveError.message : "Failed to archive task");
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteTodoItem(todoId: string) {
    if (!loginId) return;

    const previousTodos = todos;
    setTodos((current) => current.filter((todo) => todo.id !== todoId));

    setIsSaving(true);
    setError("");

    try {
      const result = await removeTodo(todoId);
      setTodos(result.todos);
      setDeletedTodos(result.deletedTodos);
      setTodoToDelete(null);
    } catch (deleteError) {
      setTodos(previousTodos);
      setError(deleteError instanceof Error ? deleteError.message : "Failed to delete task");
    } finally {
      setIsSaving(false);
    }
  }

  function updateActiveGoal(patch: GoalPatch) {
    if (!activeGoal) return;
    const goalId = activeGoal.id;
    const saveVersion = (goalSaveVersions.current[goalId] ?? 0) + 1;
    goalSaveVersions.current[goalId] = saveVersion;

    setGoals((currentGoals) =>
      currentGoals.map((goal) =>
        goal.id === goalId
          ? {
              ...goal,
              ...patch,
              target: patch.target !== undefined ? patch.target : goal.target,
              unit: patch.unit !== undefined ? patch.unit || "units" : goal.unit,
            }
          : goal,
      ),
    );

    pendingGoalPatches.current[goalId] = {
      ...pendingGoalPatches.current[goalId],
      ...patch,
    };

    clearTimeout(goalSaveTimers.current[goalId]);
    goalSaveTimers.current[goalId] = setTimeout(async () => {
      const patchToSave = pendingGoalPatches.current[goalId];
      delete pendingGoalPatches.current[goalId];

      if (!patchToSave) return;

      setIsSaving(true);
      setError("");

      try {
        const savedGoals = await patchGoal(goalId, patchToSave);
        const savedGoal = savedGoals.find((goal) => goal.id === goalId);

        if (savedGoal && goalSaveVersions.current[goalId] === saveVersion) {
          setGoals((currentGoals) => currentGoals.map((goal) => (goal.id === goalId ? savedGoal : goal)));
        }
      } catch (saveError) {
        setError(saveError instanceof Error ? saveError.message : "Failed to update goal");
      } finally {
        setIsSaving(false);
      }
    }, 350);
  }

  function commitGoalDraft(field: keyof Omit<GoalDraft, "goalId">, rawValue?: string) {
    if (!activeGoal) return;
    const draft = goalDraft?.goalId === activeGoal.id ? goalDraft : toGoalDraft(activeGoal);

    if (field === "title") {
      const parsedDate = parseKoreanDatePhrase(rawValue ?? draft.title);
      const title = removeParsedDatePhrase(rawValue ?? draft.title, parsedDate).trim() || (rawValue ?? draft.title).trim();
      if (!title) {
        setGoalDraft((draft) => (draft ? { ...draft, title: activeGoal.title } : draft));
        return;
      }
      if (title !== activeGoal.title) updateActiveGoal({ title });
      if (parsedDate?.iso && parsedDate.iso !== activeGoal.deadline) updateActiveGoal({ deadline: parsedDate.iso });
      setGoalDraft((draft) => (draft ? { ...draft, title } : draft));
      return;
    }

    if (field === "memo") {
      const memo = rawValue ?? draft.memo;
      if (memo !== activeGoal.memo) updateActiveGoal({ memo });
      return;
    }

    if (field === "target") {
      const targetText = rawValue ?? draft.target;
      const target = Number(targetText);
      if (!Number.isFinite(target)) {
        setGoalDraft((draft) => (draft ? { ...draft, target: String(activeGoal.target) } : draft));
        return;
      }
      if (target !== activeGoal.target) updateActiveGoal({ target });
      setGoalDraft((draft) => (draft ? { ...draft, target: String(target) } : draft));
      return;
    }

    if (field === "unit") {
      const unit = (rawValue ?? draft.unit).trim() || "units";
      if (unit !== activeGoal.unit) updateActiveGoal({ unit });
      setGoalDraft((draft) => (draft ? { ...draft, unit } : draft));
      return;
    }

    if (field === "deadline") {
      const deadline = rawValue ?? draft.deadline;
      if (deadline !== activeGoal.deadline) updateActiveGoal({ deadline });
      return;
    }

    if (field === "startDate") {
      const startDate = rawValue ?? draft.startDate;
      const createdAt = parseDateInputValue(startDate);
      if (createdAt !== activeGoal.createdAt) updateActiveGoal({ createdAt });
      setGoalDraft((draft) => (draft ? { ...draft, startDate: toDateInputValue(new Date(createdAt)) } : draft));
    }
  }

  function finishEditingGoal() {
    if (!activeGoal || !activeGoalDraft) return;
    commitGoalDraft("title", activeGoalDraft.title);
    commitGoalDraft("memo", activeGoalDraft.memo);
    commitGoalDraft("target", activeGoalDraft.target);
    commitGoalDraft("unit", activeGoalDraft.unit);
    commitGoalDraft("startDate", activeGoalDraft.startDate);
    commitGoalDraft("deadline", activeGoalDraft.deadline);
    setIsEditingGoal(false);
  }

  function startEditingGoalMemo() {
    if (!activeGoal) return;
    setGoalDraft(toGoalDraft(activeGoal));
    setIsEditingGoal(true);
  }

  function finishEditingGoalMemo() {
    if (!activeGoal || !activeGoalDraft) return;
    commitGoalDraft("memo", activeGoalDraft.memo);
    setIsEditingGoal(false);
  }

  function handleGoalMemoDoubleClick(action: () => void) {
    clearTextSelection();
    action();
  }

  function handleGoalMemoDoubleTap(
    event: ReactPointerEvent<HTMLElement>,
    action: () => void,
  ) {
    if (event.pointerType === "mouse") return;
    const now = Date.now();
    if (now - goalMemoDoubleTapTime.current < 340) {
      goalMemoDoubleTapTime.current = 0;
      clearTextSelection();
      action();
      return;
    }
    goalMemoDoubleTapTime.current = now;
  }

  function cancelEditingGoal() {
    if (activeGoal) setGoalDraft(toGoalDraft(activeGoal));
    setIsEditingGoal(false);
  }

  async function addEntry() {
    const value = Number(entryValue);
    if (!activeGoal || !Number.isFinite(value)) return;

    const previousProgressPercent = getGoalProgressValue(activeGoal, activeGoalChartMode);
    setIsSaving(true);
    setError("");

    try {
      const savedGoals = await createEntry(activeGoal.id, {
        value,
        memo: entryMemo.trim(),
        createdAt: parseDateInputValue(entryRecordedAt),
      });
      const savedGoal = savedGoals.find((goal) => goal.id === activeGoal.id);
      const nextProgressPercent = savedGoal ? getGoalProgressValue(savedGoal, activeGoalChartMode) : 0;
      setGoals(savedGoals);
      if (nextProgressPercent > previousProgressPercent) triggerSuccessConfetti();
      setEntryMemo("");
      setEntryRecordedAt(toDateInputValue());
      setEditingEntryId(null);
      setIsEntryModalOpen(false);
    } catch (entryError) {
      setError(entryError instanceof Error ? entryError.message : "Failed to add record");
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteGoal(goalId: string) {
    const nextGoals = goals.filter((goal) => goal.id !== goalId);
    if (activeGoalId === goalId) {
      const nextGoal = nextGoals[0] ?? null;
      const nextLatestEntry = getLatestEntry(nextGoal?.entries ?? []);
      setActiveGoalId(nextGoal?.id ?? null);
      setIsEditingGoal(false);
      setGoalDraft(nextGoal ? toGoalDraft(nextGoal) : null);
      setEntryValue(String(nextLatestEntry?.value ?? 0));
      setCurrentView("bin");
    }
    setGoals(nextGoals);
    setCurrentView("bin");
    setIsSaving(true);
    setError("");

    try {
      const result = await removeGoal(goalId);
      setGoals(result.goals);
      setDeletedGoals(result.deletedGoals);
      setArchivedGoals((current) => current.filter((goal) => goal.id !== goalId));
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Failed to delete goal");
    } finally {
      setIsSaving(false);
    }
  }

  async function archiveGoal(goalId: string) {
    const nextGoals = goals.filter((goal) => goal.id !== goalId);
    if (activeGoalId === goalId) {
      const nextGoal = nextGoals[0] ?? null;
      const nextLatestEntry = getLatestEntry(nextGoal?.entries ?? []);
      setActiveGoalId(nextGoal?.id ?? null);
      setIsEditingGoal(false);
      setGoalDraft(nextGoal ? toGoalDraft(nextGoal) : null);
      setEntryValue(String(nextLatestEntry?.value ?? 0));
      setCurrentView("archive");
    }
    setGoals(nextGoals);
    setIsSaving(true);
    setError("");

    try {
      const result = await archiveExistingGoal(goalId);
      setGoals(result.goals);
      setArchivedGoals(result.archivedGoals);
    } catch (archiveError) {
      setError(archiveError instanceof Error ? archiveError.message : "Failed to archive goal");
    } finally {
      setIsSaving(false);
    }
  }

  async function restoreGoal(goalId: string) {
    setIsSaving(true);
    setError("");

    try {
      const result = await restoreDeletedGoal(goalId);
      const restoredGoal = result.goals.find((goal) => goal.id === goalId) ?? null;
      const restoredLatestEntry = restoredGoal ? getLatestEntry(restoredGoal.entries) : null;
      setGoals(result.goals);
      setDeletedGoals(result.deletedGoals);
      setArchivedGoals(result.archivedGoals);
      setActiveGoalId(restoredGoal?.id ?? result.goals[0]?.id ?? null);
      setIsEditingGoal(false);
      setGoalDraft(restoredGoal ? toGoalDraft(restoredGoal) : result.goals[0] ? toGoalDraft(result.goals[0]) : null);
      setEntryValue(String(restoredLatestEntry?.value ?? getLatestEntry(result.goals[0]?.entries ?? [])?.value ?? 0));
      setEntryMemo("");
      setEntryRecordedAt(toDateInputValue());
      setEditingEntryId(null);
      setIsEntryModalOpen(false);
      setCurrentView("detail");
    } catch (restoreError) {
      setError(restoreError instanceof Error ? restoreError.message : "Failed to restore goal");
    } finally {
      setIsSaving(false);
    }
  }

  async function permanentlyDeleteGoal(goalId: string) {
    setIsSaving(true);
    setError("");

    try {
      const result = await permanentlyRemoveGoal(goalId);
      setGoals(result.goals);
      setDeletedGoals(result.deletedGoals);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Failed to permanently delete goal");
    } finally {
      setIsSaving(false);
    }
  }

  async function restoreTodo(todoId: string) {
    setIsSaving(true);
    setError("");

    try {
      const result = await restoreStoredTodo(todoId);
      setTodos(Array.isArray(result.todos) ? result.todos : []);
      setArchivedTodos(Array.isArray(result.archivedTodos) ? result.archivedTodos : []);
      setDeletedTodos(Array.isArray(result.deletedTodos) ? result.deletedTodos : []);
    } catch (restoreError) {
      setError(restoreError instanceof Error ? restoreError.message : "Failed to restore task");
    } finally {
      setIsSaving(false);
    }
  }

  async function permanentlyDeleteTodo(todoId: string) {
    setIsSaving(true);
    setError("");

    try {
      const result = await permanentlyRemoveTodo(todoId);
      setDeletedTodos(Array.isArray(result.deletedTodos) ? result.deletedTodos : []);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Failed to permanently delete task");
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteArchivedTodo(todoId: string) {
    setIsSaving(true);
    setError("");

    try {
      const result = await removeTodo(todoId);
      setTodos(result.todos);
      setArchivedTodos((current) => current.filter((todo) => todo.id !== todoId));
      setDeletedTodos(result.deletedTodos);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Failed to move task to bin");
    } finally {
      setIsSaving(false);
    }
  }

  async function restoreRoutine(routineId: string) {
    setIsSaving(true);
    setError("");

    try {
      const result = await restoreStoredRoutine(routineId);
      setArchivedRoutines(Array.isArray(result.archivedRoutines) ? result.archivedRoutines : []);
      setDeletedRoutines(Array.isArray(result.deletedRoutines) ? result.deletedRoutines : []);
      setRoutineReloadKey((key) => key + 1);
    } catch (restoreError) {
      setError(restoreError instanceof Error ? restoreError.message : "Failed to restore habit");
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteArchivedRoutine(routineId: string) {
    setIsSaving(true);
    setError("");

    try {
      await removeRoutine(routineId);
      setArchivedRoutines((current) => current.filter((routine) => routine.id !== routineId));
      setDeletedRoutines(await fetchDeletedRoutines());
      setRoutineReloadKey((key) => key + 1);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Failed to move habit to bin");
    } finally {
      setIsSaving(false);
    }
  }

  async function permanentlyDeleteRoutine(routineId: string) {
    setIsSaving(true);
    setError("");

    try {
      const result = await permanentlyRemoveRoutine(routineId);
      setDeletedRoutines(Array.isArray(result.deletedRoutines) ? result.deletedRoutines : []);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Failed to permanently delete habit");
    } finally {
      setIsSaving(false);
    }
  }

  async function emptyBin() {
    if (deletedItemCount === 0) return;

    const goalIds = deletedGoals.map((goal) => goal.id);
    const todoIds = deletedTodos.map((todo) => todo.id);
    const routineIds = deletedRoutines.map((routine) => routine.id);

    setIsSaving(true);
    setError("");

    try {
      await Promise.all([
        ...goalIds.map((goalId) => permanentlyRemoveGoal(goalId)),
        ...todoIds.map((todoId) => permanentlyRemoveTodo(todoId)),
        ...routineIds.map((routineId) => permanentlyRemoveRoutine(routineId)),
      ]);
      setDeletedGoals([]);
      setDeletedTodos([]);
      setDeletedRoutines([]);
      setIsEmptyBinModalOpen(false);
    } catch (deleteError) {
      await refreshArchiveBinData();
      setError(deleteError instanceof Error ? deleteError.message : "Failed to empty bin");
    } finally {
      setIsSaving(false);
    }
  }

  function selectGoal(goal: Goal) {
    const goalLatestEntry = getLatestEntry(goal.entries);
    flashMovedItem("goal", goal.id);
    setActiveGoalId(goal.id);
    setCurrentView("detail");
    setIsEditingGoal(false);
    setGoalDraft(toGoalDraft(goal));
    setEntryValue(String(goalLatestEntry?.value ?? 0));
    setEntryMemo("");
    setEntryRecordedAt(toDateInputValue());
    setEditingEntryId(null);
    setIsEntryModalOpen(false);
  }

  function startEditingEntry(entry: ProgressEntry) {
    setEditingEntryId(entry.id);
    setEditEntryValue(String(entry.value));
    setEditEntryMemo(entry.memo);
    setEditEntryRecordedAt(toDateInputValue(new Date(entry.createdAt)));
    setError("");
  }

  function handleEntryRecordDoubleClick(
    event: ReactMouseEvent<HTMLElement>,
    entry: ProgressEntry,
    isEditingEntry: boolean,
  ) {
    const target = event.target;
    if (target instanceof Element && target.closest("button")) return;
    if (isSaving) return;
    event.preventDefault();
    clearTextSelection();

    if (isEditingEntry) {
      if (!isNumberInputValueValid(editEntryValue)) return;
      void updateEntryRecord(entry.id);
      return;
    }

    if (editingEntryId !== null) return;
    startEditingEntry(entry);
  }

  async function updateEntryRecord(entryId: string) {
    const value = Number(editEntryValue);
    if (!activeGoal || !Number.isFinite(value)) return;

    const previousProgressPercent = getGoalProgressValue(activeGoal, activeGoalChartMode);
    setIsSaving(true);
    setError("");

    try {
      const savedGoals = await patchEntry(activeGoal.id, entryId, {
        value,
        memo: editEntryMemo.trim(),
        createdAt: parseDateInputValue(editEntryRecordedAt),
      });
      const savedGoal = savedGoals.find((goal) => goal.id === activeGoal.id);
      const nextProgressPercent = savedGoal ? getGoalProgressValue(savedGoal, activeGoalChartMode) : 0;
      setGoals(savedGoals);
      if (nextProgressPercent > previousProgressPercent) triggerSuccessConfetti();
      setEditingEntryId(null);
    } catch (entryError) {
      setError(entryError instanceof Error ? entryError.message : "Failed to update record");
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteEntryRecord(entryId: string) {
    if (!activeGoal) return;

    setIsSaving(true);
    setError("");

    try {
      const savedGoals = await removeEntry(activeGoal.id, entryId);
      setGoals(savedGoals);
      setEditingEntryId(null);
    } catch (entryError) {
      setError(entryError instanceof Error ? entryError.message : "Failed to delete record");
    } finally {
      setIsSaving(false);
    }
  }

  if (isLoading) {
    return <LoadingScreen isDarkMode={isDarkMode} />;
  }

  if (!loginId) {
    return (
      <LoginScreen
        loginId={loginForm}
        password={passwordForm}
        displayName={displayNameDraft}
        mode={authMode}
        language={language}
        error={error}
        isSaving={isSaving}
        onLoginIdChange={setLoginForm}
        onPasswordChange={setPasswordForm}
        onDisplayNameChange={setDisplayNameDraft}
        onModeChange={setAuthMode}
        onSubmit={submitLogin}
        onSignup={submitSignup}
      />
    );
  }

  const selectedTodoActionBar = selectedTodoCount > 0 ? (
    <div className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-3 right-3 z-[90] flex flex-wrap items-center gap-2 rounded-md border border-emerald-200 bg-white/95 p-2 text-xs shadow-lg backdrop-blur sm:bottom-4 sm:left-1/2 sm:right-auto sm:w-[min(44rem,calc(100vw-2rem))] sm:-translate-x-1/2">
      <span className="mr-auto px-1 font-semibold text-emerald-800">
        {language === "ko" ? `${selectedTodoCount}개 선택됨` : `${selectedTodoCount} selected`}
      </span>
      {selectedIncompleteTodoCount > 0 && (
        <button
          type="button"
          onClick={completeSelectedTodos}
          disabled={isSaving}
          className="flex h-8 items-center justify-center gap-1 rounded-md border border-emerald-200 px-2 font-semibold text-emerald-700 hover:bg-emerald-50 disabled:cursor-wait disabled:opacity-60 sm:px-3"
        >
          <CheckIcon />
          {text.completed}
        </button>
      )}
      {selectedCompletedTodoCount > 0 && (
        <button
          type="button"
          onClick={uncompleteSelectedTodos}
          disabled={isSaving}
          className="flex h-8 items-center justify-center rounded-md border border-amber-200 px-2 font-semibold text-amber-700 hover:bg-amber-50 disabled:cursor-wait disabled:opacity-60 sm:px-3"
        >
          {text.cancelCompleted}
        </button>
      )}
      <button
        type="button"
        onClick={deleteSelectedTodos}
        disabled={isSaving}
        className="flex h-8 items-center justify-center gap-1 rounded-md border border-red-200 px-2 font-semibold text-red-700 hover:bg-red-50 disabled:cursor-wait disabled:opacity-60 sm:px-3"
      >
        <BinIcon />
        {text.delete}
      </button>
      <button
        type="button"
        onClick={editSelectedTodo}
        disabled={isSaving || selectedTodoCount !== 1 || editingTodoId !== null}
        className="flex h-8 items-center justify-center gap-1 rounded-md border border-stone-300 px-2 font-semibold text-stone-700 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50 sm:px-3"
      >
        <EditIcon />
        {text.edit}
      </button>
      <button
        type="button"
        onClick={() => setSelectedTodoIds([])}
        disabled={isSaving}
        className="flex h-8 items-center justify-center rounded-md border border-stone-300 px-2 font-semibold text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60 sm:px-3"
      >
        {text.cancel}
      </button>
    </div>
  ) : null;

  const assignmentDetailGoal = assignmentDetail?.detail.kind === "goal" ? assignmentDetail.detail.item : null;
  const assignmentDetailGoalChartMode = assignmentDetailGoal ? getGoalChartMode(assignmentDetailGoal.id) : "raw";

  const assignmentDetailModal = assignmentDetail ? (
    <div className="fixed inset-0 z-[120] bg-stone-950/40 px-4 py-6 backdrop-blur-sm">
      <section className="md-dialog mx-auto grid max-h-[calc(100dvh-3rem)] w-full max-w-3xl gap-4 overflow-auto rounded-lg border border-stone-300 bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase tracking-[0.08em] text-emerald-700">
              {language === "ko" ? "부여 항목 상세" : "Assignment detail"}
            </div>
            <h2 className="mt-1 break-words text-xl font-bold text-stone-950">{assignmentDetail.title}</h2>
            <div className="mt-1 text-sm text-stone-500">
              {assignmentDetail.assignee?.displayName || assignmentDetail.assigneeId} · {assignmentDetail.kind}
            </div>
          </div>
          <button
            type="button"
            aria-label={text.close}
            onClick={() => setAssignmentDetail(null)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100"
          >
            <CloseIcon />
          </button>
        </div>

        {assignmentDetail.detail.kind === "goal" && (
          <div className="grid gap-4">
            <div className="grid gap-2 rounded-md border border-stone-200 bg-stone-50 px-3 py-3 text-sm sm:grid-cols-4">
              <div>
                <div className="text-xs font-medium text-stone-500">{text.current}</div>
                <div className="font-semibold text-stone-950">
                  {getGoalCurrentValue(assignmentDetail.detail.item, assignmentDetailGoalChartMode)}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium text-stone-500">{text.target}</div>
                <div className="font-semibold text-stone-950">
                  {assignmentDetail.detail.item.target} {assignmentDetail.detail.item.unit}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium text-stone-500">{text.deadline}</div>
                <div className="font-semibold text-stone-950">{assignmentDetail.detail.item.deadline || text.notSet}</div>
              </div>
              <div>
                <div className="text-xs font-medium text-stone-500">{text.progress}</div>
                <div className="font-semibold text-emerald-700">
                  {getGoalProgressValue(assignmentDetail.detail.item, assignmentDetailGoalChartMode)}%
                </div>
              </div>
            </div>
            <div className="rounded-md border border-stone-200 bg-white p-3">
              <div className="text-xs font-medium text-stone-500">{text.memo}</div>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-stone-800">
                {assignmentDetail.detail.item.memo || text.noMemo}
              </p>
            </div>
            <div className="grid gap-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold">{text.progressChart}</h3>
                <select
                  value={assignmentDetailGoalChartMode}
                  onChange={(event) =>
                    setGoalChartMode(assignmentDetail.detail.item.id, event.target.value as ProgressChartMode)
                  }
                  aria-label={text.chartValueMode}
                  className="h-8 rounded-md border border-stone-300 bg-white px-2 text-sm font-semibold text-stone-700 outline-none focus:border-emerald-600"
                >
                  <option value="raw">{text.chartRawValue}</option>
                  <option value="cumulative">{text.chartCumulativeValue}</option>
                </select>
              </div>
              <ProgressChart
                entries={assignmentDetail.detail.item.entries}
                scheduledEntries={assignmentDetail.detail.item.scheduledEntries}
                target={assignmentDetail.detail.item.target}
                unit={assignmentDetail.detail.item.unit}
                deadline={assignmentDetail.detail.item.deadline}
                mode={assignmentDetailGoalChartMode}
              />
            </div>
            <div className="grid gap-2">
              <h3 className="text-base font-semibold">{text.recordHistory}</h3>
              {assignmentDetail.detail.item.entries.length === 0 ? (
                <p className="rounded-md border border-stone-200 bg-white px-3 py-4 text-sm text-stone-600">
                  {text.noRecords}
                </p>
              ) : (
                assignmentDetail.detail.item.entries
                  .slice()
                  .sort((left, right) => right.createdAt - left.createdAt)
                  .map((entry) => (
                    <div key={entry.id} className="rounded-md border border-stone-200 bg-white p-3 text-sm">
                      <div className="flex min-w-0 items-center gap-3 overflow-hidden">
                        <span className="shrink-0 font-semibold">
                          {entry.value} {assignmentDetail.detail.kind === "goal" ? assignmentDetail.detail.item.unit : ""}
                        </span>
                        <span className="shrink-0 text-xs text-stone-500">{formatDate(entry.createdAt)}</span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap break-words text-stone-700">{entry.memo || "No memo"}</p>
                    </div>
                  ))
              )}
            </div>
          </div>
        )}

        {assignmentDetail.detail.kind === "todo" && (
          <div className="grid gap-3">
            <div className="grid gap-2 rounded-md border border-stone-200 bg-stone-50 px-3 py-3 text-sm sm:grid-cols-3">
              <div>
                <div className="text-xs font-medium text-stone-500">{language === "ko" ? "상태" : "Status"}</div>
                <div className={`font-semibold ${assignmentDetail.detail.item.completed ? "text-emerald-700" : "text-stone-950"}`}>
                  {assignmentDetail.detail.item.completed ? text.completed : text.notCompleted}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium text-stone-500">{text.targetDate}</div>
                <div className="font-semibold text-stone-950">
                  {assignmentDetail.detail.item.targetDate || text.notSet}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium text-stone-500">{text.category}</div>
                <div className="font-semibold text-stone-950">
                  {assignmentDetail.detail.item.category || text.noCategory}
                </div>
              </div>
            </div>
            <div className="rounded-md border border-stone-200 bg-white p-3 text-sm">
              <div className="text-xs font-medium text-stone-500">{language === "ko" ? "생성일" : "Created"}</div>
              <div className="mt-1 font-semibold text-stone-950">{formatDate(assignmentDetail.detail.item.createdAt)}</div>
            </div>
          </div>
        )}

        {assignmentDetail.detail.kind === "routine" && (
          <div className="grid gap-3">
            <div className="grid gap-2 rounded-md border border-stone-200 bg-stone-50 px-3 py-3 text-sm sm:grid-cols-4">
              <div>
                <div className="text-xs font-medium text-stone-500">{text.start}</div>
                <div className="font-semibold text-stone-950">{assignmentDetail.detail.item.startDate}</div>
              </div>
              <div>
                <div className="text-xs font-medium text-stone-500">{language === "ko" ? "종료일" : "End date"}</div>
                <div className="font-semibold text-stone-950">{assignmentDetail.detail.item.endDate}</div>
              </div>
              <div>
                <div className="text-xs font-medium text-stone-500">{language === "ko" ? "성공" : "Success"}</div>
                <div className="font-semibold text-emerald-700">
                  {assignmentDetail.detail.item.marks.filter((mark) => mark.status === "success").length}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium text-stone-500">{language === "ko" ? "실패" : "Failure"}</div>
                <div className="font-semibold text-red-700">
                  {assignmentDetail.detail.item.marks.filter((mark) => mark.status === "failure").length}
                </div>
              </div>
            </div>
            <div className="rounded-md border border-stone-200 bg-white p-3">
              <div className="text-xs font-medium text-stone-500">{text.memo}</div>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-stone-800">
                {assignmentDetail.detail.item.memo || text.noMemo}
              </p>
            </div>
            <div className="grid gap-2">
              <h3 className="text-base font-semibold">{language === "ko" ? "체크 기록" : "Check history"}</h3>
              {assignmentDetail.detail.item.marks.length === 0 ? (
                <p className="rounded-md border border-stone-200 bg-white px-3 py-4 text-sm text-stone-600">
                  {language === "ko" ? "아직 체크 기록이 없습니다." : "No habit marks yet."}
                </p>
              ) : (
                <div className="grid max-h-72 gap-2 overflow-auto">
                  {assignmentDetail.detail.item.marks
                    .slice()
                    .sort((left, right) => right.date.localeCompare(left.date))
                    .map((mark) => (
                      <div key={mark.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-stone-200 bg-white px-3 py-2 text-sm">
                        <span className="font-semibold text-stone-900">{mark.date}</span>
                        <span className={mark.status === "success" ? "font-semibold text-emerald-700" : "font-semibold text-red-700"}>
                          {mark.status === "success" ? (language === "ko" ? "성공" : "Success") : language === "ko" ? "실패" : "Failure"}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  ) : null;

  const assignmentFormModal = isAssignmentModalOpen ? (
    <div className="fixed inset-0 z-[120] bg-stone-950/40 px-4 py-6 backdrop-blur-sm">
      <section className="md-dialog mx-auto grid max-h-[calc(100dvh-3rem)] w-full max-w-lg gap-4 overflow-auto rounded-lg border border-stone-300 bg-white p-5 shadow-xl">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">{language === "ko" ? "친구에게 목표/습관/할일 부여" : "Assign to a friend"}</h2>
          <button
            type="button"
            aria-label={text.close}
            onClick={() => setIsAssignmentModalOpen(false)}
            disabled={isSaving}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
          >
            <CloseIcon />
          </button>
        </div>
        <div className="grid gap-3 text-sm">
          <div className="grid gap-2 sm:grid-cols-3">
            <select
              value={assignmentAssigneeId}
              onChange={(event) => setAssignmentAssigneeId(event.target.value)}
              className="min-w-0 rounded-md border border-stone-300 bg-white px-3 py-2 outline-none focus:border-emerald-600"
              aria-label={language === "ko" ? "친구 선택" : "Select friend"}
            >
              <option value="">{language === "ko" ? "친구 선택" : "Select friend"}</option>
              {acceptedFriends.map((friendship) => (
                <option key={friendship.friend.loginId} value={friendship.friend.loginId}>
                  {friendship.friend.displayName || friendship.friend.loginId}
                </option>
              ))}
            </select>
            <select
              value={assignmentKind}
              onChange={(event) => setAssignmentKind(event.target.value as AssignmentKind)}
              className="min-w-0 rounded-md border border-stone-300 bg-white px-3 py-2 outline-none focus:border-emerald-600"
              aria-label={language === "ko" ? "부여 종류" : "Assignment type"}
            >
              <option value="goal">{text.goalShort}</option>
              <option value="routine">{text.routineShort}</option>
              <option value="todo">{text.todoShort}</option>
            </select>
            <input
              value={assignmentTitle}
              onChange={(event) => setAssignmentTitle(event.target.value)}
              className="min-w-0 rounded-md border border-stone-300 px-3 py-2 outline-none focus:border-emerald-600"
              placeholder={language === "ko" ? "제목" : "Title"}
              autoFocus
            />
          </div>
          {assignmentKind === "goal" && (
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,120px)_minmax(0,160px)]">
              <input
                type="number"
                value={assignmentTarget}
                onChange={(event) => setAssignmentTarget(event.target.value)}
                className="min-w-0 rounded-md border border-stone-300 px-3 py-2 outline-none focus:border-emerald-600"
                aria-label={text.target}
              />
              <input
                value={assignmentUnit}
                onChange={(event) => setAssignmentUnit(event.target.value)}
                className="min-w-0 rounded-md border border-stone-300 px-3 py-2 outline-none focus:border-emerald-600"
                aria-label={text.unit}
              />
              <input
                type="date"
                value={assignmentDeadline}
                onChange={(event) => setAssignmentDeadline(event.target.value)}
                className="min-w-0 rounded-md border border-stone-300 px-3 py-2 outline-none focus:border-emerald-600"
                aria-label={text.deadline}
              />
            </div>
          )}
          {assignmentKind === "routine" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="date"
                value={assignmentStartDate}
                onChange={(event) => setAssignmentStartDate(event.target.value)}
                className="min-w-0 rounded-md border border-stone-300 px-3 py-2 outline-none focus:border-emerald-600"
                aria-label={text.start}
              />
              <input
                type="date"
                value={assignmentEndDate}
                onChange={(event) => setAssignmentEndDate(event.target.value)}
                className="min-w-0 rounded-md border border-stone-300 px-3 py-2 outline-none focus:border-emerald-600"
                aria-label={language === "ko" ? "종료일" : "End date"}
              />
            </div>
          )}
          {assignmentKind === "todo" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="date"
                value={assignmentTargetDate}
                onChange={(event) => setAssignmentTargetDate(event.target.value)}
                className="min-w-0 rounded-md border border-stone-300 px-3 py-2 outline-none focus:border-emerald-600"
                aria-label={text.targetDate}
              />
              <input
                value={assignmentCategory}
                onChange={(event) => setAssignmentCategory(event.target.value)}
                className="min-w-0 rounded-md border border-stone-300 px-3 py-2 outline-none focus:border-emerald-600"
                placeholder={text.category}
              />
            </div>
          )}
          <textarea
            value={assignmentMemo}
            onChange={(event) => setAssignmentMemo(event.target.value)}
            className="min-h-20 resize-y rounded-md border border-stone-300 px-3 py-2 outline-none focus:border-emerald-600"
            placeholder={text.memo}
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setIsAssignmentModalOpen(false)}
              disabled={isSaving}
              className="rounded-md border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
            >
              {text.close}
            </button>
            <button
              type="button"
              onClick={submitAssignment}
              disabled={isSaving || !assignmentAssigneeId || !assignmentTitle.trim()}
              className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
            >
              {language === "ko" ? "부여하기" : "Assign"}
            </button>
          </div>
        </div>
      </section>
    </div>
  ) : null;

  return (
    <main
      onPointerDown={startScreenSwipe}
      onPointerMove={moveScreenSwipe}
      onPointerUp={endScreenSwipe}
      onPointerCancel={cancelScreenSwipe}
      onClickCapture={(event) => {
        if (!suppressNextScreenClick.current) return;
        event.preventDefault();
        event.stopPropagation();
        suppressNextScreenClick.current = false;
      }}
      className={`md-app-shell relative min-h-screen overflow-x-hidden touch-pan-y bg-[#f6f7f4] pb-[calc(5.75rem+env(safe-area-inset-bottom))] text-stone-950 sm:pb-20 ${
        isDarkMode ? "app-dark" : ""
      }`}
    >
      {confettiParticles.length > 0 && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[70] overflow-hidden">
          <div className="routine-clap-burst">
            <span className="routine-celebration-icon routine-celebration-icon-you">
              <Image
                src={youIcon}
                alt=""
                width={260}
                height={260}
                className="routine-celebration-image h-full w-full object-contain"
              />
            </span>
            <span className="routine-celebration-icon routine-celebration-icon-best">
              <Image
                src={bestIcon}
                alt=""
                width={260}
                height={260}
                className="routine-celebration-image h-full w-full object-contain"
              />
            </span>
          </div>
          {confettiParticles.map((particle) => (
            <span
              key={particle.id}
              className="routine-confetti-particle"
              style={
                {
                  left: `${particle.left}%`,
                  width: `${particle.size}px`,
                  height: `${particle.size * 1.55}px`,
                  backgroundColor: particle.color,
                  animationDelay: `${particle.delay}s`,
                  animationDuration: `${particle.duration}s`,
                  "--confetti-x": `${particle.x}px`,
                  "--confetti-rotate": `${particle.rotate}deg`,
                } as CSSProperties
              }
            />
          ))}
        </div>
      )}

      {isBestDayMessageVisible && (
        <div aria-live="polite" className="pointer-events-none fixed inset-0 z-[75] overflow-hidden">
          <div className="routine-best-day-message">
            최고의 날입니다!
          </div>
        </div>
      )}

      <div data-archive-view={currentView === "archive" ? "true" : undefined} className={`mx-auto flex w-full flex-col gap-5 px-2.5 py-5 sm:gap-6 sm:px-4 sm:py-6 lg:px-5 ${currentView === "archive" ? "" : "max-w-7xl"}`}>
        <Head
          language={language}
          text={text}
          isDarkMode={isDarkMode}
          isUserView={currentView === "user"}
          pendingAssignmentCount={receivedAssignments.length}
          onLanguageChange={setLanguage}
          onHomeOpen={() => {
            setCurrentView("list");
            setIsEditingGoal(false);
            setIsGoalModalOpen(false);
            setIsTodoModalOpen(false);
            setIsEntryModalOpen(false);
            setTodoToDelete(null);
            setEditingTodoId(null);
            setEditingTodoTitle("");
          }}
          onThemeToggle={() => setIsDarkMode((current) => !current)}
          onUserOpen={() => {
            setCurrentView("user");
            setIsEditingGoal(false);
            setIsGoalModalOpen(false);
            setIsTodoModalOpen(false);
            setIsEntryModalOpen(false);
            setTodoToDelete(null);
            setEditingTodoId(null);
            setEditingTodoTitle("");
          }}
        />

        {(error || isSaving || isLoading) && (
          <div className="pointer-events-none fixed inset-x-0 top-6 z-50 flex justify-center px-4">
            <div
              role={error ? "alert" : "status"}
              aria-live="polite"
              className={`max-w-[calc(100vw-2rem)] rounded-full border px-4 py-2 text-sm shadow-lg backdrop-blur-md ${
                error
                  ? "border-red-200 bg-red-50/85 text-red-800"
                  : "border-stone-300 bg-white/70 text-stone-700"
              }`}
            >
              {isLoading ? "Loading local DB..." : isSaving ? "Saving to DB..." : error}
            </div>
          </div>
        )}

        <nav
          ref={navRef}
          data-swipe-ignore
          onPointerDown={startNavDrag}
          onPointerMove={moveNavDrag}
          onPointerUp={endNavDrag}
          onPointerCancel={endNavDrag}
          className="md-desktop-nav sticky top-0 z-40 hidden cursor-grab gap-1 overflow-x-auto rounded-lg border border-stone-300 bg-white/95 p-1 shadow-sm backdrop-blur active:cursor-grabbing sm:flex sm:[scrollbar-width:none] sm:[&::-webkit-scrollbar]:hidden"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              data-nav-item-id={item.id}
              aria-current={currentView === item.id ? "page" : undefined}
              type="button"
              onPointerDown={(event) => startNavItemDrag(event, item.id)}
              onPointerMove={moveNavItemDrag}
              onPointerUp={endNavItemDrag}
              onPointerCancel={endNavItemDrag}
              onClick={(event) => {
                if (suppressNextNavClick.current) {
                  event.preventDefault();
                  return;
                }
                navigateToView(item.id as TrackerView);
              }}
              className={`flex h-10 min-w-0 flex-1 touch-none items-center justify-center gap-1.5 rounded-md border px-2 text-xs font-semibold leading-none transition ${
                draggingNavItemId === item.id
                  ? "scale-95 border-emerald-500 bg-emerald-100 text-emerald-900 opacity-70"
                  : navItemDropTargetId === item.id
                    ? "border-emerald-500 bg-white text-emerald-800 shadow-sm"
                    : currentView === item.id
                      ? "soft-selected-control"
                      : "border-transparent text-stone-700 hover:bg-stone-100"
              }`}
            >
              <span className="md-nav-icon" aria-hidden="true">
              {item.id === "list" && <ListIcon />}
              {item.id === "todo" && <TodoIcon />}
              {item.id === "routine" && <RoutineIcon />}
              {item.id === "archive" && <ArchiveIcon />}
              {item.id === "bin" && <BinIcon />}
              </span>
              <span className="max-w-full truncate whitespace-nowrap">{item.label}</span>
              {item.count !== null && (
                <span
                  className={`hidden h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] sm:inline-flex ${
                    currentView === item.id ? "soft-selected-count" : "bg-stone-100 text-stone-600"
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          ))}
        </nav>

        {isAgentEnabled && hasAiAccess && currentView !== "user" && currentView !== "detail" && !isAgentPanelExpanded && (
          <button
            type="button"
            data-swipe-ignore
            onClick={() => setIsAgentPanelExpanded(true)}
            aria-label={language === "ko" ? "AI 에이전트 열기" : "Open AI Agent"}
            title={language === "ko" ? "AI 에이전트 열기" : "Open AI Agent"}
            className="soft-agent-button floating-list-button floating-list-button-left"
          >
            <span className={`flex items-center justify-center ${isAgentRunning ? "animate-pulse" : ""}`}>
              <AgentPersonaAvatar persona={agentPersona} usePhoto={agentPersonaPhoto} fallback={<RobotIcon />} size={56} />
            </span>
            {(isAgentRunning || pendingAgentClarification) && (
              <span className="absolute -right-0.5 -top-0.5 h-3.5 w-3.5 rounded-full bg-amber-400 ring-2 ring-white" />
            )}
          </button>
        )}

        {isAgentEnabled && hasAiAccess && currentView !== "user" && currentView !== "detail" && isAgentPanelExpanded && (
          <>
            <button
              type="button"
              className="fixed inset-0 z-[105] cursor-default bg-stone-950/35 backdrop-blur-sm"
              aria-label={language === "ko" ? "AI 에이전트 닫기" : "Close AI Agent"}
              onClick={() => setIsAgentPanelExpanded(false)}
            />
            <section
              data-swipe-ignore
              className="md-agent-panel fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-3 right-3 z-[110] flex h-[min(78dvh,48rem)] max-h-[calc(100dvh-7rem)] min-w-0 max-w-none flex-col gap-3 overflow-hidden rounded-lg border border-stone-200 bg-white p-3 shadow-2xl shadow-stone-950/25 sm:bottom-5 sm:left-auto sm:right-5 sm:w-[calc(100vw-2.5rem)] sm:max-w-xl sm:p-4"
            >
            <div className="grid shrink-0 gap-2">
              <div className="agent-panel-heading flex min-w-0 flex-wrap items-center gap-2">
                <h2
                  aria-live="polite"
                  className={`flex shrink-0 items-center gap-1.5 text-base font-semibold ${
                    isAgentRunning ? "text-emerald-700" : ""
                  }`}
                >
                  <span className="relative grid h-8 w-8 shrink-0 place-items-center">
                    <span className={isAgentRunning ? "animate-pulse" : ""}>
                      <AgentPersonaAvatar persona={agentPersona} usePhoto={agentPersonaPhoto} fallback={<RobotIcon />} />
                    </span>
                    {isAgentRunning && (
                      <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white" />
                    )}
                  </span>
                  <span className="whitespace-nowrap">
                    {isAgentRunning
                      ? language === "ko"
                        ? "AI 에이전트 실행 중..."
                        : "AI Agent running..."
                      : language === "ko"
                        ? "AI 에이전트"
                        : "AI Agent"}
                  </span>
                </h2>
                <AgentPersonaMenu persona={agentPersona} usePhoto={agentPersonaPhoto} onPhotoChange={setAgentPersonaPhoto} disabled={isAgentRunning || isSaving} language={language} robot={<RobotIcon />} onChange={(persona) => {
                  if (persona === agentPersona) return;
                  setAgentPersona(persona);
                  setAgentChatMessages([]);
                  setPendingAgentClarification(null);
                  setAgentPrompt("");
                }} />
                {!isAgentPanelExpanded && (
                  <div className="flex min-w-0 flex-none items-center gap-1">
                    <input
                      type="text"
                      value={agentPrompt}
                      onChange={(event) => updateAgentPromptInput(event.target.value)}
                      onKeyDown={handleAgentPromptKeyDown}
                      disabled={isSaving}
                      aria-label={language === "ko" ? "AI Agent 명령 입력" : "AI Agent command"}
                      placeholder={language === "ko" ? "명령" : "Command"}
                      className="h-8 w-20 min-w-0 truncate rounded-md border border-stone-300 px-2 text-sm outline-none focus:border-emerald-600 disabled:cursor-wait disabled:opacity-60 sm:w-40"
                    />
                    <button
                      type="button"
                      onClick={submitAgentRequest}
                      disabled={isSaving || !agentPrompt.trim() || !canRunAgentRequest}
                      aria-label={language === "ko" ? "AI Agent 명령 실행" : "Run AI Agent command"}
                      title={language === "ko" ? "실행" : "Run"}
                      className="agent-run-button flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-emerald-700 text-white hover:bg-emerald-800 disabled:cursor-wait disabled:bg-stone-300 disabled:text-white/80"
                    >
                      <CheckIcon />
                    </button>
                  </div>
                )}
                <div className="ml-auto flex min-w-0 items-center gap-2">
                  {agentSettings.keys.length > 0 && canManageAgentSettings ? (
                    <select
                      value={agentSettings.keys.find((key) => key.isActive)?.id ?? ""}
                      onChange={(event) => {
                        if (event.target.value === "__agent_settings__") {
                          setIsAgentPanelExpanded(false);
                          navigateToView("user");
                          return;
                        }
                        const selectedKey = agentSettings.keys.find((key) => key.id === event.target.value);
                        if (!selectedKey) return;
                        void selectAgentApiKey(selectedKey.id, selectedKey.llmModel);
                      }}
                      disabled={isSaving}
                      aria-label={language === "ko" ? "AI Agent LLM 모델 선택" : "Select AI Agent LLM model"}
                      className={`w-fit truncate rounded-full border-0 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 outline-none focus:ring-2 focus:ring-emerald-600 disabled:cursor-wait disabled:opacity-60 ${
                        isAgentPanelExpanded ? "max-w-[42vw] sm:max-w-none" : "max-w-20 sm:max-w-32 md:max-w-none"
                      }`}
                    >
                      {agentSettings.keys.map((key) => (
                        <option key={key.id} value={key.id}>
                          {key.llmModel}
                        </option>
                      ))}
                      <option value="__agent_settings__">
                        {language === "ko" ? "추가설정.." : "More settings..."}
                      </option>
                    </select>
                  ) : agentSettings.keys.length > 0 ? (
                    <span
                      className={`w-fit truncate whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ${
                        isAgentPanelExpanded ? "max-w-[42vw] sm:max-w-none" : "max-w-20 sm:max-w-32 md:max-w-none"
                      }`}
                    >
                      {agentSettings.llmModel}
                    </span>
                  ) : (
                    <span
                      className={`w-fit truncate whitespace-nowrap rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 ${
                        isAgentPanelExpanded ? "max-w-[42vw] sm:max-w-none" : "max-w-20 sm:max-w-32 md:max-w-none"
                      }`}
                    >
                      {agentSettings.schemaMissing
                        ? language === "ko"
                          ? "Supabase migration 필요"
                          : "Supabase migration needed"
                        : language === "ko"
                          ? "Settings에서 API key 필요"
                          : "API key needed in Settings"}
                    </span>
                  )}
                <button
                  type="button"
                  onClick={() => setIsAgentPanelExpanded((expanded) => !expanded)}
                  aria-expanded={isAgentPanelExpanded}
                  className="grid h-8 w-8 place-items-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100"
                  title={language === "ko" ? "AI Agent 닫기" : "Close AI Agent"}
                >
                  <CloseIcon />
                </button>
                </div>
              </div>
            </div>
            {isAgentPanelExpanded && (
              <>
                  <div
                    ref={agentChatScrollRef}
                    className="grid auto-rows-max content-start min-h-0 min-w-0 w-full max-w-full flex-1 gap-3 overflow-x-hidden overflow-y-auto rounded-md border border-stone-200 bg-stone-50 p-3 text-sm [overflow-wrap:anywhere]"
                  >
                    {agentChatMessages.map((message) =>
                      message.role === "user" ? (
                        <div key={message.id} className="flex min-w-0 justify-end">
                          <div className="min-w-0 max-w-[86%] whitespace-pre-wrap break-words rounded-md bg-emerald-700 px-3 py-2 text-white">
                            <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
                              <UserIcon />
                              {language === "ko" ? "나" : "You"}
                            </span>
                            {message.content}
                          </div>
                        </div>
                      ) : (
                        <div key={message.id} className="flex min-w-0 w-full max-w-full justify-start">
                          <div className="grid min-w-0 w-full max-w-full overflow-hidden gap-3 rounded-md border border-stone-200 bg-white px-3 py-2 text-stone-800">
                            <div className="flex items-center gap-1.5 text-xs font-semibold">
                              <AgentPersonaAvatar persona={agentPersona} usePhoto={agentPersonaPhoto} fallback={<RobotIcon />} size={24} />
                              Agent
                            </div>
                            <p className="min-w-0 max-w-full whitespace-pre-wrap break-all [overflow-wrap:anywhere]">
                              {message.response.message}
                            </p>
                            {message.response.actions.length > 0 && (
                              <div className="grid min-w-0 gap-2">
                                <div className="text-xs font-semibold uppercase text-stone-500">
                                  {message.response.applied
                                    ? language === "ko"
                                      ? "적용된 작업"
                                      : "Applied actions"
                                    : language === "ko"
                                      ? "제안된 작업"
                                      : "Proposed actions"}
                                </div>
                                <ul className="grid min-w-0 max-w-full gap-1 overflow-hidden">
                                  {message.response.actions.map((action, index) => (
                                    <li
                                      key={`${message.id}-${action.type}-${index}`}
                                      className="min-w-0 max-w-full whitespace-normal break-all rounded border border-stone-200 bg-stone-50 px-2 py-1 [overflow-wrap:anywhere]"
                                    >
                                      {formatAgentAction(action, message.response)}
                                    </li>
                                  ))}
                                </ul>
                                {!message.response.applied && message.status !== "cancelled" && (
                                  <div className="flex flex-col gap-2 rounded-md border border-emerald-200 bg-white p-2 sm:flex-row sm:items-center sm:justify-between">
                                    <span className="text-sm font-medium text-stone-700">
                                      {language === "ko" ? "이 작업들을 실행할까요?" : "Apply these proposed actions?"}
                                    </span>
                                    <div className="flex flex-wrap gap-2">
                                      <button
                                        type="button"
                                        onClick={() => cancelProposedAgentActions(message.id)}
                                        disabled={isSaving}
                                        className="rounded-md border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                                      >
                                        {language === "ko" ? "취소" : "Cancel"}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => applyProposedAgentActions(message.id, message.response)}
                                        disabled={isSaving}
                                        className="rounded-md bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
                                      >
                                        {language === "ko" ? "제안 실행" : "Apply actions"}
                                      </button>
                                    </div>
                                  </div>
                                )}
                                {message.status === "cancelled" && (
                                  <div className="rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-sm font-medium text-stone-500">
                                    {language === "ko" ? "취소됨" : "Cancelled"}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      ),
                    )}
                  </div>
                <div className="grid shrink-0 min-w-0 gap-2">
                  {pendingAgentClarification && (
                    <div className="grid min-w-0 max-h-28 gap-1 overflow-x-hidden overflow-y-auto rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 [overflow-wrap:anywhere]">
                      <div className="font-semibold">{language === "ko" ? "Agent 확인 질문" : "Agent clarification"}</div>
                      <p className="whitespace-pre-wrap break-words">{pendingAgentClarification.question}</p>
                    </div>
                  )}
                  <textarea
                    value={agentPrompt}
                    onChange={(event) => updateAgentPromptInput(event.target.value)}
                    onKeyDown={handleAgentPromptKeyDown}
                    rows={3}
                    placeholder={
                      pendingAgentClarification
                        ? language === "ko"
                          ? "Agent 질문에 대한 답변을 입력하세요. 취소하려면 '취소'라고 입력하세요."
                          : "Answer the agent's question. Type 'cancel' to clear it."
                        : language === "ko"
                          ? "메시지를 입력하세요."
                          : "Type a message."
                    }
                    className="min-h-24 max-h-32 w-full min-w-0 resize-none rounded-md border border-stone-300 px-3 py-2 text-sm outline-none focus:border-emerald-600"
                  />
                </div>
                <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <label className="flex items-center gap-2 text-sm font-medium text-stone-700">
                    <input
                      type="checkbox"
                      checked={agentPersona === "general" && agentApplyChanges}
                      disabled={agentPersona !== "general"}
                      onChange={(event) => setAgentApplyChanges(event.target.checked)}
                      className="h-4 w-4 accent-emerald-700"
                    />
                    {language === "ko" ? "Agent가 제안한 변경을 바로 적용" : "Apply returned changes immediately"}
                  </label>
                  <div className="flex shrink-0 items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={submitAgentRequest}
                      disabled={isSaving || !agentPrompt.trim() || !canRunAgentRequest}
                      className="agent-run-button h-9 rounded-md bg-emerald-700 px-3.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
                    >
                      {isSaving
                        ? language === "ko"
                          ? "실행 중..."
                          : "Running..."
                        : pendingAgentClarification
                          ? language === "ko"
                            ? "답변 보내기"
                            : "Send answer"
                        : agentApplyChanges
                          ? language === "ko"
                            ? "Agent 실행"
                            : "Run Agent"
                          : language === "ko"
                          ? "계획 받기"
                          : "Plan"}
                    </button>
                    <button
                      type="button"
                      onClick={toggleAgentVoiceInput}
                      disabled={!isSpeechRecognitionAvailable}
                      aria-pressed={isAgentListening}
                      aria-label={language === "ko" ? "음성으로 Agent 명령 입력" : "Dictate agent command"}
                      title={agentVoiceButtonTitle}
                      className={agentVoiceButtonClassName}
                    >
                      <MicIcon />
                    </button>
                  </div>
                </div>
              </>
            )}
            </section>
          </>
        )}

        <div className="relative min-w-0 overflow-hidden">
          <div
            className={`min-w-0 transform-gpu ${
              isScreenSwipeAnimating ? "transition-transform duration-[220ms] ease-out" : ""
            }`}
            style={{
              transform: `translateX(${screenSwipeOffset}px)`,
            }}
          >
        <section className={`min-w-0 ${currentView === "user" ? "grid gap-0" : "hidden"}`}>
          <div className="grid gap-3 p-0">
            <div className="flex items-center gap-2 px-1 pb-2">
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <UserIcon />
                {text.user}
              </h2>
              <div className="ml-auto flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={submitLogout}
                  disabled={isSaving}
                  className="flex h-8 shrink-0 items-center justify-center rounded-md border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                >
                  Logout
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => navigateToView("archive")}
              className="flex w-full items-center gap-3 rounded-md border border-stone-200 bg-white px-3 py-3 text-left text-sm font-semibold text-stone-900 transition hover:border-emerald-300 hover:bg-emerald-50/40"
            >
              <ArchiveIcon />
              <span>{text.archive}</span>
              <span className="ml-auto text-stone-400"><ChevronRightIcon /></span>
            </button>
            <button
              type="button"
              onClick={() => navigateToView("bin")}
              className="flex w-full items-center gap-3 rounded-md border border-stone-200 bg-white px-3 py-3 text-left text-sm font-semibold text-stone-900 transition hover:border-emerald-300 hover:bg-emerald-50/40"
            >
              <BinIcon />
              <span>{text.bin}</span>
              <span className="ml-auto text-stone-400"><ChevronRightIcon /></span>
            </button>

            <section className="grid gap-2">
              <div className="grid min-w-0 gap-1 rounded-md border border-stone-200 bg-white px-3 py-2 text-sm">
                <span className="text-xs font-medium leading-none text-stone-500">Login ID</span>
                <span className="min-w-0 overflow-x-auto whitespace-nowrap font-mono text-sm font-semibold text-stone-900 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {displayLoginId || loginId}
                </span>
              </div>
              <div className="grid gap-2 rounded-md border border-stone-200 bg-white px-3 py-3 text-sm">
                <span className="text-xs font-medium text-stone-500">{language === "ko" ? "닉네임" : "Nickname"}</span>
                {isEditingDisplayName ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={displayNameDraft}
                      onChange={(event) => setDisplayNameDraft(event.target.value)}
                      onKeyDown={(event) => handleInputSaveKeyDown(event, submitDisplayName, isSaving)}
                      className="h-9 w-full max-w-56 rounded-md border border-stone-300 px-3 font-normal outline-none focus:border-emerald-600"
                      placeholder={language === "ko" ? "표시할 이름" : "Display name"}
                      maxLength={30}
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={submitDisplayName}
                      disabled={isSaving || displayNameDraft.trim() === displayName}
                      className="h-9 rounded-md bg-emerald-700 px-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
                    >
                      {text.save}
                    </button>
                    <button
                      type="button"
                      onClick={cancelDisplayNameEdit}
                      disabled={isSaving}
                      className="h-9 rounded-md border border-stone-300 px-3 text-sm font-semibold text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                    >
                      {text.cancel}
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                    <span className="min-w-0 truncate font-semibold text-stone-900">
                      {displayName || (language === "ko" ? "닉네임 없음" : "No nickname")}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDisplayNameDraft(displayName);
                        setIsEditingDisplayName(true);
                      }}
                      disabled={isSaving}
                      className="h-8 rounded-md border border-stone-300 px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                    >
                      {text.edit}
                    </button>
                  </div>
                )}
              </div>
              <label className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-stone-200 bg-white px-3 py-3 text-sm">
                <span className="min-w-0">
                  <span className="flex items-center gap-2 font-semibold text-stone-900">
                    <RobotIcon />
                    {language === "ko" ? "AI Agent 활성화" : "Enable AI Agent"}
                  </span>
                  <span className="mt-1 block text-xs text-stone-500">
                    {!hasAiAccess
                      ? !agentSettings.hasApiKey
                        ? language === "ko"
                          ? "관리자가 AI Agent key를 설정해야 사용할 수 있습니다."
                          : "An admin must configure the AI Agent key before you can use this."
                        : language === "ko"
                          ? "관리자가 이 계정의 AI 사용을 허용해야 사용할 수 있습니다."
                          : "An admin must enable AI access for this account."
                      : language === "ko"
                        ? "켜면 목록 화면에 AI Agent 입력 항목이 표시됩니다."
                        : "Show the AI Agent input on list pages when enabled."}
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={isAgentEnabled && hasAiAccess}
                  onChange={(event) => toggleAgentEnabled(event.target.checked)}
                  disabled={!hasAiAccess}
                  className="h-5 w-5 accent-emerald-700"
                />
              </label>
            </section>

            {isAdmin && (
              <section className="grid gap-2">
                <div className="flex items-center gap-2 px-1 pb-1 pt-1">
                  <h2 className="flex items-center gap-2 text-base font-semibold">
                    <ShieldIcon />
                    {language === "ko" ? "관리자" : "Admin"}
                  </h2>
                  <button
                    type="button"
                    onClick={reloadAdminUsers}
                    disabled={isSaving}
                    className="ml-auto h-8 rounded-md border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                  >
                    {language === "ko" ? "새로고침" : "Refresh"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAnnouncementModalOpen(true)}
                    disabled={isSaving || announcementsSchemaMissing}
                    className="h-8 rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {language === "ko" ? "공지 작성" : "Notice"}
                  </button>
                </div>
                <div className="grid gap-3 rounded-md border border-stone-200 bg-white px-3 py-3 text-sm">
                  <div className="grid grid-cols-3 gap-2">
                    <AdminStat
                      label={language === "ko" ? "회원" : "Users"}
                      value={String(adminUsers.length)}
                    />
                    <AdminStat
                      label={language === "ko" ? "AI 허용" : "AI enabled"}
                      value={String(adminUsers.filter((user) => user.aiEnabled).length)}
                    />
                    <AdminStat
                      label={language === "ko" ? "전역 모델" : "Global model"}
                      value={agentSettings.llmModel}
                    />
                  </div>
                  {aiAccessSchemaMissing && (
                    <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
                      {language === "ko"
                        ? "AI 권한 DB migration을 적용해야 권한 변경을 저장할 수 있습니다."
                        : "Apply the AI access DB migration before saving permission changes."}
                    </div>
                  )}
                  {announcementsSchemaMissing && (
                    <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
                      {language === "ko"
                        ? "공지사항 DB migration을 적용해야 팝업 공지를 보낼 수 있습니다."
                        : "Apply the announcements DB migration before sending popup notices."}
                    </div>
                  )}
                  <div className="grid gap-2">
                    <button
                      type="button"
                      aria-expanded={isAdminUserListExpanded}
                      onClick={() => setIsAdminUserListExpanded((expanded) => !expanded)}
                      className="flex w-full items-center justify-between gap-2 rounded-md bg-stone-100 px-3 py-2.5 text-left text-sm font-semibold text-stone-900 transition-colors hover:bg-stone-200/70"
                    >
                      <span>
                        {language === "ko" ? "회원 목록" : "User list"} ({adminUsers.length})
                      </span>
                      <DisclosureChevronIcon isExpanded={isAdminUserListExpanded} />
                    </button>
                    {isAdminUserListExpanded && (
                      <div className="ml-2 grid gap-1.5 border-l-2 border-stone-200 py-1 pl-2 sm:ml-3 sm:pl-3">
                        {adminUsers.length === 0 ? (
                          <div className="rounded-md border border-dashed border-stone-300 px-3 py-3 text-stone-600">
                            {language === "ko" ? "회원 목록이 없습니다." : "No users found."}
                          </div>
                        ) : (
                          adminUsers.map((user) => (
                        <div
                          key={user.loginId}
                          className="grid gap-2 rounded-md border border-stone-200 px-2 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                        >
                          <div className="min-w-0">
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                              <span className="truncate font-semibold text-stone-900">
                                {user.displayName || (language === "ko" ? "닉네임 없음" : "No nickname")}
                              </span>
                              {user.isAdmin && (
                                <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-bold text-emerald-700">
                                  ADMIN
                                </span>
                              )}
                            </div>
                            <div className="mt-1 grid gap-0.5 text-xs">
                              <AdminUserField
                                label={language === "ko" ? "닉네임" : "Nickname"}
                                value={user.displayName || (language === "ko" ? "없음" : "None")}
                              />
                              <AdminUserField label="ID" value={user.loginId} mono />
                              <AdminUserField
                                label="EMAIL"
                                value={user.googleEmail || (language === "ko" ? "연결 없음" : "Not connected")}
                              />
                            </div>
                            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-stone-600">
                              <span>
                                {language === "ko" ? "최근 로그인" : "Last login"}: {formatSavedAt(user.lastLoginAt, language)}
                              </span>
                              <span>
                                {language === "ko" ? "가입" : "Joined"}: {formatSavedAt(user.createdAt, language)}
                              </span>
                              <span>
                                {language === "ko" ? "AI 키" : "AI keys"}: {user.hasApiKey ? user.apiKeyCount || 1 : 0}
                              </span>
                              {user.activeModel && <span>{user.activeModel}</span>}
                            </div>
                          </div>
                          <label className="flex items-center justify-between gap-3 rounded-md border border-stone-200 px-2 py-2 sm:min-w-36">
                            <span className="text-xs font-semibold text-stone-700">
                              {language === "ko" ? "AI 사용" : "AI access"}
                            </span>
                            <input
                              type="checkbox"
                              checked={user.aiEnabled}
                              disabled={isSaving || user.isAdmin || aiAccessSchemaMissing}
                              onChange={(event) => updateAdminUserAiAccess(user.loginId, event.target.checked)}
                              className="h-5 w-5 accent-emerald-700 disabled:cursor-not-allowed"
                            />
                          </label>
                        </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                  <div className="grid gap-2">
                    <button
                      type="button"
                      aria-expanded={isAdminAgentSettingsExpanded}
                      onClick={() => setIsAdminAgentSettingsExpanded((expanded) => !expanded)}
                      className="flex w-full items-center justify-between gap-2 rounded-md bg-stone-100 px-3 py-2.5 text-left text-sm font-semibold text-stone-900 transition-colors hover:bg-stone-200/70"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <RobotIcon />
                        <span className="truncate">{language === "ko" ? "AI Agent Settings" : "AI Agent Settings"}</span>
                      </span>
                      <DisclosureChevronIcon isExpanded={isAdminAgentSettingsExpanded} />
                    </button>
                    {isAdminAgentSettingsExpanded && (
                      <div className="ml-2 grid gap-3 border-l-2 border-stone-200 py-1 pl-2 sm:ml-3 sm:pl-3">
                        <div className="grid gap-2 text-sm">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-stone-900">
                                {canManageAgentSettings
                                  ? language === "ko"
                                    ? "저장된 LLM keys"
                                    : "Saved LLM keys"
                                  : language === "ko"
                                    ? "AI Agent 모델"
                                    : "AI Agent model"}
                              </div>
                              <div className="truncate text-xs font-medium text-stone-500">
                                {language === "ko" ? "현재 사용" : "Active"}: {agentSettings.llmModel}
                              </div>
                            </div>
                            {canManageAgentSettings && (
                              <button
                                type="button"
                                onClick={openAgentSettingsModal}
                                disabled={isSaving}
                                className="flex h-8 shrink-0 items-center justify-center rounded-md border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                              >
                                {text.add}
                              </button>
                            )}
                          </div>
                          {agentSettings.keys.length === 0 ? (
                            <div className="rounded-md border border-dashed border-stone-300 bg-white px-3 py-3 text-sm text-stone-600">
                              {canManageAgentSettings
                                ? language === "ko"
                                  ? "저장된 API key가 없습니다."
                                  : "No API key is saved."
                                : language === "ko"
                                  ? "관리자가 아직 AI Agent key를 설정하지 않았습니다."
                                  : "An admin has not configured the AI Agent key yet."}
                            </div>
                          ) : (
                            <div className="grid gap-1.5">
                              {agentSettings.keys.map((key) => (
                                <div
                                  key={key.id}
                                  className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border bg-white px-2 py-2 ${
                                    key.isActive ? "border-emerald-300" : "border-stone-200"
                                  }`}
                                >
                                  <label className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2 text-sm">
                                    <input
                                      type="checkbox"
                                      checked={key.isActive}
                                      onChange={() => selectAgentApiKey(key.id, key.llmModel)}
                                      disabled={isSaving || key.isActive || !canManageAgentSettings}
                                      className="h-4 w-4 shrink-0 accent-emerald-700"
                                    />
                                    <span className="grid min-w-0 gap-0.5">
                                      <span className="truncate font-semibold text-stone-900">{key.llmModel}</span>
                                      <span className="truncate font-mono text-[11px] text-stone-600">{key.apiKeyPreview}</span>
                                      <span className="truncate text-[11px] text-stone-500">
                                        {formatSavedAt(key.updatedAt, language)}
                                      </span>
                                    </span>
                                  </label>
                                  {canManageAgentSettings && (
                                    <div className="flex shrink-0 items-center justify-end gap-1">
                                      <button
                                        type="button"
                                        onClick={() => openAgentKeyEditModal(key)}
                                        disabled={isSaving}
                                        aria-label={`Edit ${key.llmModel}`}
                                        title={text.edit}
                                        className="flex h-7 w-7 items-center justify-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                                      >
                                        <EditIcon />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setAgentKeyToDelete(key)}
                                        disabled={isSaving}
                                        aria-label={`Delete ${key.llmModel}`}
                                        title={text.delete}
                                        className="flex h-7 w-7 items-center justify-center rounded-md border border-red-200 text-red-700 hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
                                      >
                                        <BinIcon />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <span className="text-sm text-stone-600">
                            {agentSettings.hasApiKey
                              ? !hasAiAccess
                                ? language === "ko"
                                  ? "AI 사용 권한이 필요합니다."
                                  : "AI access is required."
                                : !canManageAgentSettings
                                ? language === "ko"
                                  ? "관리자가 설정한 key로 AI Agent가 실행됩니다."
                                  : "AI Agent runs with the key configured by an admin."
                                : language === "ko"
                                ? "체크된 key가 AI Agent에서 사용됩니다."
                                : "The checked key is used by AI Agent."
                              : agentSettings.schemaMissing
                                ? language === "ko"
                                  ? "Supabase에 최신 agent_settings migration을 먼저 적용해야 합니다."
                                  : "Apply the latest agent_settings migration in Supabase before saving."
                              : language === "ko"
                                ? "저장된 API key가 없습니다."
                                : "No API key is saved."}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            <section className="grid gap-2">
              <div className="flex items-center gap-2 px-1 pb-1 pt-1">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <UsersIcon />
                  {language === "ko" ? "친구와 부여" : "Friends and Assignments"}
                </h2>
              </div>

              <div className="overflow-hidden rounded-md border border-stone-200 bg-white">
                <button
                  type="button"
                  aria-expanded={isRelationshipDiagramOpen}
                  onClick={() => setIsRelationshipDiagramOpen((open) => !open)}
                  className="flex w-full items-center gap-3 px-3 py-3 text-left text-sm font-semibold text-stone-900 hover:bg-stone-50"
                >
                  <UsersIcon />
                  <span>{language === "ko" ? "친구 관계도" : "Friend diagram"}</span>
                  <span className="ml-auto text-xs font-medium text-stone-500">{relationshipFriends.length}</span>
                  <DisclosureChevronIcon isExpanded={isRelationshipDiagramOpen} />
                </button>
                {isRelationshipDiagramOpen && (
                  <FriendRelationshipDiagram
                    me={displayName || displayLoginId || loginId || ""}
                    friends={relationshipFriends}
                    language={language}
                    onOpenAccepted={(assignmentId) => {
                      const assignment = assignments.find((item) => item.id === assignmentId);
                      if (assignment) void openAssignmentDetail(assignment);
                    }}
                  />
                )}
              </div>

              <div className="grid gap-3 rounded-md border border-stone-200 bg-white px-3 py-3 text-sm">
                <div className="grid grid-cols-[minmax(0,1fr)_4.5rem] gap-2">
                  <input
                    value={friendSearchQuery}
                    onChange={(event) => setFriendSearchQuery(event.target.value)}
                    onKeyDown={(event) => handleInputSaveKeyDown(event, submitFriendSearch, isSaving || friendSearchQuery.trim().length < 2)}
                    className="min-w-0 rounded-md border border-stone-300 px-3 py-2 outline-none focus:border-emerald-600"
                    placeholder={language === "ko" ? "닉네임 또는 ID로 검색" : "Search nickname or ID"}
                  />
                  <button
                    type="button"
                    onClick={submitFriendSearch}
                    disabled={isSaving || friendSearchQuery.trim().length < 2}
                    className="h-9 rounded-md bg-emerald-700 px-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
                  >
                    {language === "ko" ? "검색" : "Search"}
                  </button>
                </div>
                {friendSearchResults.length > 0 && (
                  <div className="grid gap-1.5">
                    {friendSearchResults.map((user) => (
                      <div key={user.loginId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-stone-200 px-2 py-2">
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-stone-900">{user.displayName || user.loginId}</div>
                          <div className="truncate text-xs text-stone-500">{user.loginId}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => sendFriendRequest(user.loginId)}
                          disabled={isSaving}
                          className="h-8 rounded-md border border-emerald-200 px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:cursor-wait disabled:opacity-60"
                        >
                          {language === "ko" ? "친구 요청" : "Add friend"}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {pendingReceivedFriendships.length > 0 && (
                <div className="grid gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-3 text-sm">
                  <div className="font-semibold text-amber-900">{language === "ko" ? "받은 친구 요청" : "Friend requests"}</div>
                  {pendingReceivedFriendships.map((friendship) => (
                    <div key={friendship.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                      <span className="truncate text-stone-800">{friendship.friend.displayName || friendship.friend.loginId}</span>
                      <span className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => respondFriendRequest(friendship.id, "accepted")}
                          disabled={isSaving}
                          className="h-8 rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
                        >
                          {language === "ko" ? "수락" : "Accept"}
                        </button>
                        <button
                          type="button"
                          onClick={() => respondFriendRequest(friendship.id, "declined")}
                          disabled={isSaving}
                          className="h-8 rounded-md border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                        >
                          {language === "ko" ? "거절" : "Decline"}
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid gap-3 rounded-md border border-stone-200 bg-white px-3 py-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold text-stone-900">{language === "ko" ? "친구에게 목표/습관/할일 부여" : "Assign to a friend"}</div>
                  <button
                    type="button"
                    onClick={() => setIsAssignmentModalOpen(true)}
                    disabled={isSaving || acceptedFriends.length === 0}
                    className="h-8 rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {language === "ko" ? "부여하기" : "Assign"}
                  </button>
                </div>
                {acceptedFriends.length === 0 ? (
                  <div className="text-sm text-stone-600">{language === "ko" ? "수락된 친구가 아직 없습니다." : "No accepted friends yet."}</div>
                ) : (
                  <div className="text-sm text-stone-600">
                    {language === "ko" ? "버튼을 눌러 친구에게 새 항목을 부여하세요." : "Open the form to assign a new item to a friend."}
                  </div>
                )}
              </div>

              <div className="grid gap-2 md:grid-cols-2">
                <div className="grid content-start gap-1.5 rounded-md border border-stone-200 bg-white px-3 py-3 text-sm">
                  <div className="font-semibold text-stone-900">{language === "ko" ? "받은 부여 요청" : "Received assignments"}</div>
                  {receivedAssignments.length === 0 ? (
                    <div className="text-stone-600">{language === "ko" ? "대기 중인 요청이 없습니다." : "No pending assignments."}</div>
                  ) : (
                    receivedAssignments.map((assignment) => (
                      <div key={assignment.id} className="grid gap-2 rounded-md border border-stone-200 px-2 py-2">
                        <div className="min-w-0">
                          <div className="truncate font-semibold">{assignment.title}</div>
                          <div className="truncate text-xs text-stone-500">
                            {assignment.assigner?.displayName || assignment.assignerId} · {assignment.kind}
                          </div>
                        </div>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => respondAssignmentRequest(assignment.id, "accepted")}
                            disabled={isSaving}
                            className="h-8 rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
                          >
                            {language === "ko" ? "수락" : "Accept"}
                          </button>
                          <button
                            type="button"
                            onClick={() => respondAssignmentRequest(assignment.id, "declined")}
                            disabled={isSaving}
                            className="h-8 rounded-md border border-stone-300 px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                          >
                            {language === "ko" ? "거절" : "Decline"}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="grid content-start gap-1.5 rounded-md border border-stone-200 bg-white px-3 py-3 text-sm">
                  <button
                    type="button"
                    aria-expanded={isSentAssignmentsExpanded}
                    onClick={() => setIsSentAssignmentsExpanded((expanded) => !expanded)}
                    className="flex w-full items-center justify-between gap-2 text-left font-semibold text-stone-900"
                  >
                    <span>
                      {language === "ko" ? "내가 부여한 항목" : "Assigned by me"} ({sentAssignments.length})
                    </span>
                    <DisclosureChevronIcon isExpanded={isSentAssignmentsExpanded} />
                  </button>
                  {isSentAssignmentsExpanded && (
                    <div className="grid gap-1.5">
                      {sentAssignments.length === 0 ? (
                        <div className="text-stone-600">{language === "ko" ? "아직 부여한 항목이 없습니다." : "No sent assignments."}</div>
                      ) : (
                        sentAssignments.map((assignment) => (
                          <button
                            key={assignment.id}
                            type="button"
                            onClick={() => openAssignmentDetail(assignment)}
                            disabled={isSaving || assignment.status !== "accepted" || !assignment.appliedItemId}
                            className="grid gap-1 rounded-md border border-stone-200 px-2 py-2 text-left transition hover:border-emerald-300 hover:bg-emerald-50/40 disabled:cursor-not-allowed disabled:hover:border-stone-200 disabled:hover:bg-transparent"
                          >
                            <div className="flex min-w-0 items-center justify-between gap-2">
                              <span className="truncate font-semibold">{assignment.title}</span>
                              <span className="shrink-0 rounded border border-stone-200 px-1.5 py-0.5 text-[11px] font-semibold text-stone-600">
                                {assignment.status}
                              </span>
                            </div>
                            <div className="truncate text-xs text-stone-500">
                              {assignment.assignee?.displayName || assignment.assigneeId} · {assignment.kind}
                            </div>
                            {assignment.observed ? (
                              <div className="text-xs text-stone-700">
                                <span className="font-semibold">{assignment.observed.statusText}</span> · {assignment.observed.progressText}
                              </div>
                            ) : (
                              <div className="text-xs text-stone-500">
                                {assignment.status === "pending"
                                  ? language === "ko"
                                    ? "상대가 아직 수락하지 않았습니다."
                                    : "Waiting for acceptance."
                                  : language === "ko"
                                    ? "관찰 가능한 적용 항목이 없습니다."
                                : "No applied item to observe."}
                              </div>
                            )}
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>

          </div>
        </section>

        {currentView === "user" && isAccountDeleteOpen && (
          <section className="border border-transparent bg-transparent p-0">
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,220px)_minmax(0,160px)_auto] md:items-end">
              <div>
                <h2 className="text-base font-semibold text-red-800">Delete account</h2>
                <p className="mt-1 text-sm text-stone-600">
                  This permanently deletes this ID and its goals. Type DELETE to confirm.
                </p>
              </div>
              <label className="grid gap-1 text-sm font-medium">
                Password
                <input
                  type="password"
                  value={accountDeletePassword}
                  onChange={(event) => setAccountDeletePassword(event.target.value)}
                  onKeyDown={(event) => handleInputSaveKeyDown(event, submitAccountDeletion, isSaving || accountDeleteConfirm !== "DELETE")}
                  className="rounded-md border border-stone-300 px-3 py-2 font-normal outline-none focus:border-red-500"
                  placeholder="Required for ID accounts"
                />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Confirm
                <input
                  value={accountDeleteConfirm}
                  onChange={(event) => setAccountDeleteConfirm(event.target.value)}
                  onKeyDown={(event) => handleInputSaveKeyDown(event, submitAccountDeletion, isSaving || accountDeleteConfirm !== "DELETE")}
                  className="rounded-md border border-stone-300 px-3 py-2 font-normal outline-none focus:border-red-500"
                  placeholder="DELETE"
                />
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={submitAccountDeletion}
                  disabled={isSaving || accountDeleteConfirm !== "DELETE"}
                  className="rounded-md bg-red-700 px-3 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-wait disabled:opacity-60"
                >
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsAccountDeleteOpen(false);
                    setAccountDeletePassword("");
                    setAccountDeleteConfirm("");
                  }}
                  disabled={isSaving}
                  className="rounded-md border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                >
                  {text.cancel}
                </button>
              </div>
            </div>
          </section>
        )}

        {currentView === "user" && (
          <section className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-red-200 bg-white px-3 py-3">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-red-800">
                {language === "ko" ? "계정 삭제" : "Delete account"}
              </h2>
              <p className="mt-1 text-xs text-stone-600">
                {language === "ko"
                  ? "이 계정을 삭제하면 아이디와 모든 관련 데이터가 영구적으로 삭제됩니다."
                  : "Deleting this account permanently removes the ID and all related data."}
              </p>
            </div>
            <button
              type="button"
              aria-expanded={isAccountDeleteOpen}
              onClick={() => setIsAccountDeleteOpen((open) => !open)}
              disabled={isSaving}
              className="flex h-8 shrink-0 items-center justify-center rounded-md border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
            >
              Delete
            </button>
          </section>
        )}

        {(draggingNavItemId || draggingGoalId || draggingTodoId) && (
          <div className="fixed left-1/2 top-3 z-[80] -translate-x-1/2 rounded-full border border-emerald-200 bg-white/95 px-3 py-1.5 text-xs font-semibold text-emerald-800 shadow-lg backdrop-blur">
            {draggingNavItemId
              ? language === "ko"
                ? "메뉴 순서 변경 중"
                : "Reordering menu"
              : language === "ko"
                ? "목록 순서 변경 중"
                : "Reordering list"}
          </div>
        )}

        <section className="min-w-0">
          <aside className={`min-w-0 flex-col gap-0 ${currentView === "detail" || currentView === "user" ? "hidden" : "flex"}`}>
            <div className={currentView === "list" ? "" : "hidden"}>
              <div className="md-toolbar flex flex-wrap items-center gap-2 px-1 pb-2">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <ListIcon />
                  {text.goalList}
                </h2>
                <div className="ml-auto flex shrink-0 items-center gap-1">
                  <select
                    value={goalSortKey}
                    onChange={(event) => setGoalSortKey(event.target.value as GoalSortKey)}
                    aria-label={language === "ko" ? "목표 정렬 기준" : "Goal sort"}
                    className="h-8 rounded-md border border-stone-300 bg-white px-2 text-xs font-semibold text-stone-700 outline-none focus:border-emerald-600"
                  >
                    <option value="manual">{language === "ko" ? "커스텀정렬" : "Custom sort"}</option>
                    <option value="startDate">{language === "ko" ? "시작일" : "Start date"}</option>
                    <option value="deadline">{language === "ko" ? "완료일" : "Due date"}</option>
                    <option value="latestRecord">{language === "ko" ? "최신 record 일" : "Latest record"}</option>
                    <option value="progress">{language === "ko" ? "달성도" : "Progress"}</option>
                  </select>
                  <button
                    type="button"
                    aria-label={
                      language === "ko"
                        ? `목표 정렬 방향: ${goalSortDirection === "asc" ? "오름" : "내림"}`
                        : `Goal sort direction: ${goalSortDirection === "asc" ? "Asc" : "Desc"}`
                    }
                    onClick={() => setGoalSortDirection((direction) => (direction === "asc" ? "desc" : "asc"))}
                    disabled={goalSortKey === "manual"}
                    className="flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {goalSortDirection === "asc" ? <ArrowUpIcon /> : <ArrowDownIcon />}
                  </button>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {typeof document !== "undefined" && currentView === "list" && createPortal(
                    <button
                      type="button"
                      aria-expanded={isGoalModalOpen}
                      aria-label={text.addGoal}
                      onClick={() => {
                        setCurrentView("list");
                        setIsGoalModalOpen(true);
                      }}
                      data-swipe-ignore
                      title={text.add}
                      className="soft-agent-button floating-list-button floating-list-button-right text-xs font-semibold"
                    >
                      <AddIcon />
                    </button>,
                    document.body,
                  )}
                </div>
              </div>
              {currentView === "list" && (
                <div className="space-y-2">
                  {goals.length === 0 ? (
                    <p className="rounded-md bg-stone-100 px-3 py-4 text-sm text-stone-600">
                      {text.noGoals}
                    </p>
                  ) : (
                    visibleGoals.map((goal) => {
                      return (
                        <div
                          key={goal.id}
                          data-reorder-card
                          data-reorder-kind="goal"
                          data-reorder-id={goal.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            if (suppressGoalClickAfterDrag.current) return;
                            selectGoal(goal);
                          }}
                          onPointerDown={(event) =>
                            startListReorderLongPress(
                              event,
                              goalReorderLongPressState,
                              goalReorderLongPressTimer,
                              (card, clientX, clientY) => startGoalDrag(card, clientX, clientY, goal.id),
                              isSaving || goalSortKey !== "manual",
                            )
                          }
                          onPointerMove={(event) =>
                            moveListReorderLongPress(event, goalReorderLongPressState, goalReorderLongPressTimer)
                          }
                          onPointerUp={(event) =>
                            endListReorderLongPress(event, goalReorderLongPressState, goalReorderLongPressTimer)
                          }
                          onPointerCancel={(event) =>
                            endListReorderLongPress(event, goalReorderLongPressState, goalReorderLongPressTimer)
                          }
                          onDragStart={(event) => event.preventDefault()}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              selectGoal(goal);
                            }
                          }}
                          className={`relative min-h-20 w-full cursor-pointer overflow-visible rounded-md border py-1.5 pl-2.5 pr-1.5 text-left transition-all duration-500 sm:py-2 sm:pl-3 sm:pr-2 ${
                            highlightedGoalId === goal.id
                              ? "border-emerald-500 bg-emerald-100 shadow-sm"
                              : goalDropTargetId === goal.id && draggingGoalId !== goal.id
                                ? "border-emerald-500 bg-white shadow-sm"
                              : draggingGoalId === goal.id
                                  ? "pointer-events-none border-stone-400 bg-white opacity-0 shadow-sm"
                              : goal.focused
                                ? "border-amber-400 bg-amber-50 shadow-sm hover:border-amber-500"
                                : "border-stone-200 bg-white hover:border-stone-400"
                          } ${draggingGoalId === goal.id ? "pt-9" : ""}`}
                        >
                          {draggingGoalId === goal.id && (
                            <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-full bg-emerald-700 px-2 py-1 text-[11px] font-semibold text-white shadow-sm">
                              {language === "ko" ? "이동 중" : "Moving"}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="min-w-0">
                              <div className="flex min-w-0 items-center justify-between gap-1.5">
                                <span className="min-w-0 break-words font-medium">{goal.title}</span>
                                <button
                                  type="button"
                                  aria-pressed={goal.focused}
                                  aria-label={language === "ko" ? `${goal.title} 집중 표시` : `Focus ${goal.title}`}
                                  title={language === "ko" ? "집중 표시" : "Focus mark"}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    void toggleGoalFocus(goal);
                                  }}
                                  onPointerDown={(event) => event.stopPropagation()}
                                  disabled={isSaving}
                                  className={`absolute -top-2.5 left-3 z-10 grid h-8 w-7 place-items-center transition disabled:cursor-wait disabled:opacity-50 ${
                                    goal.focused
                                      ? "text-amber-500 hover:text-amber-600"
                                      : "text-stone-300 hover:text-amber-500"
                                  }`}
                                >
                                  <FocusRibbonIcon filled={goal.focused} />
                                </button>
                                <MiniGoalProgressChart
                                  goal={goal}
                                  mode={getGoalChartMode(goal.id)}
                                  label={`${goal.title} ${text.progressChart}`}
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            <div
              className={`border border-transparent bg-transparent p-0 ${
                currentView === "todo" ? "" : "hidden"
              }`}
            >
              <div className="md-toolbar flex flex-wrap items-center justify-between gap-2 px-1 pb-2">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <TodoIcon />
                  {text.todoList}
                </h2>
                <div className="flex shrink-0 rounded-md border border-stone-300 bg-white p-0.5">
                  <button
                    type="button"
                    aria-pressed={todoDisplayMode === "list"}
                    aria-label={text.listView}
                    title={text.listView}
                    onClick={() => setTodoDisplayMode("list")}
                    className={`grid h-6 w-7 place-items-center rounded transition [&_svg]:h-3.5 [&_svg]:w-3.5 ${
                      todoDisplayMode === "list" ? "soft-selected-control" : "text-stone-700 hover:bg-stone-100"
                    }`}
                  >
                    <ListIcon />
                  </button>
                  <button
                    type="button"
                    aria-pressed={todoDisplayMode === "calendar"}
                    aria-label={text.calendarView}
                    title={text.calendarView}
                    onClick={() => setTodoDisplayMode("calendar")}
                    className={`grid h-6 w-7 place-items-center rounded transition [&_svg]:h-3.5 [&_svg]:w-3.5 ${
                      todoDisplayMode === "calendar" ? "soft-selected-control" : "text-stone-700 hover:bg-stone-100"
                    }`}
                  >
                    <CalendarIcon />
                  </button>
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-1">
                  <select
                    value={todoSortKey}
                    onChange={(event) => setTodoSortKey(event.target.value as TodoSortKey)}
                    aria-label={language === "ko" ? "할일 정렬 기준" : "Task sort"}
                    className="h-8 rounded-md border border-stone-300 bg-white px-2 text-xs font-semibold text-stone-700 outline-none focus:border-emerald-600"
                  >
                    <option value="manual">{language === "ko" ? "커스텀정렬" : "Custom sort"}</option>
                    <option value="createdAt">{language === "ko" ? "생성일" : "Created date"}</option>
                    <option value="targetDate">{language === "ko" ? "목표일" : "Target date"}</option>
                  </select>
                  <button
                    type="button"
                    aria-label={
                      language === "ko"
                        ? `할일 정렬 방향: ${todoSortDirection === "asc" ? "오름" : "내림"}`
                        : `Task sort direction: ${todoSortDirection === "asc" ? "Asc" : "Desc"}`
                    }
                    onClick={() => setTodoSortDirection((direction) => (direction === "asc" ? "desc" : "asc"))}
                    disabled={todoSortKey === "manual"}
                    className="flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {todoSortDirection === "asc" ? <ArrowUpIcon /> : <ArrowDownIcon />}
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  {typeof document !== "undefined" && currentView === "todo" && createPortal(
                    <button
                      type="button"
                      aria-expanded={isTodoModalOpen}
                      aria-label={text.addTodo}
                      onClick={() => {
                        setCurrentView("todo");
                        setIsTodoModalOpen(true);
                      }}
                      data-swipe-ignore
                      title={text.add}
                      className="soft-agent-button floating-list-button floating-list-button-right text-xs font-semibold"
                    >
                      <AddIcon />
                    </button>,
                    document.body,
                  )}
                </div>
              </div>
              {currentView === "todo" && (
                <div className="space-y-2">
                  {todos.length === 0 ? (
                    <p className="rounded-md bg-stone-100 px-3 py-4 text-sm text-stone-600">
                      {text.noTodos}
                    </p>
                  ) : (
                    <>
                      <div className="flex flex-wrap gap-1.5 px-1 pb-1">
                        <button
                          type="button"
                          aria-pressed={activeSelectedTodoCategories.length === 0}
                          onClick={() => setSelectedTodoCategories([])}
                          className={`h-8 rounded-md border px-2.5 text-xs font-semibold transition ${
                            activeSelectedTodoCategories.length === 0
                              ? "soft-selected-control"
                              : "border-stone-300 bg-white text-stone-700 hover:bg-stone-100"
                          }`}
                        >
                          {text.all}
                        </button>
                        {orderedTodoCategoryKeys.map((categoryKey) => {
                          const isSelected = selectedTodoCategorySet.has(categoryKey);
                          return (
                            <button
                              key={categoryKey}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => toggleTodoCategoryFilter(categoryKey)}
                              className={`h-8 min-w-0 rounded-md border px-2.5 text-xs font-semibold transition ${
                                isSelected
                                  ? "soft-selected-control"
                                  : "border-stone-300 bg-white text-stone-700 hover:bg-stone-100"
                              }`}
                            >
                              <span className="block max-w-32 truncate">
                                {getTodoCategoryLabel(categoryKey, language)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      {filteredVisibleTodos.length === 0 ? (
                        <p className="rounded-md bg-stone-100 px-3 py-4 text-sm text-stone-600">
                          {text.noTodosForCategory}
                        </p>
                      ) : todoDisplayMode === "calendar" ? (
                        <TodoCalendar
                          todos={filteredVisibleTodos}
                          month={todoCalendarMonth}
                          language={language}
                          text={text}
                          isSaving={isSaving}
                          onMonthChange={setTodoCalendarMonth}
                          onOpenTodo={(todo) => setSelectedCalendarTodoId(todo.id)}
                        />
                      ) : (
                        <div className="space-y-2">
                          {filteredVisibleTodos.map((todo) => {
                      const isEditingTodo = editingTodoId === todo.id;
                      const todoTargetTimingState = todo.targetDate
                        ? getTodoTargetTimingState(todo.targetDate)
                        : "unset";

                      return (
                      <div
                        key={todo.id}
                        data-reorder-card
                        data-reorder-kind="todo"
                        data-reorder-id={todo.id}
                        onClick={() => {
                          if (selectedTodoCount > 0 && !isEditingTodo) toggleTodoSelection(todo.id);
                          if (todoActionMenuId) setTodoActionMenuId(null);
                        }}
                        onMouseDown={preventDoubleClickTextSelection}
                        onDoubleClick={(event) => handleTodoCardDoubleClick(event, todo, isEditingTodo)}
                        onPointerDown={(event) =>
                          startListReorderLongPress(
                            event,
                            todoReorderLongPressState,
                            todoReorderLongPressTimer,
                            (card, clientX, clientY) => startTodoDrag(card, clientX, clientY, todo.id),
                            isSaving || editingTodoId !== null || todoSortKey !== "manual",
                          )
                        }
                        onPointerMove={(event) =>
                          moveListReorderLongPress(event, todoReorderLongPressState, todoReorderLongPressTimer)
                        }
                        onPointerUp={(event) =>
                          endListReorderLongPress(event, todoReorderLongPressState, todoReorderLongPressTimer)
                        }
                        onPointerCancel={(event) =>
                          endListReorderLongPress(event, todoReorderLongPressState, todoReorderLongPressTimer)
                        }
                        onDragStart={(event) => event.preventDefault()}
                        className={`relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 overflow-visible rounded-md border p-3 transition-all duration-500 sm:gap-3 ${
                          highlightedTodoId === todo.id
                            ? "border-emerald-500 bg-emerald-100 shadow-sm"
                            : todoDropTargetId === todo.id && draggingTodoId !== todo.id
                              ? "border-emerald-500 bg-white shadow-sm"
                            : draggingTodoId === todo.id
                                ? "pointer-events-none border-stone-400 bg-white opacity-0 shadow-sm"
                              : todo.focused
                                ? "border-amber-400 bg-amber-50 shadow-sm"
                                : "border-stone-200 bg-white"
                        } ${draggingTodoId === todo.id ? "pt-9" : ""}`}
                      >
                        {draggingTodoId === todo.id && (
                          <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-full bg-emerald-700 px-2 py-1 text-[11px] font-semibold text-white shadow-sm">
                            {language === "ko" ? "이동 중" : "Moving"}
                          </div>
                        )}
                        {selectedTodoCount > 0 ? (
                          <button
                            type="button"
                            aria-pressed={selectedTodoIdSet.has(todo.id)}
                            aria-label={`Select ${todo.title}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              toggleTodoSelection(todo.id);
                            }}
                            onPointerDown={(event) => event.stopPropagation()}
                            disabled={isSaving || isEditingTodo}
                            className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition disabled:cursor-wait disabled:opacity-50 ${
                              selectedTodoIdSet.has(todo.id)
                                ? "border-emerald-700 bg-emerald-700 text-white"
                                : "border-stone-300 bg-white text-transparent hover:border-emerald-500"
                            }`}
                          >
                            <CheckIcon />
                          </button>
                        ) : (
                          <button
                            type="button"
                            aria-pressed={todo.completed}
                            aria-label={todo.completed ? `Mark ${todo.title} incomplete` : `Complete ${todo.title}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              void toggleTodoCompleted(todo);
                            }}
                            onPointerDown={(event) => event.stopPropagation()}
                            disabled={isSaving || isEditingTodo}
                            className={`relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition disabled:cursor-wait disabled:opacity-50 ${
                              todo.completed
                                ? "border-transparent bg-stone-400 text-white"
                                : "border-stone-300 bg-white text-stone-300 hover:border-stone-500 hover:text-stone-500"
                            }`}
                          >
                            <CheckIcon />
                          </button>
                        )}
                        <div className="relative min-w-0">
                          {isEditingTodo ? (
                            <div className="grid min-w-0 gap-1">
                              <textarea
                                value={editingTodoTitle}
                                onChange={(event) => {
                                  const parsed = parseKoreanDatePhrase(event.target.value);
                                  setEditingTodoTitle(event.target.value);
                                  if (parsed) setEditingTodoTargetDate(parsed.iso);
                                }}
                                onKeyDown={(event) =>
                                  handleInputSaveKeyDown(
                                    event,
                                    () => saveTodoTitle(todo),
                                    isSaving || !editingTodoTitle.trim() || !editingTodoTargetDate.trim(),
                                  )
                                }
                                autoFocus
                                rows={3}
                                className="min-h-20 min-w-0 resize-y rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm font-medium text-stone-900 outline-none focus:border-emerald-600"
                                aria-label={`Edit ${todo.title}`}
                              />
                              <div className="grid min-w-0 grid-cols-[minmax(7.5rem,auto)_minmax(0,1fr)] items-center gap-1 text-xs text-stone-500">
                                <input
                                  type="date"
                                  value={editingTodoTargetDate}
                                  onChange={(event) => setEditingTodoTargetDate(event.target.value)}
                                  onKeyDown={(event) =>
                                    handleInputSaveKeyDown(
                                      event,
                                      () => saveTodoTitle(todo),
                                      isSaving || !editingTodoTitle.trim() || !editingTodoTargetDate.trim(),
                                    )
                                  }
                                  className="h-7 min-w-0 rounded-md border border-stone-300 bg-white px-1.5 text-xs text-stone-700 outline-none focus:border-emerald-600"
                                  aria-label={`Edit target date for ${todo.title}`}
                                />
                                <input
                                  value={editingTodoCategory}
                                  onChange={(event) => setEditingTodoCategory(event.target.value)}
                                  onKeyDown={(event) =>
                                    handleInputSaveKeyDown(
                                      event,
                                      () => saveTodoTitle(todo),
                                      isSaving || !editingTodoTitle.trim() || !editingTodoTargetDate.trim(),
                                    )
                                  }
                                  className="h-7 min-w-0 rounded-md border border-stone-300 bg-white px-2 text-xs font-normal text-stone-700 outline-none focus:border-emerald-600"
                                  aria-label={`Edit category for ${todo.title}`}
                                  placeholder={text.category}
                                />
                              </div>
                            </div>
                          ) : (
                            <div
                              className={`whitespace-pre-wrap break-words text-sm font-medium ${
                                todo.completed ? "text-stone-500 line-through" : "text-stone-900"
                              }`}
                            >
                              {todo.title}
                            </div>
                          )}
                          {!isEditingTodo && (
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-stone-500">
                              {todo.category.trim() && (
                                <span className="todo-category-chip rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 font-medium text-stone-700">
                                  {todo.category.trim() || text.noCategory}
                                </span>
                              )}
                              {todo.targetDate ? (
                                <span className={todo.completed ? "line-through" : ""}>
                                  {text.target}: {todo.targetDate}
                                  {!todo.completed && (
                                    <>
                                      {" · "}
                                      <span
                                        className={
                                          todoTargetTimingState === "past" || todoTargetTimingState === "today"
                                            ? "font-semibold text-red-700"
                                            : ""
                                        }
                                      >
                                        {getTodoTargetTiming(todo.targetDate, language)}
                                      </span>
                                    </>
                                  )}
                                </span>
                              ) : (
                                <span>{getTodoTargetStatus(todo.targetDate, language)}</span>
                              )}
                            </div>
                          )}
                        </div>
                        {isEditingTodo ? (
                          <div className="flex shrink-0 flex-col gap-1">
                            <button
                              type="button"
                              onClick={() => saveTodoTitle(todo)}
                              disabled={isSaving || !editingTodoTitle.trim() || !editingTodoTargetDate.trim()}
                              aria-label={text.saveTitle}
                              title={text.saveTitle}
                              className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-700 text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
                            >
                              <CheckIcon />
                            </button>
                            <button
                              type="button"
                              onClick={cancelEditingTodo}
                              disabled={isSaving}
                              aria-label={text.cancel}
                              title={text.cancel}
                              className="flex h-7 w-7 items-center justify-center rounded-md border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                            >
                              <CloseIcon />
                            </button>
                          </div>
                        ) : selectedTodoCount === 0 ? (
                          <div data-todo-action-menu className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              aria-pressed={todo.focused}
                              aria-label={language === "ko" ? `${todo.title} 집중 표시` : `Focus ${todo.title}`}
                              title={language === "ko" ? "집중 표시" : "Focus mark"}
                              onClick={(event) => {
                                event.stopPropagation();
                                void toggleTodoFocus(todo);
                              }}
                              onPointerDown={(event) => event.stopPropagation()}
                              disabled={isSaving}
                              className={`absolute -top-2.5 left-3 z-10 grid h-8 w-7 place-items-center transition disabled:cursor-wait disabled:opacity-50 ${
                                todo.focused
                                  ? "text-amber-500 hover:text-amber-600"
                                  : "text-stone-300 hover:text-amber-500"
                              }`}
                            >
                              <FocusRibbonIcon filled={todo.focused} />
                            </button>
                            <button
                              type="button"
                              aria-expanded={todoActionMenuId === todo.id}
                              aria-label={language === "ko" ? `${todo.title} 메뉴` : `${todo.title} menu`}
                              onClick={(event) => {
                                event.preventDefault();
                                event.stopPropagation();
                                setTodoActionMenuId(todoActionMenuId === todo.id ? null : todo.id);
                              }}
                              onPointerDown={(event) => event.stopPropagation()}
                              onPointerUp={(event) => event.stopPropagation()}
                              disabled={isSaving}
                              className="flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                            >
                              <MoreIcon />
                            </button>
                            {todoActionMenuId === todo.id && (
                              <div className="todo-action-menu-panel absolute top-0 right-12 z-20 flex w-max max-w-[calc(100%-3.5rem)] flex-nowrap overflow-x-auto overflow-y-hidden rounded-md border border-stone-200 text-xs font-semibold text-stone-700 shadow-xl [&>button]:h-12 [&>button]:min-w-0 [&>button]:shrink-0 [&>button]:gap-1 [&>button]:px-1 [&>button]:whitespace-nowrap [&>button>svg]:h-4 [&>button>svg]:w-4 [&>button>svg]:shrink-0">
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setSelectedTodoIds([todo.id]);
                                    setTodoActionMenuId(null);
                                  }}
                                  className="flex items-center justify-center hover:bg-stone-100"
                                >
                                  <CheckIcon />
                                  {language === "ko" ? "선택" : "Select"}
                                </button>
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    startEditingTodo(todo);
                                  }}
                                  className="flex items-center justify-center border-l border-stone-200 hover:bg-stone-100"
                                >
                                  <EditIcon />
                                  {text.edit}
                                </button>
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    void archiveTodoItem(todo.id);
                                  }}
                                  className="flex items-center justify-center border-l border-stone-200 hover:bg-stone-100 disabled:opacity-60"
                                >
                                  <ArchiveIcon />
                                  {language === "ko" ? "to저장소" : "Archive"}
                                </button>
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setTodoToDelete(todo);
                                    setTodoActionMenuId(null);
                                  }}
                                  className="flex items-center justify-center border-l border-stone-200 text-red-700 hover:bg-red-50"
                                >
                                  <BinIcon />
                                  {text.delete}
                                </button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span aria-hidden="true" className="h-8 w-8" />
                        )}
                      </div>
                      );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>

            <div className={currentView === "routine" ? "" : "hidden"}>
              <RoutineTracker
                isActive={currentView === "routine"}
                language={language}
                initialRoutines={routines}
                isSaving={isSaving}
                resetSignal={routineListResetKey}
                reloadSignal={routineReloadKey}
                onSavingChange={setIsSaving}
                onRoutinesChange={setRoutines}
                onError={setError}
                onTodayChecklistComplete={triggerTodayChecklistCompleteReaction}
                onTodayChecklistIncomplete={stopTodayChecklistCompleteReaction}
              />
            </div>

            <div
              className={`border border-transparent bg-transparent p-0 ${
                currentView === "archive" ? "" : "hidden"
              }`}
            >
              <div className="flex items-center justify-between gap-2 px-1 pb-2">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <ArchiveIcon />
                  {text.archive}
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-expanded={currentView === "archive"}
                    aria-label={text.archive}
                    onClick={() => setCurrentView("archive")}
                    className="flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100"
                  >
                    <ArchiveIcon />
                  </button>
                </div>
              </div>
              {currentView === "archive" && (
              <div data-screen-swipe-surface className="min-w-0 touch-pan-y space-y-4">
                {archivedItemCount === 0 ? (
                  <p className="rounded-md bg-stone-100 px-3 py-4 text-sm text-stone-600">
                    {text.archivedEmpty}
                  </p>
                ) : (
                  <>
                    <ArchiveGroup title={text.goalList} count={archivedGoals.length}>
                      {archivedGoals.map((goal) => {
                        const latest = getGoalCurrentValue(goal, getGoalChartMode(goal.id));
                        return (
                          <StoredItemCard
                            key={goal.id}
                            title={goal.title}
                            meta={`${text.archived}: ${goal.archivedAt ? formatDate(goal.archivedAt) : text.unknown}`}
                            detail={`${text.lastProgress}: ${latest} / ${goal.target} ${goal.unit}`}
                            isSaving={isSaving}
                            onRestore={() => restoreGoal(goal.id)}
                            onDelete={() => deleteGoal(goal.id)}
                            restoreLabel={text.restore}
                            deleteLabel={text.moveToBin}
                          />
                        );
                      })}
                    </ArchiveGroup>
                    <ArchiveGroup title={text.todoList} count={archivedTodos.length}>
                      {archivedTodos.map((todo) => (
                        <StoredItemCard
                          key={todo.id}
                          title={todo.title}
                          meta={`${text.archived}: ${todo.archivedAt ? formatDate(todo.archivedAt) : text.unknown}`}
                          detail={`${todo.completed ? text.completed : text.notCompleted} · ${getTodoTargetStatus(todo.targetDate, language, todo.completed)}${
                            todo.category.trim() ? ` · ${text.category}: ${todo.category}` : ""
                          }`}
                          isSaving={isSaving}
                          onRestore={() => restoreTodo(todo.id)}
                          onDelete={() => deleteArchivedTodo(todo.id)}
                          restoreLabel={text.restore}
                          deleteLabel={text.moveToBin}
                        />
                      ))}
                    </ArchiveGroup>
                    <ArchiveGroup title={text.routineList} count={archivedRoutines.length}>
                      {archivedRoutines.map((routine) => (
                        <StoredItemCard
                          key={routine.id}
                          title={routine.title}
                          meta={`${text.archived}: ${routine.archivedAt ? formatDate(routine.archivedAt) : text.unknown}`}
                          detail={`${routine.startDate} - ${routine.endDate}`}
                          isSaving={isSaving}
                          onRestore={() => restoreRoutine(routine.id)}
                          onDelete={() => deleteArchivedRoutine(routine.id)}
                          restoreLabel={text.restore}
                          deleteLabel={text.moveToBin}
                        />
                      ))}
                    </ArchiveGroup>
                  </>
                )}
              </div>
              )}
            </div>

            <div
              className={`border border-transparent bg-transparent p-0 ${
                currentView === "bin" ? "" : "hidden"
              }`}
            >
              <div className="flex items-center justify-between gap-2 px-1 pb-2">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <BinIcon />
                  {text.bin}
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEmptyBinModalOpen(true)}
                    disabled={isSaving || deletedItemCount === 0}
                    className="flex h-8 shrink-0 items-center justify-center rounded-md border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {text.empty}
                  </button>
                  <button
                    type="button"
                    aria-expanded={currentView === "bin"}
                    aria-label={text.bin}
                    onClick={() => setCurrentView("bin")}
                    className="flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100"
                  >
                    <BinIcon />
                  </button>
                </div>
              </div>
              {currentView === "bin" && (
              <div data-screen-swipe-surface className="max-h-[calc(100dvh-11rem)] min-h-[32rem] touch-pan-y space-y-4 overflow-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {deletedItemCount === 0 ? (
                  <p className="rounded-md bg-stone-100 px-3 py-4 text-sm text-stone-600">
                    {text.deletedEmpty}
                  </p>
                ) : (
                  <>
                    <ArchiveGroup title={text.goalList} count={deletedGoals.length}>
                      {deletedGoals.map((goal) => {
                        const latest = getGoalCurrentValue(goal, getGoalChartMode(goal.id));
                        return (
                          <StoredItemCard
                            key={goal.id}
                            title={goal.title}
                            meta={`${text.deleted}: ${goal.deletedAt ? formatDate(goal.deletedAt) : text.unknown}`}
                            detail={`${text.lastProgress}: ${latest} / ${goal.target} ${goal.unit}`}
                            isSaving={isSaving}
                            onRestore={() => restoreGoal(goal.id)}
                            onDelete={() => permanentlyDeleteGoal(goal.id)}
                            restoreLabel={text.restore}
                            deleteLabel={text.deleteForever}
                          />
                        );
                      })}
                    </ArchiveGroup>
                    <ArchiveGroup title={text.todoList} count={deletedTodos.length}>
                      {deletedTodos.map((todo) => (
                        <StoredItemCard
                          key={todo.id}
                          title={todo.title}
                          meta={`${text.deleted}: ${todo.deletedAt ? formatDate(todo.deletedAt) : text.unknown}`}
                          detail={`${todo.completed ? text.completed : text.notCompleted} · ${getTodoTargetStatus(todo.targetDate, language, todo.completed)}${
                            todo.category.trim() ? ` · ${text.category}: ${todo.category}` : ""
                          }`}
                          isSaving={isSaving}
                          onRestore={() => restoreTodo(todo.id)}
                          onDelete={() => permanentlyDeleteTodo(todo.id)}
                          restoreLabel={text.restore}
                          deleteLabel={text.deleteForever}
                        />
                      ))}
                    </ArchiveGroup>
                    <ArchiveGroup title={text.routineList} count={deletedRoutines.length}>
                      {deletedRoutines.map((routine) => (
                        <StoredItemCard
                          key={routine.id}
                          title={routine.title}
                          meta={`${text.deleted}: ${routine.deletedAt ? formatDate(routine.deletedAt) : text.unknown}`}
                          detail={`${routine.startDate} - ${routine.endDate}`}
                          isSaving={isSaving}
                          onRestore={() => restoreRoutine(routine.id)}
                          onDelete={() => permanentlyDeleteRoutine(routine.id)}
                          restoreLabel={text.restore}
                          deleteLabel={text.deleteForever}
                        />
                      ))}
                    </ArchiveGroup>
                  </>
                )}
              </div>
              )}
            </div>
          </aside>

          <section className={`min-w-0 max-w-full ${currentView === "detail" ? "" : "hidden"}`}>
            {activeGoal ? (
              <div className="grid min-w-0 gap-0">
                <div className="min-w-0 border border-transparent bg-transparent p-0">
                  <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                    <div className="min-w-0">
                      {isEditingGoal && (
                        <div className="mb-2 inline-flex -rotate-1 items-center rounded-sm border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900 shadow-sm">
                          {text.editing}
                        </div>
                      )}
                      {isEditingGoal ? (
                        <input
                          value={activeGoalDraft?.title ?? ""}
                          onChange={(event) => {
                            const parsed = parseKoreanDatePhrase(event.target.value);
                            setGoalDraft((draft) =>
                              draft
                                ? { ...draft, title: event.target.value, deadline: parsed?.iso ?? draft.deadline }
                                : { ...toGoalDraft(activeGoal), title: event.target.value, deadline: parsed?.iso ?? activeGoal.deadline },
                            );
                          }}
                          onKeyDown={(event) => handleInputSaveKeyDown(event, finishEditingGoal, isSaving)}
                          className="editing-text-field w-full rounded-md border border-stone-300 px-2 py-1 text-2xl font-semibold outline-none focus:border-emerald-600"
                        />
                      ) : (
                        <h2 className="break-words py-1 text-2xl font-semibold">{activeGoal.title}</h2>
                      )}
                      <div className="mt-2 flex flex-wrap gap-2 text-sm text-stone-600">
                        <span className="inline-flex items-center gap-1">
                          {text.start}:{" "}
                          {isEditingGoal ? (
                            <input
                              type="date"
                              value={activeGoalDraft?.startDate ?? ""}
                              onChange={(event) =>
                                setGoalDraft((draft) =>
                                  draft
                                    ? { ...draft, startDate: event.target.value }
                                    : { ...toGoalDraft(activeGoal), startDate: event.target.value },
                                )
                              }
                              onKeyDown={(event) => handleInputSaveKeyDown(event, finishEditingGoal, isSaving)}
                              className="editing-text-field h-6 w-[8.5rem] rounded border border-stone-300 bg-white px-1.5 text-xs text-stone-700 outline-none focus:border-emerald-600"
                              aria-label="Edit goal start date"
                            />
                          ) : (
                            formatDate(activeGoal.createdAt)
                          )}
                        </span>
                        <span>{text.latest}: {latestEntry ? formatDate(latestEntry.createdAt) : text.none}</span>
                        <span className="inline-flex items-center gap-1">
                          {text.deadline}:{" "}
                          {isEditingGoal ? (
                            <input
                              type="date"
                              value={activeGoalDraft?.deadline ?? ""}
                              onChange={(event) =>
                                setGoalDraft((draft) =>
                                  draft
                                    ? { ...draft, deadline: event.target.value }
                                    : { ...toGoalDraft(activeGoal), deadline: event.target.value },
                                )
                              }
                              onKeyDown={(event) => handleInputSaveKeyDown(event, finishEditingGoal, isSaving)}
                              className="editing-text-field h-6 w-[8.5rem] rounded border border-stone-300 bg-white px-1.5 text-xs text-stone-700 outline-none focus:border-emerald-600"
                              aria-label="Edit goal deadline"
                            />
                          ) : (
                            activeGoal.deadline || text.notSet
                          )}
                        </span>
                      </div>
                    </div>
                  </div>

                  {isEditingGoal ? (
                    <div className="mt-5 grid gap-4">
                      <label className="grid min-w-0 gap-1 text-sm font-medium">
                        {text.memo}
                          <textarea
                            ref={resizeTextareaToFitContent}
                            value={activeGoalDraft?.memo ?? ""}
                            onMouseDown={preventDoubleClickTextSelection}
                            onDoubleClick={(event) => {
                              event.preventDefault();
                              handleGoalMemoDoubleClick(finishEditingGoalMemo);
                            }}
                            onPointerUp={(event) => handleGoalMemoDoubleTap(event, finishEditingGoalMemo)}
                            onChange={(event) => {
                              resizeTextareaToFitContent(event.currentTarget);
                              setGoalDraft((draft) =>
                              draft
                                ? { ...draft, memo: event.target.value }
                                : { ...toGoalDraft(activeGoal), memo: event.target.value },
                              );
                            }}
                          onKeyDown={(event) => handleInputSaveKeyDown(event, finishEditingGoal, isSaving)}
                          className="editing-text-field min-h-40 w-full min-w-0 max-w-full resize-none overflow-hidden rounded-md border border-stone-300 px-3 py-2 font-normal outline-none focus:border-emerald-600"
                          placeholder="Describe the final goal or why it matters."
                        />
                      </label>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-stone-200 bg-white px-3 py-2 text-sm">
                        <span>
                          <span className="font-medium text-stone-500">{text.current}</span>{" "}
                          <span className="font-semibold text-stone-900">{currentGoalValue}</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="font-medium text-stone-500">{text.target}</span>{" "}
                          <input
                            type="number"
                            value={activeGoalDraft?.target ?? ""}
                            onChange={(event) =>
                              setGoalDraft((draft) =>
                                draft
                                  ? { ...draft, target: event.target.value }
                                  : { ...toGoalDraft(activeGoal), target: event.target.value },
                              )
                            }
                            onKeyDown={(event) => handleInputSaveKeyDown(event, finishEditingGoal, isSaving)}
                            className="editing-text-field h-6 w-16 rounded border border-stone-300 bg-white px-1.5 text-sm font-semibold text-stone-900 outline-none focus:border-emerald-600"
                            aria-label="Edit goal target"
                          />
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="font-medium text-stone-500">{text.unit}</span>{" "}
                          <input
                            value={activeGoalDraft?.unit ?? ""}
                            onChange={(event) =>
                              setGoalDraft((draft) =>
                                draft
                                  ? { ...draft, unit: event.target.value }
                                  : { ...toGoalDraft(activeGoal), unit: event.target.value },
                              )
                            }
                            onKeyDown={(event) => handleInputSaveKeyDown(event, finishEditingGoal, isSaving)}
                            className="editing-text-field h-6 w-20 rounded border border-stone-300 bg-white px-1.5 text-sm font-semibold text-stone-900 outline-none focus:border-emerald-600"
                            aria-label="Edit goal unit"
                          />
                        </span>
                        <span>
                          <span className="font-medium text-stone-500">{text.progress}</span>{" "}
                          <span className="font-semibold text-emerald-700">{progressPercent}%</span>
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-5 grid gap-4">
                      <div
                        className="min-w-0 max-w-full rounded-md border border-stone-200 bg-white p-3"
                        onMouseDown={preventDoubleClickTextSelection}
                        onDoubleClick={(event) => {
                          event.preventDefault();
                          handleGoalMemoDoubleClick(startEditingGoalMemo);
                        }}
                        onPointerUp={(event) => handleGoalMemoDoubleTap(event, startEditingGoalMemo)}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-xs font-medium text-stone-500">{text.memo}</div>
                          {activeGoal.memo && (
                            <button
                              type="button"
                              aria-expanded={isGoalMemoExpanded}
                              aria-label={isGoalMemoExpanded ? text.collapseMemo : text.expandMemo}
                              title={isGoalMemoExpanded ? text.collapseMemo : text.expandMemo}
                              onMouseDown={(event) => event.stopPropagation()}
                              onDoubleClick={(event) => event.stopPropagation()}
                              onPointerUp={(event) => event.stopPropagation()}
                              onClick={(event) => {
                                event.stopPropagation();
                                setExpandedGoalMemoId((expandedId) => (expandedId === activeGoal.id ? null : activeGoal.id));
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded-md text-emerald-700 hover:bg-emerald-50"
                            >
                              {isGoalMemoExpanded ? <ArrowUpIcon /> : <ArrowDownIcon />}
                            </button>
                          )}
                        </div>
                        <p
                          className={`mt-1 min-w-0 max-w-full break-words text-sm text-stone-800 ${
                            isGoalMemoExpanded ? "whitespace-pre-wrap" : "truncate"
                          }`}
                        >
                          {activeGoal.memo || text.noMemo}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-stone-200 bg-white px-3 py-2 text-sm">
                        <span>
                          <span className="font-medium text-stone-500">{text.current}</span>{" "}
                          <span className="font-semibold text-stone-900">{currentGoalValue}</span>
                        </span>
                        <span>
                          <span className="font-medium text-stone-500">{text.target}</span>{" "}
                          <span className="font-semibold text-stone-900">{activeGoal.target}</span>
                        </span>
                        <span>
                          <span className="font-medium text-stone-500">{text.unit}</span>{" "}
                          <span className="font-semibold text-stone-900">{activeGoal.unit}</span>
                        </span>
                        <span>
                          <span className="font-medium text-stone-500">{text.progress}</span>{" "}
                          <span className="font-semibold text-emerald-700">{progressPercent}%</span>
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="mt-3 flex w-full flex-wrap justify-end gap-2">
                    {isEditingGoal ? (
                      <>
                        <button
                          type="button"
                          aria-label="Done editing goal"
                          title="Done"
                          onClick={finishEditingGoal}
                          disabled={isSaving}
                          className="flex h-8 items-center justify-center rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
                        >
                          {text.save}
                        </button>
                        <button
                          type="button"
                          aria-label="Cancel editing goal"
                          title={text.cancel}
                          onClick={cancelEditingGoal}
                          disabled={isSaving}
                          className="flex h-8 items-center justify-center rounded-md border border-stone-300 px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                        >
                          {text.cancel}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          aria-label="Back to list"
                          title="Back to list"
                          onClick={() => {
                            if (activeGoal) setGoalDraft(toGoalDraft(activeGoal));
                            setIsEditingGoal(false);
                            setIsEntryModalOpen(false);
                            setCurrentView("list");
                          }}
                          className="flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100"
                        >
                          <BackToListIcon />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${activeGoal.title}`}
                          title="Delete"
                          onClick={() => deleteGoal(activeGoal.id)}
                          disabled={isSaving}
                          className="flex h-8 w-8 items-center justify-center rounded-md border border-red-200 text-red-700 hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
                        >
                          <BinIcon />
                        </button>
                        <button
                          type="button"
                          aria-label={`Archive ${activeGoal.title}`}
                          title="Archive"
                          onClick={() => archiveGoal(activeGoal.id)}
                          disabled={isSaving}
                          className="flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                        >
                          <ArchiveIcon />
                        </button>
                        <button
                          type="button"
                          aria-label={`Edit ${activeGoal.title}`}
                          title="Edit"
                          onClick={() => {
                            setGoalDraft(toGoalDraft(activeGoal));
                            setIsEditingGoal(true);
                          }}
                          disabled={isSaving}
                          className="flex h-8 w-8 items-center justify-center rounded-md border border-emerald-200 text-emerald-700 hover:bg-emerald-50 disabled:cursor-wait disabled:opacity-60"
                        >
                          <EditIcon />
                        </button>
                      </>
                    )}
                  </div>

                </div>

                <div className="mt-3 grid min-w-0 gap-0 border-t border-stone-200 pt-3">
                    <div className="min-w-0 border border-transparent bg-transparent p-0">
                      <div className="mb-4 flex items-start justify-between gap-3">
                        <div>
                          <h2 className="text-base font-semibold">{text.progressChart}</h2>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <select
                            value={activeGoalChartMode}
                            onChange={(event) => setGoalChartMode(activeGoal.id, event.target.value as ProgressChartMode)}
                            aria-label={text.chartValueMode}
                            className="h-8 rounded-md border border-stone-300 bg-white px-2 text-sm font-semibold text-stone-700 outline-none hover:bg-stone-50 focus:border-emerald-600"
                          >
                            <option value="raw">{text.chartRawValue}</option>
                            <option value="cumulative">{text.chartCumulativeValue}</option>
                          </select>
                          <button
                            type="button"
                            aria-label="Add progress record"
                            onClick={() => {
                              setEntryRecordedAt(toDateInputValue());
                              setIsEntryModalOpen(true);
                            }}
                            disabled={isSaving}
                            className="flex h-8 shrink-0 items-center justify-center rounded-md border border-stone-300 px-3 text-sm font-semibold text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                          >
                            {text.add}
                          </button>
                        </div>
                      </div>
                      <ProgressChart
                        entries={activeGoal.entries}
                        scheduledEntries={activeGoal.scheduledEntries}
                        target={activeGoal.target}
                        unit={activeGoal.unit}
                        deadline={activeGoal.deadline}
                        mode={activeGoalChartMode}
                      />
                    </div>

                    <div className="min-w-0 border border-transparent bg-transparent p-0">
                      <h2 className="text-base font-semibold">{text.recordHistory}</h2>
                      <ScheduledRecords key={activeGoal.id} goal={activeGoal} language={language} busy={isSaving}
                        onBusyChange={setIsSaving} onSaved={(savedGoals, recorded) => {
                          setGoals(savedGoals);
                          if (recorded) triggerSuccessConfetti();
                        }} />
                      <div className="mt-3 max-h-80 space-y-2 overflow-auto">
                        {activeGoal.entries.length === 0 ? (
                          <p className="rounded-md border border-stone-200 bg-white px-3 py-4 text-sm text-stone-600">
                            {text.noRecords}
                          </p>
                        ) : (
                          activeGoal.entries
                            .slice()
                            .sort((a, b) => b.createdAt - a.createdAt)
                            .map((entry) =>
                              editingEntryId === entry.id ? (
                                <div
                                  key={entry.id}
                                  onMouseDown={preventDoubleClickTextSelection}
                                  onDoubleClick={(event) => handleEntryRecordDoubleClick(event, entry, true)}
                                  className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-3 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-left shadow-sm"
                                >
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                      <input
                                        type="number"
                                        value={editEntryValue}
                                        onChange={(event) => setEditEntryValue(event.target.value)}
                                        onKeyDown={(event) =>
                                          handleInputSaveKeyDown(
                                            event,
                                            () => updateEntryRecord(entry.id),
                                            isSaving || !isNumberInputValueValid(editEntryValue),
                                          )
                                        }
                                        className="editing-text-field h-7 w-24 min-w-0 rounded border border-stone-300 px-2 text-base font-semibold text-stone-900 outline-none focus:border-emerald-600"
                                        aria-label="Edit record value"
                                      />
                                      <span className="text-sm font-semibold text-stone-700">{activeGoal.unit}</span>
                                    </div>
                                    <div className="mt-1">
                                      <input
                                        type="date"
                                        value={editEntryRecordedAt}
                                        onChange={(event) => setEditEntryRecordedAt(event.target.value)}
                                        onKeyDown={(event) => handleInputSaveKeyDown(event, () => updateEntryRecord(entry.id), isSaving)}
                                        className="editing-text-field h-7 w-[8.5rem] min-w-0 rounded border border-stone-300 px-1.5 text-xs text-stone-700 outline-none focus:border-emerald-600"
                                        aria-label="Edit record date"
                                      />
                                    </div>
                                    <textarea
                                      ref={resizeTextareaToFitContent}
                                      value={editEntryMemo}
                                      onChange={(event) => {
                                        resizeTextareaToFitContent(event.currentTarget);
                                        setEditEntryMemo(event.target.value);
                                      }}
                                      onKeyDown={(event) => handleInputSaveKeyDown(event, () => updateEntryRecord(entry.id), isSaving)}
                                      className="editing-text-field mt-2 min-h-32 w-full min-w-0 resize-none overflow-hidden rounded-md border border-stone-300 px-3 py-2 text-sm font-normal text-stone-700 outline-none focus:border-emerald-600"
                                      aria-label="Edit record memo"
                                      placeholder="No memo"
                                    />
                                  </div>
                                  <div className="flex shrink-0 flex-col gap-1">
                                    <button
                                      type="button"
                                      aria-label="Save progress record"
                                      title={text.saveTitle}
                                      onClick={() => updateEntryRecord(entry.id)}
                                      disabled={isSaving || !isNumberInputValueValid(editEntryValue)}
                                      className="flex h-8 w-8 items-center justify-center rounded-md bg-emerald-700 text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
                                    >
                                      <CheckIcon />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label="Cancel editing progress record"
                                      title={text.cancel}
                                      onClick={() => setEditingEntryId(null)}
                                      disabled={isSaving}
                                      className="flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                                    >
                                      <CloseIcon />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label="Delete progress record"
                                      title="Delete"
                                      onClick={() => deleteEntryRecord(entry.id)}
                                      disabled={isSaving}
                                      className="flex h-8 w-8 items-center justify-center rounded-md border border-red-200 text-red-700 hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
                                    >
                                      <BinIcon />
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div
                                  key={entry.id}
                                  onMouseDown={preventDoubleClickTextSelection}
                                  onDoubleClick={(event) => handleEntryRecordDoubleClick(event, entry, false)}
                                  className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-3 rounded-md border border-stone-200 bg-white p-3 text-left"
                                >
                                  <div className="min-w-0">
                                    <div className="flex min-w-0 items-center gap-3 overflow-hidden">
                                      <span className="shrink-0 font-semibold">
                                        {entry.value} {activeGoal.unit}
                                      </span>
                                      <span className="shrink-0 text-xs text-stone-500">{formatDate(entry.createdAt)}</span>
                                    </div>
                                    <p className="mt-2 min-w-0 whitespace-pre-wrap break-words text-sm text-stone-700">
                                      {entry.memo || "No memo"}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    aria-label="Edit progress record"
                                    title="Edit"
                                    onClick={() => startEditingEntry(entry)}
                                    disabled={isSaving}
                                    className="flex h-8 w-8 shrink-0 items-center justify-center self-start rounded-md border border-emerald-200 text-emerald-700 hover:bg-emerald-50 disabled:cursor-wait disabled:opacity-60"
                                  >
                                    <EditIcon />
                                  </button>
                                </div>
                              ),
                            )
                        )}
                      </div>
                    </div>
                </div>
              </div>
            ) : (
              <div className="flex min-h-[520px] items-center justify-center border border-transparent bg-transparent p-0 text-center">
                <div>
                  <h2 className="text-xl font-semibold">Add a goal to begin</h2>
                  <p className="mt-2 text-sm text-stone-600">
                    Set a measurable target and deadline, then record progress over time.
                  </p>
                </div>
              </div>
            )}
          </section>
        </section>

        {isEntryModalOpen && activeGoal && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-stone-950/40 px-4 py-6 backdrop-blur-sm">
            <section className="md-dialog w-full max-w-lg rounded-lg border border-stone-300 bg-white p-5 shadow-xl">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-semibold">{text.addProgressRecord}</h2>
                <button
                  type="button"
                  aria-label="Close add progress record"
                  onClick={() => setIsEntryModalOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100"
                >
                  <CloseIcon />
                </button>
              </div>
              <div className="mt-4 grid gap-3">
                <label className="grid min-w-0 gap-1 text-sm font-medium">
                  {text.current}
                  <input
                    type="number"
                    value={entryValue}
                    onChange={(event) => setEntryValue(event.target.value)}
                    onKeyDown={(event) =>
                      handleInputSaveKeyDown(event, addEntry, isSaving || !isNumberInputValueValid(entryValue))
                    }
                    className="w-full min-w-0 rounded-md border border-stone-300 px-3 py-2 font-normal outline-none focus:border-emerald-600"
                  />
                </label>
                <input
                  type="range"
                  min={entryRangeMin}
                  max={entryRangeMax > entryRangeMin ? entryRangeMax : entryRangeMin + 1}
                  value={numericEntryValue}
                  onChange={(event) => setEntryValue(event.target.value)}
                  className="w-full accent-emerald-700"
                />
                <label className="grid min-w-0 gap-1 text-sm font-medium">
                  Record date
                  <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <input
                      type="date"
                      value={entryRecordedAt}
                      onChange={(event) => setEntryRecordedAt(event.target.value)}
                      onKeyDown={(event) =>
                        handleInputSaveKeyDown(event, addEntry, isSaving || !isNumberInputValueValid(entryValue))
                      }
                      className="w-full min-w-0 rounded-md border border-stone-300 px-3 py-2 font-normal outline-none focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => setEntryRecordedAt(toDateInputValue())}
                      className="w-full rounded-md border border-stone-300 px-3 py-2 font-normal text-stone-700 hover:bg-stone-100 sm:w-auto"
                    >
                      Today
                    </button>
                  </div>
                </label>
                <label className="grid min-w-0 gap-1 text-sm font-medium">
                  {text.memo}
                  <textarea
                    value={entryMemo}
                    onChange={(event) => setEntryMemo(event.target.value)}
                    onKeyDown={(event) =>
                      handleInputSaveKeyDown(event, addEntry, isSaving || !isNumberInputValueValid(entryValue))
                    }
                    className="min-h-24 w-full min-w-0 resize-y rounded-md border border-stone-300 px-3 py-2 font-normal outline-none focus:border-emerald-600"
                    placeholder="What changed since the last record?"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEntryModalOpen(false)}
                    disabled={isSaving}
                    className="rounded-md border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                  >
                    {text.close}
                  </button>
                  <button
                    type="button"
                    onClick={addEntry}
                    disabled={isSaving || !isNumberInputValueValid(entryValue)}
                    className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
                  >
                    {text.saveTitle}
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}

          </div>
        </div>
      </div>
      {typeof document !== "undefined" && selectedTodoActionBar && createPortal(
        selectedTodoActionBar,
        document.body,
      )}
      {typeof document !== "undefined" && assignmentDetailModal && createPortal(
        assignmentDetailModal,
        document.body,
      )}
      {typeof document !== "undefined" && assignmentFormModal && createPortal(
        assignmentFormModal,
        document.body,
      )}
      {typeof document !== "undefined" && activeStartupAssignment && !activeAnnouncement && createPortal(
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-stone-950/45 px-4 py-6 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="assignment-request-title"
            className="w-full max-w-md rounded-lg border border-stone-200 bg-white p-5 text-stone-950 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id="assignment-request-title" className="text-lg font-semibold">
                {language === "ko" ? "새 임무 요청" : "New assignment request"}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setStartupAssignmentIds((ids) => ids.filter((id) => id !== activeStartupAssignment.id));
                  setAssignmentResponseError("");
                }}
                aria-label={language === "ko" ? "임무 알림 닫기" : "Close assignment notification"}
                disabled={isSaving}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100 disabled:opacity-60"
              >
                <CloseIcon />
              </button>
            </div>
            <p className="mt-4 break-words text-base font-semibold">{activeStartupAssignment.title}</p>
            <p className="mt-1 text-sm text-stone-600">
              {activeStartupAssignment.assigner?.displayName || activeStartupAssignment.assignerId} · {activeStartupAssignment.kind}
            </p>
            {activeStartupAssignment.memo && (
              <p className="mt-3 max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-sm text-stone-700">
                {activeStartupAssignment.memo}
              </p>
            )}
            {assignmentResponseError && <p role="alert" className="mt-3 text-sm text-red-700">{assignmentResponseError}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => respondAssignmentRequest(activeStartupAssignment.id, "declined")}
                disabled={isSaving}
                className="h-9 rounded-md border border-stone-300 px-4 text-sm font-semibold text-stone-700 hover:bg-stone-100 disabled:opacity-60"
              >
                {language === "ko" ? "거절" : "Decline"}
              </button>
              <button
                type="button"
                onClick={() => respondAssignmentRequest(activeStartupAssignment.id, "accepted")}
                disabled={isSaving}
                className="h-9 rounded-md bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {language === "ko" ? "수락" : "Accept"}
              </button>
            </div>
          </section>
        </div>,
        document.body,
      )}
      {typeof document !== "undefined" && activeAnnouncement && createPortal(
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-stone-950/45 px-4 py-6 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="announcement-title"
            className={`md-dialog w-full max-w-md overflow-hidden rounded-lg border shadow-2xl shadow-stone-950/25 ${
              isDarkMode
                ? "border-stone-700 bg-stone-950 text-stone-50"
                : "border-stone-200 bg-white text-stone-950"
            }`}
          >
            <div className={`border-b px-5 pb-4 pt-5 ${isDarkMode ? "border-stone-800" : "border-stone-200"}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div
                    className={`mb-2 inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-bold uppercase ${
                      isDarkMode
                        ? "border-emerald-500/30 bg-emerald-400/10 text-emerald-300"
                        : "border-emerald-200 bg-emerald-50 text-emerald-700"
                    }`}
                  >
                    BoostMaster
                  </div>
                  <h2 id="announcement-title" className="text-lg font-semibold tracking-normal">
                    {language === "ko" ? "공지사항" : "Announcement"}
                  </h2>
                  <p className={`mt-1 text-xs font-medium ${isDarkMode ? "text-stone-400" : "text-stone-500"}`}>
                    {formatSavedAt(activeAnnouncement.createdAt, language)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeActiveAnnouncement}
                  aria-label={language === "ko" ? "공지 닫기" : "Close announcement"}
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border ${
                    isDarkMode
                      ? "border-stone-700 text-stone-200 hover:bg-stone-900"
                      : "border-stone-300 text-stone-700 hover:bg-stone-100"
                  }`}
                >
                  <CloseIcon />
                </button>
              </div>
            </div>
            <div className="px-5 py-5">
              <p
                className={`max-h-[45vh] overflow-y-auto whitespace-pre-wrap break-words text-sm leading-7 ${
                  isDarkMode ? "text-stone-200" : "text-stone-800"
                }`}
              >
                {activeAnnouncement.message}
              </p>
            </div>
            <div
              className={`flex items-center justify-between gap-3 border-t px-5 py-3 ${
                isDarkMode ? "border-stone-800" : "border-stone-200"
              }`}
            >
              <label
                className={`flex min-w-0 items-center gap-2 text-xs font-medium ${
                  isDarkMode ? "text-stone-400" : "text-stone-600"
                }`}
              >
                <input
                  type="checkbox"
                  checked={shouldDismissActiveAnnouncement}
                  onChange={(event) => setShouldDismissActiveAnnouncement(event.target.checked)}
                  className="h-4 w-4 shrink-0 accent-emerald-700"
                />
                <span className="truncate">
                  {language === "ko" ? "다시 보지 않기" : "Do not show again"}
                </span>
              </label>
              <button
                type="button"
                onClick={closeActiveAnnouncement}
                className="h-9 shrink-0 rounded-md bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                {language === "ko" ? "닫기" : "Close"}
              </button>
            </div>
          </section>
        </div>,
        document.body,
      )}
      {typeof document !== "undefined" && isAnnouncementModalOpen && createPortal(
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-stone-950/45 px-4 py-6 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="send-announcement-title"
            className="md-dialog grid max-h-[calc(100dvh-2rem)] w-full max-w-lg gap-4 overflow-y-auto rounded-lg border border-stone-300 bg-white p-5 text-stone-950 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id="send-announcement-title" className="text-base font-semibold">
                {language === "ko" ? "공지사항 보내기" : "Send Announcement"}
              </h2>
              <button
                type="button"
                onClick={() => setIsAnnouncementModalOpen(false)}
                aria-label={language === "ko" ? "공지 작성 닫기" : "Close send announcement"}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100"
              >
                <CloseIcon />
              </button>
            </div>
            <label className="grid gap-1 text-sm font-medium">
              {language === "ko" ? "메시지" : "Message"}
              <textarea
                value={announcementMessage}
                onChange={(event) => setAnnouncementMessage(event.target.value)}
                className="min-h-36 resize-y rounded-md border border-stone-300 px-3 py-2 font-normal outline-none focus:border-emerald-600"
                maxLength={1000}
                autoFocus
              />
            </label>
            <div className="grid gap-2 text-sm">
              <div className="font-medium">{language === "ko" ? "대상" : "Recipients"}</div>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center gap-2 rounded-md border border-stone-200 px-3 py-2">
                  <input
                    type="radio"
                    checked={announcementTargetMode === "all"}
                    onChange={() => setAnnouncementTargetMode("all")}
                    className="accent-emerald-700"
                  />
                  {language === "ko" ? "전체알림" : "Everyone"}
                </label>
                <label className="flex items-center gap-2 rounded-md border border-stone-200 px-3 py-2">
                  <input
                    type="radio"
                    checked={announcementTargetMode === "selected"}
                    onChange={() => setAnnouncementTargetMode("selected")}
                    className="accent-emerald-700"
                  />
                  {language === "ko" ? "선택알림" : "Selected"}
                </label>
              </div>
              {announcementTargetMode === "selected" && (
                <div className="grid max-h-56 gap-1.5 overflow-y-auto rounded-md border border-stone-200 p-2">
                  {adminUsers.map((user) => (
                    <label key={user.loginId} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 rounded-md px-2 py-1.5 hover:bg-stone-50">
                      <input
                        type="checkbox"
                        checked={selectedAnnouncementUserIds.includes(user.loginId)}
                        onChange={() => toggleAnnouncementRecipient(user.loginId)}
                        className="h-4 w-4 accent-emerald-700"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-stone-900">
                          {user.displayName || user.googleEmail || user.loginId}
                        </span>
                        <span className="block truncate text-xs text-stone-500">
                          ID: {user.loginId}
                          {user.googleEmail ? ` · EMAIL: ${user.googleEmail}` : ""}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsAnnouncementModalOpen(false)}
                disabled={isSaving}
                className="rounded-md border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
              >
                {text.close}
              </button>
              <button
                type="button"
                onClick={submitAnnouncement}
                disabled={isSaving || !announcementMessage.trim() || (announcementTargetMode === "selected" && selectedAnnouncementUserIds.length === 0)}
                className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
              >
                {language === "ko" ? "보내기" : "Send"}
              </button>
            </div>
          </section>
        </div>,
        document.body,
      )}
      {typeof document !== "undefined" && isAgentSettingsModalOpen && canManageAgentSettings && createPortal(
        <div className="fixed inset-0 z-[120] bg-stone-950/40 backdrop-blur-sm">
          <section className="md-dialog fixed left-1/2 top-1/2 w-[calc(100dvw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg border border-stone-300 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">
                {agentKeyToEdit
                  ? language === "ko"
                    ? "LLM key 수정"
                    : "Edit LLM key"
                  : language === "ko"
                    ? "LLM key 추가"
                    : "Add LLM key"}
              </h2>
              <button
                type="button"
                aria-label="Close add LLM key"
                onClick={closeAgentSettingsModal}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100"
              >
                <CloseIcon />
              </button>
            </div>
            <div className="mt-4 grid gap-3">
              <label className="grid gap-1 text-sm font-medium">
                LLM model
                <input
                  value={agentSettingsModel}
                  onChange={(event) => setAgentSettingsModel(event.target.value)}
                  onKeyDown={(event) =>
                    handleInputSaveKeyDown(
                      event,
                      submitAgentSettings,
                      isSaving || !agentSettingsModel.trim() || (!agentKeyToEdit && !agentSettingsApiKey.trim()),
                    )
                  }
                  autoFocus
                  placeholder="gpt-4o-mini"
                  className="rounded-md border border-stone-300 px-3 py-2 font-normal outline-none focus:border-emerald-600"
                />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                API key
                <input
                  type="password"
                  value={agentSettingsApiKey}
                  onChange={(event) => setAgentSettingsApiKey(event.target.value)}
                  onKeyDown={(event) =>
                    handleInputSaveKeyDown(
                      event,
                      submitAgentSettings,
                      isSaving || !agentSettingsModel.trim() || (!agentKeyToEdit && !agentSettingsApiKey.trim()),
                    )
                  }
                  placeholder={
                    agentKeyToEdit
                      ? language === "ko"
                        ? "비워두면 기존 key 유지"
                        : "Leave blank to keep current key"
                      : language === "ko"
                        ? "새 sk-... key를 추가"
                        : "Add a new sk-... key"
                  }
                  className="rounded-md border border-stone-300 px-3 py-2 font-normal outline-none focus:border-emerald-600"
                  autoComplete="off"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={closeAgentSettingsModal}
                  disabled={isSaving}
                  className="rounded-md border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                >
                  {text.close}
                </button>
                <button
                  type="button"
                  onClick={submitAgentSettings}
                  disabled={isSaving || !agentSettingsModel.trim() || (!agentKeyToEdit && !agentSettingsApiKey.trim())}
                  className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
                >
                  {agentKeyToEdit ? text.save : language === "ko" ? "Key 추가" : "Add key"}
                </button>
              </div>
            </div>
          </section>
        </div>,
        document.body,
      )}
      {typeof document !== "undefined" && isGoalModalOpen && createPortal(
        <div className="fixed inset-0 z-[120] bg-stone-950/40 backdrop-blur-sm">
          <section className="md-dialog fixed left-1/2 top-1/2 w-[calc(100dvw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-lg border border-stone-300 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">{text.addGoal}</h2>
              <button
                type="button"
                aria-label="Close add goal"
                onClick={() => setIsGoalModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100"
              >
                <CloseIcon />
              </button>
            </div>
            <div className="mt-4 grid gap-3">
              <label className="grid gap-1 text-sm font-medium">
                {text.goalName}
                <input
                  value={goalForm.title}
                  onChange={(event) => updateGoalTitleInput(event.target.value)}
                  onKeyDown={(event) => handleInputSaveKeyDown(event, addGoal, isSaving || !goalForm.title.trim() || !isGoalFormTargetValid(goalForm.target))}
                  autoFocus
                  className="rounded-md border border-stone-300 px-3 py-2 font-normal outline-none focus:border-emerald-600"
                  placeholder="Example: TOEIC 900"
                />
                {detectedGoalDate && (
                  <DatePhraseSticker
                    phrase={detectedGoalDate.phrase}
                    date={detectedGoalDate.iso}
                    label={text.deadline}
                    onClear={() => {
                      setDetectedGoalDate(null);
                      setGoalForm((form) => ({ ...form, title: removeParsedDatePhrase(form.title, detectedGoalDate), deadline: "" }));
                    }}
                  />
                )}
              </label>
              <label className="grid gap-1 text-sm font-medium">
                {text.goalMemo}
                <textarea
                  value={goalForm.memo}
                  onChange={(event) => setGoalForm((form) => ({ ...form, memo: event.target.value }))}
                  onKeyDown={(event) => handleInputSaveKeyDown(event, addGoal, isSaving || !goalForm.title.trim() || !isGoalFormTargetValid(goalForm.target))}
                  className="min-h-20 resize-y rounded-md border border-stone-300 px-3 py-2 font-normal outline-none focus:border-emerald-600"
                  placeholder="Describe the final goal or why it matters."
                />
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,96px)]">
                <label className="grid min-w-0 gap-1 text-sm font-medium">
                  {text.target}
                  <input
                    type="number"
                    value={goalForm.target}
                    onChange={(event) => setGoalForm((form) => ({ ...form, target: event.target.value }))}
                    onKeyDown={(event) => handleInputSaveKeyDown(event, addGoal, isSaving || !goalForm.title.trim() || !isGoalFormTargetValid(goalForm.target))}
                    className="min-w-0 rounded-md border border-stone-300 px-3 py-2 font-normal outline-none focus:border-emerald-600"
                  />
                </label>
                <label className="grid min-w-0 gap-1 text-sm font-medium">
                  {text.unit}
                  <input
                    value={goalForm.unit}
                    onChange={(event) => setGoalForm((form) => ({ ...form, unit: event.target.value }))}
                    onKeyDown={(event) => handleInputSaveKeyDown(event, addGoal, isSaving || !goalForm.title.trim() || !isGoalFormTargetValid(goalForm.target))}
                    className="min-w-0 rounded-md border border-stone-300 px-3 py-2 font-normal outline-none focus:border-emerald-600"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-medium">
                  {text.start}
                  <input
                    type="date"
                    value={goalForm.startDate}
                    onChange={(event) => setGoalForm((form) => ({ ...form, startDate: event.target.value }))}
                    onKeyDown={(event) => handleInputSaveKeyDown(event, addGoal, isSaving || !goalForm.title.trim() || !isGoalFormTargetValid(goalForm.target))}
                    className="rounded-md border border-stone-300 px-3 py-2 font-normal outline-none focus:border-emerald-600"
                  />
                </label>
                <label className="grid gap-1 text-sm font-medium">
                  {text.deadline}
                  <input
                    type="date"
                    value={goalForm.deadline}
                    onChange={(event) => setGoalForm((form) => ({ ...form, deadline: event.target.value }))}
                    onKeyDown={(event) => handleInputSaveKeyDown(event, addGoal, isSaving || !goalForm.title.trim() || !isGoalFormTargetValid(goalForm.target))}
                    className="rounded-md border border-stone-300 px-3 py-2 font-normal outline-none focus:border-emerald-600"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsGoalModalOpen(false)}
                  disabled={isSaving}
                  className="rounded-md border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                >
                  {text.close}
                </button>
                <button
                  type="button"
                  onClick={addGoal}
                  disabled={isSaving || !goalForm.title.trim() || !isGoalFormTargetValid(goalForm.target)}
                  className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
                >
                  {text.add}
                </button>
              </div>
            </div>
          </section>
        </div>,
        document.body,
      )}
      {typeof document !== "undefined" && isTodoModalOpen && createPortal(
        <div className="fixed inset-0 z-[120] bg-stone-950/40 backdrop-blur-sm">
          <section className="md-dialog fixed left-1/2 top-1/2 w-[calc(100dvw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg border border-stone-300 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">{text.addTodo}</h2>
              <button
                type="button"
                aria-label="Close add task"
                onClick={() => setIsTodoModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100"
              >
                <CloseIcon />
              </button>
            </div>
            <div className="mt-4 grid gap-3">
              <label className="grid gap-1 text-sm font-medium">
                {text.todo}
                <input
                  value={todoTitle}
                  onChange={(event) => updateTodoTitleInput(event.target.value)}
                  onKeyDown={(event) => handleInputSaveKeyDown(event, addTodoItem, isSaving || !todoTitle.trim() || !todoTargetDate.trim())}
                  autoFocus
                  className="rounded-md border border-stone-300 px-3 py-2 font-normal outline-none focus:border-emerald-600"
                  placeholder="Write a task"
                />
                {detectedTodoDate && (
                  <DatePhraseSticker
                    phrase={detectedTodoDate.phrase}
                    date={detectedTodoDate.iso}
                    label={text.targetDate}
                    onClear={() => {
                      setDetectedTodoDate(null);
                      setTodoTitle((title) => removeParsedDatePhrase(title, detectedTodoDate));
                      setTodoTargetDate(toDateInputValue());
                    }}
                  />
                )}
              </label>
              <label className="grid gap-1 text-sm font-medium">
                {text.targetDate}
                <input
                  type="date"
                  value={todoTargetDate}
                  onChange={(event) => setTodoTargetDate(event.target.value)}
                  onKeyDown={(event) => handleInputSaveKeyDown(event, addTodoItem, isSaving || !todoTitle.trim() || !todoTargetDate.trim())}
                  className="rounded-md border border-stone-300 px-3 py-2 font-normal outline-none focus:border-emerald-600"
                />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                {text.category}
                <input
                  value={todoCategory}
                  onChange={(event) => setTodoCategory(event.target.value)}
                  onKeyDown={(event) => handleInputSaveKeyDown(event, addTodoItem, isSaving || !todoTitle.trim() || !todoTargetDate.trim())}
                  className="rounded-md border border-stone-300 px-3 py-2 font-normal outline-none focus:border-emerald-600"
                  placeholder={text.category}
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsTodoModalOpen(false)}
                  disabled={isSaving}
                  className="rounded-md border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
                >
                  {text.close}
                </button>
                <button
                  type="button"
                  onClick={addTodoItem}
                  disabled={isSaving || !todoTitle.trim() || !todoTargetDate.trim()}
                  className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
                >
                  {text.add}
                </button>
              </div>
            </div>
          </section>
        </div>,
        document.body,
      )}
      {typeof document !== "undefined" && selectedCalendarTodo && createPortal(
        <TodoCalendarDetailModal
          todo={selectedCalendarTodo}
          language={language}
          text={text}
          isSaving={isSaving}
          isEditing={editingTodoId === selectedCalendarTodo.id}
          editingTitle={editingTodoTitle}
          editingTargetDate={editingTodoTargetDate}
          editingCategory={editingTodoCategory}
          onEditingTitleChange={setEditingTodoTitle}
          onEditingTargetDateChange={setEditingTodoTargetDate}
          onEditingCategoryChange={setEditingTodoCategory}
          onClose={() => {
            cancelEditingTodo();
            setSelectedCalendarTodoId(null);
          }}
          onEdit={() => startEditingTodo(selectedCalendarTodo)}
          onSaveEdit={() => saveTodoTitle(selectedCalendarTodo)}
          onCancelEdit={cancelEditingTodo}
          onCheck={() => toggleTodoCompleted(selectedCalendarTodo)}
          onArchive={() => void archiveTodoItem(selectedCalendarTodo.id)}
          onDelete={() => {
            cancelEditingTodo();
            setSelectedCalendarTodoId(null);
            setTodoToDelete(selectedCalendarTodo);
          }}
        />,
        document.body,
      )}
      {typeof document !== "undefined" && todoToDelete && createPortal(
        <div className="fixed inset-0 z-[120] bg-stone-950/40 backdrop-blur-sm">
          <section className="md-dialog fixed left-1/2 top-1/2 w-[calc(100dvw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg border border-stone-300 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">{text.delete}?</h2>
              <button
                type="button"
                aria-label="Close delete task"
                onClick={() => setTodoToDelete(null)}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100"
              >
                <CloseIcon />
              </button>
            </div>
            <div className="mt-4 whitespace-pre-wrap break-words rounded-md bg-stone-100 p-3 text-sm text-stone-800">
              {todoToDelete.title}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTodoToDelete(null)}
                disabled={isSaving}
                className="rounded-md border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
              >
                {text.cancel}
              </button>
              <button
                type="button"
                onClick={() => deleteTodoItem(todoToDelete.id)}
                disabled={isSaving}
                className="rounded-md bg-red-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-800 disabled:cursor-wait disabled:opacity-60"
              >
                {text.delete}
              </button>
            </div>
          </section>
        </div>,
        document.body,
      )}
      {typeof document !== "undefined" && agentKeyToDelete && canManageAgentSettings && createPortal(
        <div className="fixed inset-0 z-[120] bg-stone-950/40 backdrop-blur-sm">
          <section className="md-dialog fixed left-1/2 top-1/2 w-[calc(100dvw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg border border-stone-300 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">
                {language === "ko" ? "LLM key 삭제" : "Delete LLM key"}
              </h2>
              <button
                type="button"
                aria-label="Close delete LLM key"
                onClick={() => setAgentKeyToDelete(null)}
                disabled={isSaving}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
              >
                <CloseIcon />
              </button>
            </div>
            <div className="mt-4 grid gap-1 rounded-md bg-stone-100 p-3 text-sm text-stone-800">
              <div className="font-semibold text-stone-900">{agentKeyToDelete.llmModel}</div>
              <div className="font-mono text-xs text-stone-600">{agentKeyToDelete.apiKeyPreview}</div>
              <div className="text-xs text-stone-500">
                {language === "ko" ? "이 key를 삭제할까요?" : "Delete this key?"}
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAgentKeyToDelete(null)}
                disabled={isSaving}
                className="rounded-md border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
              >
                {text.cancel}
              </button>
              <button
                type="button"
                onClick={confirmDeleteAgentApiKey}
                disabled={isSaving}
                className="rounded-md bg-red-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-800 disabled:cursor-wait disabled:opacity-60"
              >
                {text.delete}
              </button>
            </div>
          </section>
        </div>,
        document.body,
      )}
      {typeof document !== "undefined" && isEmptyBinModalOpen && createPortal(
        <div className="fixed inset-0 z-[120] bg-stone-950/40 backdrop-blur-sm">
          <section className="md-dialog fixed left-1/2 top-1/2 w-[calc(100dvw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg border border-stone-300 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">{text.emptyBinTitle}</h2>
              <button
                type="button"
                aria-label="Close empty bin"
                onClick={() => setIsEmptyBinModalOpen(false)}
                disabled={isSaving}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
              >
                <CloseIcon />
              </button>
            </div>
            <div className="mt-4 rounded-md bg-stone-100 p-3 text-sm text-stone-800">
              {text.emptyBinConfirm(deletedItemCount)}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsEmptyBinModalOpen(false)}
                disabled={isSaving}
                className="rounded-md border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
              >
                {text.cancel}
              </button>
              <button
                type="button"
                onClick={emptyBin}
                disabled={isSaving || deletedItemCount === 0}
                className="rounded-md bg-red-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-800 disabled:cursor-wait disabled:opacity-60"
              >
                {text.emptyBin}
              </button>
            </div>
          </section>
        </div>,
        document.body,
      )}
      <nav
        data-swipe-ignore
        className="md-mobile-nav fixed inset-x-0 bottom-0 z-40 flex gap-0 overflow-x-hidden border-t border-stone-300 bg-white/95 px-1 pt-1 pb-[calc(0.25rem+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(28,25,23,0.12)] backdrop-blur sm:hidden"
      >
        {navItems.map((item) => (
          <button
            key={item.id}
            data-nav-item-id={item.id}
              aria-current={currentView === item.id ? "page" : undefined}
            type="button"
            onPointerDown={(event) => startNavItemDrag(event, item.id)}
            onPointerMove={moveNavItemDrag}
            onPointerUp={endNavItemDrag}
            onPointerCancel={endNavItemDrag}
            onClick={(event) => {
              if (suppressNextNavClick.current) {
                event.preventDefault();
                return;
              }
              navigateToView(item.id as TrackerView);
            }}
            className={`flex h-14 min-w-0 flex-1 touch-none flex-col items-center justify-center gap-0.5 rounded-md border px-1 text-[10px] font-semibold leading-none transition sm:h-10 sm:flex-row sm:gap-1.5 sm:rounded-full sm:px-2 sm:text-xs ${
              draggingNavItemId === item.id
                ? "scale-95 border-emerald-500 bg-emerald-100 text-emerald-900 opacity-70"
                : navItemDropTargetId === item.id
                  ? "border-emerald-500 bg-white text-emerald-800 shadow-sm"
                  : currentView === item.id
                    ? "soft-selected-control"
                    : "border-transparent text-stone-700 hover:bg-stone-100"
            }`}
          >
            <span className="md-nav-icon" aria-hidden="true">
              {item.id === "list" && <ListIcon />}
            {item.id === "todo" && <TodoIcon />}
            {item.id === "routine" && <RoutineIcon />}
            {item.id === "archive" && <ArchiveIcon />}
            {item.id === "bin" && <BinIcon />}
              </span>
            <span className="max-w-full truncate whitespace-nowrap sm:hidden">{item.shortLabel}</span>
            <span className="hidden max-w-full truncate whitespace-nowrap sm:inline">{item.label}</span>
            {item.count !== null && (
              <span
                className={`hidden h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] sm:inline-flex ${
                  currentView === item.id ? "soft-selected-count" : "bg-stone-100 text-stone-600"
                }`}
              >
                {item.count}
              </span>
            )}
          </button>
        ))}
      </nav>
    </main>
  );
}

function ArchiveGroup({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section data-screen-swipe-surface>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-stone-900">{title}</h3>
        <span className="text-xs font-medium text-stone-500">{count}</span>
      </div>
      {count === 0 ? (
        <p className="rounded-md border border-stone-200 bg-white px-3 py-3 text-sm text-stone-600">No items.</p>
      ) : (
        <div className="space-y-2">{children}</div>
      )}
    </section>
  );
}

function TodoCalendar({
  todos,
  month,
  language,
  text,
  isSaving,
  onMonthChange,
  onOpenTodo,
}: {
  todos: Todo[];
  month: string;
  language: AppLanguage;
  text: (typeof UI_TEXT)[AppLanguage];
  isSaving: boolean;
  onMonthChange: (month: string) => void;
  onOpenTodo: (todo: Todo) => void;
}) {
  const calendarDates = getCalendarDates(month);
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const expandedDateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const todosByDate = useMemo(() => {
    const groups = new Map<string, Array<Todo & { targetDate: string }>>();
    todos.forEach((todo) => {
      if (!hasTodoTargetDate(todo)) return;
      groups.set(todo.targetDate, [...(groups.get(todo.targetDate) ?? []), todo]);
    });
    return groups;
  }, [todos]);

  useEffect(() => {
    return () => {
      if (expandedDateTimer.current) clearTimeout(expandedDateTimer.current);
    };
  }, []);

  function temporarilyExpandDate(date: string) {
    if (expandedDateTimer.current) clearTimeout(expandedDateTimer.current);
    setExpandedDate(date);
    expandedDateTimer.current = setTimeout(() => {
      setExpandedDate(null);
      expandedDateTimer.current = null;
    }, 5000);
  }

  return (
    <section className="grid min-w-0 gap-1 rounded-md border border-stone-200 bg-white p-1 sm:p-1.5">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1">
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label={language === "ko" ? "이전 년도" : "Previous year"}
            title={language === "ko" ? "이전 년도" : "Previous year"}
            onClick={() => onMonthChange(addMonthsToMonthValue(month, -12))}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100 [&_svg]:h-3.5 [&_svg]:w-3.5"
          >
            <ChevronsLeftIcon />
          </button>
          <button
            type="button"
            aria-label={language === "ko" ? "이전 달" : "Previous month"}
            title={language === "ko" ? "이전 달" : "Previous month"}
            onClick={() => onMonthChange(addMonthsToMonthValue(month, -1))}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100 [&_svg]:h-3.5 [&_svg]:w-3.5"
          >
            <ChevronLeftIcon />
          </button>
        </div>
        <div className="min-w-0 text-center text-sm font-semibold text-stone-900">
          {formatCalendarMonth(month, language)}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label={language === "ko" ? "다음 달" : "Next month"}
            title={language === "ko" ? "다음 달" : "Next month"}
            onClick={() => onMonthChange(addMonthsToMonthValue(month, 1))}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100 [&_svg]:h-3.5 [&_svg]:w-3.5"
          >
            <ChevronRightIcon />
          </button>
          <button
            type="button"
            aria-label={language === "ko" ? "다음 년도" : "Next year"}
            title={language === "ko" ? "다음 년도" : "Next year"}
            onClick={() => onMonthChange(addMonthsToMonthValue(month, 12))}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-100 [&_svg]:h-3.5 [&_svg]:w-3.5"
          >
            <ChevronsRightIcon />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[11px] font-semibold text-stone-500">
        {(language === "ko" ? ["일", "월", "화", "수", "목", "금", "토"] : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]).map(
          (day) => (
            <div key={day}>{day}</div>
          ),
        )}
      </div>
      <div className="grid min-w-0 grid-cols-7 gap-0 overflow-hidden rounded-sm border-l border-t border-stone-200">
        {calendarDates.map((date) => {
          const dayTodos = todosByDate.get(date.iso) ?? [];
          const isExpanded = expandedDate === date.iso;
          const visibleDayTodos = isExpanded ? dayTodos : dayTodos.slice(0, 3);
          return (
            <div
              key={date.iso}
              className={`grid min-h-24 min-w-0 content-start gap-px border-b border-r p-0.5 text-left transition-[min-height] duration-200 ${
                isExpanded ? "min-h-40" : ""
              } ${
                date.isToday
                  ? "border-stone-200 bg-emerald-50 ring-1 ring-inset ring-emerald-500"
                  : date.isCurrentMonth
                    ? "border-stone-200 bg-white"
                    : "todo-calendar-outside-month border-stone-100 bg-stone-50/70 text-stone-400"
              }`}
            >
              <div
                className={`text-[10px] font-semibold ${
                  date.isCurrentMonth ? "text-stone-700" : "todo-calendar-outside-month-date text-stone-400"
                }`}
              >
                {date.day}
              </div>
              <div className="grid min-w-0 gap-px">
                {visibleDayTodos.map((todo) => {
                  const timingState = getTodoTargetTimingState(todo.targetDate);
                  return (
                    <button
                      key={todo.id}
                      type="button"
                      title={todo.title}
                      aria-pressed={todo.completed}
                      onClick={() => onOpenTodo(todo)}
                      disabled={isSaving}
                      style={{ fontSize: "11px", lineHeight: "1.15" }}
                      className={`todo-calendar-task-chip ${
                        todo.completed ? "todo-calendar-task-chip-completed" : "todo-calendar-task-chip-active"
                      } min-w-0 rounded-sm border px-px py-0 text-left font-semibold transition disabled:cursor-wait disabled:opacity-60 ${
                        todo.completed
                          ? "border-stone-200 bg-stone-100 text-stone-500 line-through"
                          : timingState === "past" || timingState === "today"
                            ? "border-red-200 bg-red-50 text-red-800 hover:bg-red-100"
                            : "border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                      }`}
                    >
                      <span
                        className="todo-calendar-task-title block overflow-hidden whitespace-pre-wrap break-words"
                        style={{ fontSize: "11px", lineHeight: "1.15" }}
                      >
                        {formatTodoCalendarTitle(todo.title)}
                      </span>
                    </button>
                  );
                })}
                {!isExpanded && dayTodos.length > 3 && (
                  <button
                    type="button"
                    onClick={() => temporarilyExpandDate(date.iso)}
                    style={{ fontSize: "11px", lineHeight: "1.15" }}
                    className="todo-calendar-task-chip rounded-sm border border-stone-200 bg-stone-50 px-px py-0 text-left font-semibold text-stone-500 hover:bg-stone-100"
                  >
                    +{dayTodos.length - 3}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {todos.every((todo) => !todo.targetDate || todo.targetDate.slice(0, 7) !== month) && (
        <div className="rounded-md bg-stone-100 px-3 py-3 text-sm text-stone-600">{text.noTodosForDate}</div>
      )}
    </section>
  );
}

function TodoCalendarDetailModal({
  todo,
  language,
  text,
  isSaving,
  isEditing,
  editingTitle,
  editingTargetDate,
  editingCategory,
  onEditingTitleChange,
  onEditingTargetDateChange,
  onEditingCategoryChange,
  onClose,
  onEdit,
  onSaveEdit,
  onCancelEdit,
  onCheck,
  onArchive,
  onDelete,
}: {
  todo: Todo;
  language: AppLanguage;
  text: (typeof UI_TEXT)[AppLanguage];
  isSaving: boolean;
  isEditing: boolean;
  editingTitle: string;
  editingTargetDate: string;
  editingCategory: string;
  onEditingTitleChange: (title: string) => void;
  onEditingTargetDateChange: (date: string) => void;
  onEditingCategoryChange: (category: string) => void;
  onClose: () => void;
  onEdit: () => void;
  onSaveEdit: () => void;
  onCancelEdit: () => void;
  onCheck: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const targetDate = todo.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(todo.targetDate) ? todo.targetDate : "";
  const remainingText = targetDate ? getTodoTargetTiming(targetDate, language) : text.notSet;
  const targetTimingState = getTodoTargetTimingState(targetDate);
  const canSaveEdit = Boolean(editingTitle.trim() && editingTargetDate.trim());
  const handleEditKeyDown = (event: ReactKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (isSaving || !canSaveEdit) return;
    onSaveEdit();
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-stone-950/40 px-4 backdrop-blur-sm"
      onPointerDown={onClose}
    >
      <section
        data-swipe-ignore
        onPointerDown={(event) => event.stopPropagation()}
        className="relative grid w-full max-w-lg grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2 overflow-visible rounded-md border border-stone-300 bg-white p-3 text-stone-950 shadow-xl sm:gap-3"
      >
        <button
          type="button"
          aria-pressed={todo.completed}
          aria-label={todo.completed ? `Mark ${todo.title} incomplete` : `Complete ${todo.title}`}
          onClick={onCheck}
          disabled={isSaving || isEditing}
          className={`relative mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition disabled:cursor-wait disabled:opacity-50 ${
            todo.completed
              ? "border-transparent bg-stone-400 text-white"
              : "border-stone-300 bg-white text-stone-300 hover:border-stone-500 hover:text-stone-500"
          }`}
        >
          <CheckIcon />
        </button>

        <div className="relative min-w-0" onDoubleClick={isEditing ? undefined : onEdit}>
          {isEditing ? (
            <div className="grid min-w-0 gap-1">
              <textarea
                value={editingTitle}
                onChange={(event) => {
                  const parsed = parseKoreanDatePhrase(event.target.value);
                  onEditingTitleChange(event.target.value);
                  if (parsed) onEditingTargetDateChange(parsed.iso);
                }}
                onKeyDown={handleEditKeyDown}
                autoFocus
                rows={3}
                className="editing-text-field min-h-20 min-w-0 resize-y rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm font-medium text-stone-900 outline-none focus:border-emerald-600"
                aria-label={`Edit ${todo.title}`}
              />
              <div className="grid min-w-0 grid-cols-[minmax(7.5rem,auto)_minmax(0,1fr)] items-center gap-1 text-xs text-stone-500">
                <input
                  type="date"
                  value={editingTargetDate}
                  onChange={(event) => onEditingTargetDateChange(event.target.value)}
                  onKeyDown={handleEditKeyDown}
                  className="editing-text-field h-7 min-w-0 rounded-md border border-stone-300 bg-white px-1.5 text-xs text-stone-700 outline-none focus:border-emerald-600"
                  aria-label={`Edit target date for ${todo.title}`}
                />
                <input
                  value={editingCategory}
                  onChange={(event) => onEditingCategoryChange(event.target.value)}
                  onKeyDown={handleEditKeyDown}
                  className="editing-text-field h-7 min-w-0 rounded-md border border-stone-300 bg-white px-2 text-xs font-normal text-stone-700 outline-none focus:border-emerald-600"
                  aria-label={`Edit category for ${todo.title}`}
                  placeholder={text.category}
                />
              </div>
            </div>
          ) : (
            <>
              <div
                className={`whitespace-pre-wrap break-words text-sm font-medium ${
                  todo.completed ? "text-stone-500 line-through" : "text-stone-900"
                }`}
              >
                {todo.title}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-stone-500">
                {todo.category.trim() && (
                  <span className="todo-category-chip rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 font-medium text-stone-700">
                    {todo.category.trim()}
                  </span>
                )}
                {targetDate ? (
                  <span className={todo.completed ? "line-through" : ""}>
                    {text.target}: {targetDate}
                  </span>
                ) : (
                  <span>{getTodoTargetStatus(todo.targetDate, language)}</span>
                )}
                <span
                  className={
                    !todo.completed && (targetTimingState === "past" || targetTimingState === "today")
                      ? "font-semibold text-red-700"
                      : ""
                  }
                >
                  {text.remainingDays}: {remainingText}
                </span>
                <span className={`font-semibold ${todo.completed ? "text-emerald-700" : "text-stone-600"}`}>
                  {todo.completed ? text.completed : text.notCompleted}
                </span>
              </div>
            </>
          )}
        </div>

        <div className="flex shrink-0 flex-col gap-1">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close task detail"
            title={text.close}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
          >
            <CloseIcon />
          </button>
          {isEditing ? (
            <>
              <button
                type="button"
                onClick={onSaveEdit}
                disabled={isSaving || !canSaveEdit}
                aria-label={text.saveTitle}
                title={text.saveTitle}
                className="flex h-8 w-8 items-center justify-center rounded-md bg-emerald-700 text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
              >
                <CheckIcon />
              </button>
              <button
                type="button"
                onClick={onCancelEdit}
                disabled={isSaving}
                aria-label={text.cancel}
                title={text.cancel}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
              >
                <CloseIcon />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onEdit}
              disabled={isSaving}
              aria-label={text.edit}
              title={text.edit}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
            >
              <EditIcon />
            </button>
          )}
          <button
            type="button"
            onClick={onArchive}
            disabled={isSaving}
            aria-label={language === "ko" ? "저장소로 보내기" : "Archive"}
            title={language === "ko" ? "저장소로 보내기" : "Archive"}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 disabled:cursor-wait disabled:opacity-60"
          >
            <ArchiveIcon />
          </button>
          <button
            type="button"
            onClick={onDelete}
            disabled={isSaving}
            aria-label={text.delete}
            title={text.delete}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-red-200 bg-white text-red-700 hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
          >
            <BinIcon />
          </button>
        </div>
      </section>
    </div>
  );
}

function StoredItemCard({
  title,
  meta,
  detail,
  isSaving,
  onRestore,
  onDelete,
  restoreLabel = "Restore",
  deleteLabel,
}: {
  title: string;
  meta: string;
  detail: string;
  isSaving: boolean;
  onRestore: () => void;
  onDelete?: () => void;
  restoreLabel?: string;
  deleteLabel?: string;
}) {
  return (
    <div data-screen-swipe-surface className="rounded-md border border-stone-200 bg-white p-3">
      <div className="whitespace-pre-wrap break-words font-medium">{title}</div>
      <div className="mt-1 text-xs text-stone-600">{meta}</div>
      <div className="mt-1 text-xs text-stone-600">{detail}</div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onRestore}
          disabled={isSaving}
          className="rounded-md border border-emerald-200 px-3 py-2 text-sm font-medium text-emerald-700 hover:bg-emerald-50 disabled:cursor-wait disabled:opacity-60"
        >
          {restoreLabel}
        </button>
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            disabled={isSaving}
            className="rounded-md border border-red-200 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
          >
            {deleteLabel ?? "Delete"}
          </button>
        )}
      </div>
    </div>
  );
}

function DatePhraseSticker({
  phrase,
  date,
  label,
  onClear,
}: {
  phrase: string;
  date: string;
  label: string;
  onClear: () => void;
}) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2">
      <span className="inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">
        <span className="max-w-[9rem] truncate">{phrase}</span>
        <span className="text-emerald-700">{label}: {date}</span>
      </span>
      <button
        type="button"
        onClick={onClear}
        aria-label={`Clear ${phrase}`}
        title="Clear detected date"
        className="flex h-7 w-7 items-center justify-center rounded-md border border-stone-300 text-xs font-bold text-stone-700 hover:bg-stone-100"
      >
        x
      </button>
    </div>
  );
}

function LoadingScreen({ isDarkMode }: { isDarkMode: boolean }) {
  return (
    <main
      className={`md-loading-screen relative min-h-[100dvh] overflow-hidden bg-[#f6f7f4] text-stone-950 ${
        isDarkMode ? "app-dark" : ""
      }`}
      aria-busy="true"
      aria-live="polite"
    >
      <span className="loading-icon-frame absolute left-1/2 top-1/2 h-20 w-20 -translate-x-1/2 -translate-y-1/2 sm:h-24 sm:w-24">
        <span className="block h-full w-full overflow-hidden rounded-md">
          <Image
            src={appIcon}
            alt="BoostMaster"
            className="h-full w-full object-cover"
            preload
          />
        </span>
      </span>
      <div className="absolute left-1/2 top-[calc(50%+3.25rem)] flex -translate-x-1/2 flex-col items-center gap-3 sm:top-[calc(50%+3.75rem)]">
        <div
          className="loading-gauge-track h-1.5 w-20 overflow-hidden rounded-full sm:w-24"
          role="progressbar"
          aria-label="Loading data"
        >
          <div className="loading-gauge-fill h-full w-2/5 rounded-full" />
        </div>
        <p className="loading-gauge-label text-xs font-medium">Data loading...</p>
      </div>
    </main>
  );
}

function AdminStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-md border border-stone-200 bg-stone-50 px-2 py-2 text-center">
      <div className="truncate text-[11px] font-medium text-stone-500">{label}</div>
      <div className="mt-1 text-lg font-semibold text-stone-900">{value}</div>
    </div>
  );
}

function AdminUserField({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="grid min-w-0 grid-cols-[3.8rem_minmax(0,1fr)] items-center gap-2">
      <span className="shrink-0 rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-[10px] font-bold text-stone-500">
        {label}
      </span>
      <span className={`min-w-0 truncate text-stone-600 ${mono ? "font-mono" : ""}`}>{value}</span>
    </div>
  );
}

function ShieldIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function BinIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M6 6l1 14h10l1-14" />
      <path d="M10 11v5" />
      <path d="M14 11v5" />
    </svg>
  );
}

function ArchiveIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="M3 4h18v5H3z" />
      <path d="M5 9v11h14V9" />
      <path d="M10 13h4" />
    </svg>
  );
}

function EditIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function isGoalFormTargetValid(target: string) {
  return Number.isFinite(Number(target));
}

function isNumberInputValueValid(value: string) {
  return value.trim() !== "" && Number.isFinite(Number(value));
}

function CheckIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function MoreIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="M12 12h.01" />
      <path d="M19 12h.01" />
      <path d="M5 12h.01" />
    </svg>
  );
}

function BackToListIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="M8 6h12" />
      <path d="M8 12h12" />
      <path d="M8 18h12" />
      <path d="M3 6h.01" />
      <path d="M3 12h.01" />
      <path d="M3 18h.01" />
      <path d="m5 3-3 3 3 3" />
    </svg>
  );
}

function UserIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="M20 21a8 8 0 0 0-16 0" />
      <circle cx="12" cy="8" r="4" />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="M16 21a6 6 0 0 0-12 0" />
      <circle cx="10" cy="8" r="4" />
      <path d="M22 21a5 5 0 0 0-6-4.9" />
      <path d="M16 4.2a4 4 0 0 1 0 7.6" />
    </svg>
  );
}

function LoginScreen({
  loginId,
  password,
  displayName,
  mode,
  language,
  error,
  isSaving,
  onLoginIdChange,
  onPasswordChange,
  onDisplayNameChange,
  onModeChange,
  onSubmit,
  onSignup,
}: {
  loginId: string;
  password: string;
  displayName: string;
  mode: "login" | "signup";
  language: AppLanguage;
  error: string;
  isSaving: boolean;
  onLoginIdChange: (loginId: string) => void;
  onPasswordChange: (password: string) => void;
  onDisplayNameChange: (displayName: string) => void;
  onModeChange: (mode: "login" | "signup") => void;
  onSubmit: () => void;
  onSignup: () => void;
}) {
  const primaryAction = mode === "login" ? onSubmit : onSignup;
  const isKorean = language === "ko";
  const handleLoginKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (isSaving || !loginId.trim() || !password) return;
    primaryAction();
  };

  return (
    <main className="login-screen flex min-h-screen items-center justify-center bg-[#eef4ee] px-3 py-8 text-stone-950">
      <section className="md-login-card w-full max-w-md overflow-hidden rounded-lg border border-stone-300 bg-white shadow-lg">
        <div className="border-b border-stone-200 bg-[#f7faf6] px-5 py-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-emerald-700">BoostMaster</p>
              <h1 className="mt-2 text-2xl font-semibold text-stone-950">
                {mode === "login" ? (isKorean ? "로그인" : "Login") : isKorean ? "회원가입" : "Sign up"}
              </h1>
            </div>
            <AppInstallButton language={language} />
          </div>
        </div>
        <div className="grid gap-4 p-5">
          <div className="grid grid-cols-2 rounded-md border border-stone-300 bg-stone-100 p-1">
            <button
              type="button"
              onClick={() => onModeChange("login")}
              className={`rounded px-3 py-2 text-sm font-semibold transition ${
                mode === "login" ? "bg-white text-stone-950 shadow-sm" : "text-stone-600 hover:text-stone-950"
              }`}
            >
              {isKorean ? "로그인" : "Login"}
            </button>
            <button
              type="button"
              onClick={() => onModeChange("signup")}
              className={`rounded px-3 py-2 text-sm font-semibold transition ${
                mode === "signup" ? "bg-white text-stone-950 shadow-sm" : "text-stone-600 hover:text-stone-950"
              }`}
            >
              {isKorean ? "가입" : "Sign up"}
            </button>
          </div>

          <div className="grid gap-2">
            <button
              type="button"
              disabled
              className="flex h-11 cursor-not-allowed items-center justify-center gap-2 rounded-md border border-[#f2d23b] bg-[#fee500] px-4 text-sm font-bold text-[#191600] opacity-70"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#191600] text-[10px] font-black text-[#fee500]">
                K
              </span>
              {isKorean ? "카카오로 계속하기 (준비중)" : "Continue with Kakao (Coming soon)"}
            </button>
            <a
              href="/api/auth/google"
              className="flex h-11 items-center justify-center gap-2 rounded-md border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800 transition hover:bg-stone-100"
            >
              <GoogleLogoIcon />
              {isKorean ? "Google로 계속하기" : "Continue with Google"}
            </a>
          </div>

          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-xs font-semibold uppercase text-stone-400">
            <span className="h-px bg-stone-200" />
            <span>{isKorean ? "또는 ID로" : "or with ID"}</span>
            <span className="h-px bg-stone-200" />
          </div>

          <label className="grid gap-1 text-sm font-medium">
            {isKorean ? "로그인 ID" : "Login ID"}
            <input
              value={loginId}
              onChange={(event) => onLoginIdChange(event.target.value)}
              onKeyDown={handleLoginKeyDown}
              autoFocus
              autoCapitalize="none"
              autoComplete="username"
              className="rounded-md border border-stone-300 px-3 py-2.5 font-normal outline-none focus:border-emerald-600"
              placeholder={isKorean ? "E-mail 주소" : "E-mail address"}
            />
          </label>
          {mode === "signup" && (
            <label className="grid gap-1 text-sm font-medium">
              {isKorean ? "닉네임" : "Nickname"}
              <input
                value={displayName}
                onChange={(event) => onDisplayNameChange(event.target.value)}
                onKeyDown={handleLoginKeyDown}
                autoComplete="nickname"
                className="rounded-md border border-stone-300 px-3 py-2.5 font-normal outline-none focus:border-emerald-600"
                placeholder={isKorean ? "앱에서 표시할 이름" : "Display name"}
                maxLength={30}
              />
            </label>
          )}
          <label className="grid gap-1 text-sm font-medium">
            {isKorean ? "비밀번호" : "Password"}
            <input
              type="password"
              value={password}
              onChange={(event) => onPasswordChange(event.target.value)}
              onKeyDown={handleLoginKeyDown}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              className="rounded-md border border-stone-300 px-3 py-2.5 font-normal outline-none focus:border-emerald-600"
              placeholder={isKorean ? "8자 이상" : "At least 8 characters"}
            />
          </label>
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}
          <button
            type="button"
            onClick={primaryAction}
            disabled={isSaving || !loginId.trim() || !password}
            className="h-11 rounded-md bg-emerald-700 px-4 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
          >
            {isSaving
              ? isKorean
                ? "처리 중..."
                : "Working..."
              : mode === "login"
                ? isKorean
                  ? "로그인"
                  : "Login"
                : isKorean
                  ? "가입하기"
                  : "Create account"}
          </button>
        </div>
      </section>
    </main>
  );
}

function GoogleLogoIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0">
      <path
        fill="#4285f4"
        d="M21.6 12.23c0-.74-.07-1.45-.19-2.12H12v4.01h5.38a4.6 4.6 0 0 1-1.99 3.02v2.51h3.23c1.89-1.74 2.98-4.3 2.98-7.42Z"
      />
      <path
        fill="#34a853"
        d="M12 22c2.7 0 4.96-.9 6.62-2.35l-3.23-2.51c-.9.6-2.04.95-3.39.95-2.6 0-4.8-1.76-5.59-4.12H3.08v2.59A10 10 0 0 0 12 22Z"
      />
      <path
        fill="#fbbc05"
        d="M6.41 13.97A6 6 0 0 1 6.1 12c0-.68.11-1.34.31-1.97V7.44H3.08A10 10 0 0 0 2 12c0 1.61.39 3.13 1.08 4.56l3.33-2.59Z"
      />
      <path
        fill="#ea4335"
        d="M12 5.91c1.47 0 2.78.5 3.82 1.49l2.87-2.87C16.96 2.91 14.7 2 12 2a10 10 0 0 0-8.92 5.44l3.33 2.59C7.2 7.67 9.4 5.91 12 5.91Z"
      />
    </svg>
  );
}

function ArrowUpIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="m18 15-6-6-6 6" />
    </svg>
  );
}

function ArrowDownIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function DisclosureChevronIcon({ isExpanded }: { isExpanded: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`h-4 w-4 shrink-0 transition-transform ${isExpanded ? "rotate-180" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function FocusRibbonIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5 shrink-0"
      fill={filled ? "currentColor" : "var(--focus-ribbon-card-background)"}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={filled ? 2 : 1.5}
    >
      <path d="M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-3.75L6 21V4.75Z" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeWidth="2"
    >
      <path d="M8 6h13" />
      <path d="M8 12h13" />
      <path d="M8 18h13" />
      <path d="M3 6h.01" />
      <path d="M3 12h.01" />
      <path d="M3 18h.01" />
    </svg>
  );
}

function TodoIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="M9 11l2 2 4-4" />
      <path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="M8 2v4" />
      <path d="M16 2v4" />
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M3 10h18" />
    </svg>
  );
}

function ChevronLeftIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

function ChevronsLeftIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="m11 17-5-5 5-5" />
      <path d="m18 17-5-5 5-5" />
    </svg>
  );
}

function ChevronRightIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

function ChevronsRightIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="m6 17 5-5-5-5" />
      <path d="m13 17 5-5-5-5" />
    </svg>
  );
}

function RoutineIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="M10 13a5 5 0 0 0 7.07 0l2.12-2.12a5 5 0 0 0-7.07-7.07L11 4.93" />
      <path d="M14 11a5 5 0 0 0-7.07 0L4.81 13.12a5 5 0 0 0 7.07 7.07L13 19.07" />
    </svg>
  );
}

function RobotIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="M12 6V3" />
      <path d="M9.5 3h5" />
      <rect x="4" y="7" width="16" height="12" rx="4" />
      <path d="M4 12H2" />
      <path d="M22 12h-2" />
      <path d="M9 12h.01" />
      <path d="M15 12h.01" />
      <path d="M9 16c1.7 1 4.3 1 6 0" />
      <path d="M7 21h10" />
      <path d="m18 4 1-1" />
      <path d="m20 6 1-1" />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <path d="M12 19v3" />
      <path d="M8 22h8" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeWidth="2"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}
