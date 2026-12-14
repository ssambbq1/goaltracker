import { requireLoginId } from "@/lib/auth";
import { getSupabaseServerClient } from "@/lib/supabase";
import { decodeScheduledMemo, encodeScheduledMemo, ScheduledRecordError, validateScheduledRecords } from "./scheduledRecords";
import { decodeCompletedMilestone, encodeCompletedMilestone, type MilestonePlan } from "./scheduledRecords";
import { sumGoalScores } from "./goalProgress";
import { validateMilestoneMove } from "./scheduledRecords";

export type ProgressEntry = {
  id: string;
  createdAt: number;
  value: number;
  memo: string;
  milestonePlan?: MilestonePlan;
};

export type Goal = {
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

export type NewGoalInput = {
  title: string;
  memo: string;
  target: number;
  unit: string;
  deadline: string;
  createdAt?: number;
};

export type NewEntryInput = {
  value: number;
  memo: string;
  createdAt?: number;
};

export type EntryPatchInput = Partial<NewEntryInput>;

const TODO_GOAL_MEMO = "__boostmaster_todo__";
const TODO_GOAL_MEMO_PREFIX = `${TODO_GOAL_MEMO}:`;
const TODO_GOAL_UNIT = "__todo__";
const ROUTINE_GOAL_UNIT = "__routine__";

function applyGoalPatch(
  goal: Goal,
  patch: Partial<Pick<Goal, "title" | "memo" | "target" | "unit" | "deadline" | "createdAt" | "focused">>,
) {
  return {
    ...goal,
    title: patch.title !== undefined && patch.title.trim() ? patch.title.trim() : goal.title,
    memo: patch.memo !== undefined ? patch.memo : goal.memo,
    target: sumGoalScores(goal.entries, goal.scheduledEntries),
    unit: patch.unit !== undefined && patch.unit.trim() ? patch.unit.trim() : goal.unit,
    deadline: patch.deadline !== undefined ? patch.deadline : goal.deadline,
    createdAt: patch.createdAt !== undefined && Number.isFinite(patch.createdAt) ? patch.createdAt : goal.createdAt,
    focused: patch.focused ?? goal.focused,
  };
}

function activeGoals(goals: Goal[]) {
  return goals.filter((goal) => goal.deletedAt === undefined && goal.archivedAt === undefined);
}

function deletedGoals(goals: Goal[]) {
  return goals
    .filter((goal) => goal.deletedAt !== undefined)
    .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
}

function archivedGoals(goals: Goal[]) {
  return goals
    .filter((goal) => goal.deletedAt === undefined && goal.archivedAt !== undefined)
    .sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0));
}

function isTodoGoalRow(goal: { memo: string; unit: string }) {
  return goal.unit === TODO_GOAL_UNIT && (goal.memo === TODO_GOAL_MEMO || goal.memo.startsWith(TODO_GOAL_MEMO_PREFIX));
}

async function readStoredGoals() {
  const loginId = await requireLoginId();
  const supabase = getSupabaseServerClient();
  const { data: goalRows, error: goalsError } = await supabase
    .from("goals")
    .select("*")
    .eq("user_id", loginId)
    .order("position", { ascending: true })
    .order("created_at_ms", { ascending: false });

  if (goalsError) throw goalsError;

  const visibleGoalRows = goalRows.filter((goal) => !isTodoGoalRow(goal) && goal.unit !== ROUTINE_GOAL_UNIT);
  if (!visibleGoalRows.length) return [];

  const goalIds = visibleGoalRows.map((goal) => goal.id);
  const { data: entryRows, error: entriesError } = await supabase
    .from("progress_entries")
    .select("*")
    .in("goal_id", goalIds)
    .order("created_at_ms", { ascending: true });

  if (entriesError) throw entriesError;

  const entriesByGoal = new Map<string, ProgressEntry[]>();
  for (const entry of entryRows ?? []) {
    const entries = entriesByGoal.get(entry.goal_id) ?? [];
    entries.push({
      id: entry.id,
      createdAt: entry.created_at_ms,
      value: entry.value,
      memo: entry.memo,
    });
    entriesByGoal.set(entry.goal_id, entries);
  }

  return visibleGoalRows.map((goal) => ({
    id: goal.id,
    title: goal.title,
    memo: goal.memo,
    target: sumGoalScores(entriesByGoal.get(goal.id) ?? []),
    unit: goal.unit,
    deadline: goal.deadline,
    createdAt: goal.created_at_ms,
    deletedAt: goal.deleted_at_ms ?? undefined,
    archivedAt: goal.archived_at_ms ?? undefined,
    focused: Boolean(goal.focused),
    entries: (entriesByGoal.get(goal.id) ?? []).filter((entry) => decodeScheduledMemo(entry.memo) === null).map((entry) => {
      const completed = decodeCompletedMilestone(entry.memo);
      return completed ? { ...entry, memo: completed.memo, milestonePlan: completed.plan } : entry;
    }),
    scheduledEntries: (entriesByGoal.get(goal.id) ?? []).flatMap((entry) => {
      const memo = decodeScheduledMemo(entry.memo);
      return memo === null ? [] : [{ ...entry, memo }];
    }),
  }));
}

export async function readGoals() {
  return activeGoals(await readStoredGoals());
}

export async function readDeletedGoals() {
  return deletedGoals(await readStoredGoals());
}

export async function readArchivedGoals() {
  return archivedGoals(await readStoredGoals());
}

export async function writeGoals(goals: Goal[]) {
  const loginId = await requireLoginId();
  const supabase = getSupabaseServerClient();
  const goalRows = goals.map((goal, index) => ({
    id: goal.id,
    user_id: loginId,
    title: goal.title,
    memo: goal.memo,
    target: sumGoalScores(goal.entries, goal.scheduledEntries),
    unit: goal.unit,
    deadline: goal.deadline,
    created_at_ms: goal.createdAt,
    deleted_at_ms: goal.deletedAt ?? null,
    archived_at_ms: goal.archivedAt ?? null,
    focused: goal.focused,
    position: index,
  }));
  const entryRows = goals.flatMap((goal) =>
    [...goal.entries.map((entry) => ({ ...entry, memo: entry.milestonePlan ? encodeCompletedMilestone(entry.memo, entry.milestonePlan) : entry.memo })), ...(goal.scheduledEntries ?? []).map((entry) => ({ ...entry, memo: encodeScheduledMemo(entry.memo) }))].map((entry) => ({
      id: entry.id,
      goal_id: goal.id,
      created_at_ms: entry.createdAt,
      value: entry.value,
      memo: entry.memo,
    })),
  );

  const { error: upsertGoalsError } = await supabase.from("goals").upsert(goalRows);
  if (upsertGoalsError) throw upsertGoalsError;

  const { data: ownedGoalRows, error: ownedGoalsError } = await supabase
    .from("goals")
    .select("id")
    .eq("user_id", loginId);
  if (ownedGoalsError) throw ownedGoalsError;

  const ownedGoalIds = (ownedGoalRows ?? []).map((goal) => goal.id);
  if (ownedGoalIds.length) {
    const { error: deleteEntriesError } = await supabase
      .from("progress_entries")
      .delete()
      .in("goal_id", ownedGoalIds);
    if (deleteEntriesError) throw deleteEntriesError;
  }

  if (entryRows.length) {
    const { error: upsertEntriesError } = await supabase.from("progress_entries").upsert(entryRows);
    if (upsertEntriesError) throw upsertEntriesError;
  }
}

export async function reorderGoals(goalIds: string[]) {
  const loginId = await requireLoginId();
  const supabase = getSupabaseServerClient();
  const active = await readGoals();
  const knownActiveIds = new Set(active.map((goal) => goal.id));
  const orderedIds = [
    ...goalIds.filter((goalId) => knownActiveIds.has(goalId)),
    ...active.map((goal) => goal.id).filter((goalId) => !goalIds.includes(goalId)),
  ];

  await Promise.all(
    orderedIds.map((goalId, index) =>
      supabase
        .from("goals")
        .update({ position: index })
        .eq("id", goalId)
        .eq("user_id", loginId)
        .is("deleted_at_ms", null)
        .is("archived_at_ms", null)
        .throwOnError(),
    ),
  );

  return readGoals();
}

function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function addGoal(input: NewGoalInput) {
  const loginId = await requireLoginId();
  const supabase = getSupabaseServerClient();
  const active = await readGoals();
  const goal: Goal = {
    id: makeId("goal"),
    title: input.title.trim(),
    memo: input.memo.trim(),
    target: 0,
    unit: input.unit.trim() || "units",
    deadline: input.deadline,
    createdAt: typeof input.createdAt === "number" && Number.isFinite(input.createdAt) ? input.createdAt : Date.now(),
    focused: false,
    entries: [],
  };

  const { error } = await supabase.from("goals").insert({
    id: goal.id,
    user_id: loginId,
    title: goal.title,
    memo: goal.memo,
    target: goal.target,
    unit: goal.unit,
    deadline: goal.deadline,
    created_at_ms: goal.createdAt,
    position: active.length ? -1 : 0,
  });

  if (error) throw error;
  return { goal, goals: await readGoals() };
}

export async function updateGoal(
  goalId: string,
  patch: Partial<Pick<Goal, "title" | "memo" | "target" | "unit" | "deadline" | "createdAt" | "focused">>,
) {
  const loginId = await requireLoginId();
  const goal = (await readStoredGoals()).find((item) => item.id === goalId);
  if (!goal) return readGoals();

  const nextGoal = applyGoalPatch(goal, patch);
  const supabase = getSupabaseServerClient();
  const { error } = await supabase
    .from("goals")
    .update({
      title: nextGoal.title,
      memo: nextGoal.memo,
      target: nextGoal.target,
      unit: nextGoal.unit,
      deadline: nextGoal.deadline,
      created_at_ms: nextGoal.createdAt,
      focused: nextGoal.focused,
    })
    .eq("id", goalId)
    .eq("user_id", loginId);

  if (error) throw error;
  return readGoals();
}

export async function deleteGoal(goalId: string) {
  const loginId = await requireLoginId();
  const supabase = getSupabaseServerClient();
  const { error } = await supabase
    .from("goals")
    .update({ deleted_at_ms: Date.now(), archived_at_ms: null })
    .eq("id", goalId)
    .eq("user_id", loginId)
    .is("deleted_at_ms", null);

  if (error) throw error;
  const goals = await readStoredGoals();
  return { goals: activeGoals(goals), deletedGoals: deletedGoals(goals) };
}

export async function archiveGoal(goalId: string) {
  const loginId = await requireLoginId();
  const supabase = getSupabaseServerClient();
  const { error } = await supabase
    .from("goals")
    .update({ archived_at_ms: Date.now() })
    .eq("id", goalId)
    .eq("user_id", loginId)
    .is("deleted_at_ms", null)
    .is("archived_at_ms", null);

  if (error) throw error;
  const goals = await readStoredGoals();
  return { goals: activeGoals(goals), archivedGoals: archivedGoals(goals) };
}

export async function restoreGoal(goalId: string) {
  const loginId = await requireLoginId();
  const supabase = getSupabaseServerClient();
  const { error } = await supabase
    .from("goals")
    .update({ deleted_at_ms: null, archived_at_ms: null, position: -1 })
    .eq("id", goalId)
    .eq("user_id", loginId);

  if (error) throw error;
  const goals = await readStoredGoals();
  return {
    goals: activeGoals(goals),
    deletedGoals: deletedGoals(goals),
    archivedGoals: archivedGoals(goals),
  };
}

export async function permanentlyDeleteGoal(goalId: string) {
  const loginId = await requireLoginId();
  const supabase = getSupabaseServerClient();
  const { error } = await supabase
    .from("goals")
    .delete()
    .eq("id", goalId)
    .eq("user_id", loginId)
    .not("deleted_at_ms", "is", null);
  if (error) throw error;
  const goals = await readStoredGoals();
  return { goals: activeGoals(goals), deletedGoals: deletedGoals(goals) };
}

export async function addEntry(goalId: string, input: NewEntryInput) {
  const loginId = await requireLoginId();
  const createdAt =
    typeof input.createdAt === "number" && Number.isFinite(input.createdAt) ? input.createdAt : Date.now();
  const entry: ProgressEntry = {
    id: makeId("entry"),
    createdAt,
    value: Number.isFinite(input.value) ? input.value : 0,
    memo: input.memo.trim(),
  };
  const supabase = getSupabaseServerClient();
  const { data: goal, error: goalError } = await supabase
    .from("goals")
    .select("id")
    .eq("id", goalId)
    .eq("user_id", loginId)
    .is("deleted_at_ms", null)
    .is("archived_at_ms", null)
    .maybeSingle();

  if (goalError) throw goalError;

  if (goal) {
    const { error } = await supabase.from("progress_entries").insert({
      id: entry.id,
      goal_id: goalId,
      created_at_ms: entry.createdAt,
      value: entry.value,
      memo: entry.memo,
    });
    if (error) throw error;
  }

  return { entry, goals: await readGoals() };
}

export async function updateEntry(goalId: string, entryId: string, patch: EntryPatchInput) {
  const goals = await readGoals();
  const goal = goals.find((goal) => goal.id === goalId);
  const scheduled = goal?.scheduledEntries?.find((entry) => entry.id === entryId);
  const currentEntry = scheduled ?? goal?.entries.find((entry) => entry.id === entryId);
  if (!currentEntry) return goals;

  const nextEntry = {
    value: patch.value !== undefined && Number.isFinite(patch.value) ? patch.value : currentEntry.value,
    memo: patch.memo !== undefined ? patch.memo.trim() : currentEntry.memo,
    createdAt: typeof patch.createdAt === "number" && Number.isFinite(patch.createdAt) ? patch.createdAt : currentEntry.createdAt,
  };
  if (scheduled) validateScheduledRecords([nextEntry]);
  const supabase = getSupabaseServerClient();
  let query = supabase
    .from("progress_entries")
    .update({
      value: nextEntry.value,
      memo: scheduled ? encodeScheduledMemo(nextEntry.memo) : currentEntry.milestonePlan ? encodeCompletedMilestone(nextEntry.memo, currentEntry.milestonePlan) : nextEntry.memo,
      created_at_ms: nextEntry.createdAt,
    })
    .eq("id", entryId)
    .eq("goal_id", goalId);
  if (scheduled) query = query.eq("memo", encodeScheduledMemo(scheduled.memo));
  if (currentEntry.milestonePlan) query = query.eq("memo", encodeCompletedMilestone(currentEntry.memo, currentEntry.milestonePlan));
  const { data, error } = await query.select("id").maybeSingle();
  if (error) throw error;
  if ((scheduled || currentEntry.milestonePlan) && !data) throw new ScheduledRecordError("기록이 변경되었습니다. 새로고침 후 다시 확인해 주세요.", 409);
  return readGoals();
}

export async function addScheduledRecords(goalId: string, input: unknown) {
  const items = validateScheduledRecords(input);
  const goals = await readGoals();
  if (!goals.some((goal) => goal.id === goalId)) throw new ScheduledRecordError("목표를 찾을 수 없습니다.", 404);
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("progress_entries").insert(items.map((item) => ({
    id: makeId("entry"), goal_id: goalId, value: item.value, created_at_ms: item.createdAt, memo: encodeScheduledMemo(item.memo),
  })));
  if (error) throw error;
  return readGoals();
}

export async function recordScheduledEntry(goalId: string, entryId: string) {
  const goals = await readGoals();
  const goal = goals.find((goal) => goal.id === goalId);
  if (!goal) throw new ScheduledRecordError("목표를 찾을 수 없습니다.", 404);
  const entry = goal.scheduledEntries?.find((entry) => entry.id === entryId);
  // Checking twice keeps the same record instead of inserting a duplicate.
  if (!entry && goal.entries.some((entry) => entry.id === entryId)) return goals;
  if (!entry) throw new ScheduledRecordError("중간목표를 찾을 수 없습니다.", 404);
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase.from("progress_entries").update({ memo: encodeCompletedMilestone(entry.memo, { memo: entry.memo, value: entry.value, createdAt: entry.createdAt }), created_at_ms: Date.now() })
    .eq("id", entryId).eq("goal_id", goalId).eq("memo", encodeScheduledMemo(entry.memo)).select("id").maybeSingle();
  if (error) throw error;
  const savedGoals = await readGoals();
  if (!data && !savedGoals.find((goal) => goal.id === goalId)?.entries.some((entry) => entry.id === entryId)) {
    throw new ScheduledRecordError("중간목표가 변경되었습니다. 새로고침 후 다시 확인해 주세요.", 409);
  }
  return savedGoals;
}

export async function moveEntryToMilestone(goalId: string, entryId: string, input: unknown) {
  const goals = await readGoals();
  const goal = goals.find((item) => item.id === goalId);
  if (!goal) throw new ScheduledRecordError("목표를 찾을 수 없습니다.", 404);
  const plan = validateMilestoneMove(input);
  const matchesPlan = (entry: ProgressEntry) => entry.memo === plan.memo && entry.value === plan.value && entry.createdAt === plan.createdAt;
  const pending = goal.scheduledEntries?.find((entry) => entry.id === entryId);
  if (pending) {
    if (matchesPlan(pending)) return goals;
    throw new ScheduledRecordError("이미 중간목표로 이동한 기록입니다.", 409);
  }
  const entry = goal.entries.find((item) => item.id === entryId);
  if (!entry) throw new ScheduledRecordError("기록을 찾을 수 없습니다.", 404);
  const originalMemo = entry.milestonePlan ? encodeCompletedMilestone(entry.memo, entry.milestonePlan) : entry.memo;
  const { data, error } = await getSupabaseServerClient().from("progress_entries")
    .update({ memo: encodeScheduledMemo(plan.memo), value: plan.value, created_at_ms: plan.createdAt })
    .eq("id", entryId).eq("goal_id", goalId).eq("memo", originalMemo)
    .eq("value", entry.value).eq("created_at_ms", entry.createdAt).select("id").maybeSingle();
  if (error) throw error;
  const savedGoals = await readGoals();
  const savedPlan = savedGoals.find((item) => item.id === goalId)?.scheduledEntries?.find((item) => item.id === entryId);
  if (!data && (!savedPlan || !matchesPlan(savedPlan))) {
    throw new ScheduledRecordError("기록이 변경되었습니다. 새로고침 후 다시 확인해 주세요.", 409);
  }
  return savedGoals;
}

export async function deleteEntry(goalId: string, entryId: string) {
  const goals = await readGoals();
  const ownsGoal = goals.some((goal) => goal.id === goalId);
  if (!ownsGoal) return goals;

  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("progress_entries").delete().eq("id", entryId).eq("goal_id", goalId);
  if (error) throw error;
  return readGoals();
}
