import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeScheduledMemo } from "../lib/scheduledRecords";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ goals: [] as Row[], entries: [] as Row[], login: "owner", conflict: false }));
vi.mock("@/lib/auth", () => ({ requireLoginId: async () => { if (!db.login) throw new Error("unauthorized"); return db.login; } }));
vi.mock("@/lib/supabase", () => ({ getSupabaseServerClient: () => ({ from: (table: string) => {
  const filters: Array<(row: Row) => boolean> = [];
  let patch: Row | undefined;
  let inserts: Row[] | undefined;
  let deleting = false;
  let upserting = false;
  const execute = () => {
    const source = table === "goals" ? db.goals : db.entries;
    const rows = source.filter((row) => filters.every((filter) => filter(row)));
    if (db.conflict && patch && table === "progress_entries") return [];
    if (deleting) {
      const keep = source.filter((row) => !rows.includes(row));
      if (table === "goals") db.goals = keep; else db.entries = keep;
    }
    if (inserts) {
      for (const row of inserts) {
        const existing = upserting && source.find((item) => item.id === row.id);
        if (existing) Object.assign(existing, row); else source.push({ ...row });
      }
      return inserts;
    }
    if (patch) rows.forEach((row) => Object.assign(row, patch));
    return rows;
  };
  const query = {
    select: () => query,
    order: () => query,
    eq: (key: string, value: unknown) => { filters.push((row) => row[key] === value); return query; },
    is: (key: string, value: unknown) => { filters.push((row) => (row[key] ?? null) === value); return query; },
    in: (key: string, values: unknown[]) => { filters.push((row) => values.includes(row[key])); return query; },
    update: (value: Row) => { patch = value; return query; },
    insert: (value: Row | Row[]) => { inserts = Array.isArray(value) ? value : [value]; return query; },
    upsert: (value: Row[]) => { inserts = value; upserting = true; return query; },
    delete: () => { deleting = true; return query; },
    maybeSingle: async () => ({ data: execute()[0] ?? null, error: null }),
    then: (resolve: (result: unknown) => void) => Promise.resolve(resolve({ data: execute(), error: null })),
  };
  return query;
} }) }));

import { addEntry, addScheduledRecords, archiveGoal, deleteEntry, deleteGoal, readArchivedGoals, readDeletedGoals, readGoals, recordScheduledEntry, restoreGoal, updateEntry, writeGoals } from "../lib/goalStore";

const planned = { memo: "Ship feature", value: 250, createdAt: 1798765200000 };
beforeEach(() => {
  db.login = "owner"; db.conflict = false; db.entries = [];
  db.goals = [{ id: "goal", user_id: "owner", title: "Launch", memo: "", target: 500, unit: "points", deadline: "", created_at_ms: 1 }];
});

describe("planned record persistence", () => {
  it("keeps pending entries out of progress and converts a check into an ordinary dated record exactly once", async () => {
    let goals = await addScheduledRecords("goal", [planned, { ...planned, memo: "Next", value: 90 }]);
    expect(goals[0]).toMatchObject({ target: 500, unit: "points", entries: [] });
    expect(goals[0].scheduledEntries).toHaveLength(2);
    const id = goals[0].scheduledEntries![0].id;
    const beforeCheck = Date.now();
    goals = await recordScheduledEntry("goal", id);
    const afterCheck = Date.now();
    const recorded = goals[0].entries[0];
    expect(recorded).toMatchObject({ id, memo: planned.memo, value: planned.value });
    expect(recorded.createdAt).toBeGreaterThanOrEqual(beforeCheck);
    expect(recorded.createdAt).toBeLessThanOrEqual(afterCheck);
    expect(recorded.createdAt).not.toBe(planned.createdAt);
    expect(goals[0].scheduledEntries).toHaveLength(1);
    expect(goals[0].scheduledEntries![0].createdAt).toBe(planned.createdAt);
    expect((await recordScheduledEntry("goal", id))[0].entries).toEqual([recorded]);
    expect(db.entries).toHaveLength(2);
  });
  it("allows manual records alongside plans and ordinary editing after checking", async () => {
    await addScheduledRecords("goal", [planned]);
    const result = await addEntry("goal", { memo: "Direct", value: 12, createdAt: 100 });
    expect(result.goals[0].entries).toHaveLength(1);
    const id = result.goals[0].scheduledEntries![0].id;
    await recordScheduledEntry("goal", id);
    const goals = await updateEntry("goal", id, { value: 275, memo: "Adjusted" });
    expect(goals[0].entries.find((entry) => entry.id === id)).toMatchObject({ value: 275, memo: "Adjusted" });
    expect(goals[0].scheduledEntries).toEqual([]);
  });
  it("edits and deletes pending rows without adding to progress", async () => {
    const original = await addScheduledRecords("goal", [planned]);
    const id = original[0].scheduledEntries![0].id;
    const goals = await updateEntry("goal", id, { memo: "Later", value: 80, createdAt: 2000 });
    expect(goals[0].entries).toEqual([]);
    expect(goals[0].scheduledEntries![0]).toEqual({ id, memo: "Later", value: 80, createdAt: 2000 });
    expect((await deleteEntry("goal", id))[0].scheduledEntries).toEqual([]);
  });
  it("preserves pending plans through write, archive, bin, and restore", async () => {
    const goals = await addScheduledRecords("goal", [planned]);
    await writeGoals(goals);
    expect((await readGoals())[0].scheduledEntries).toEqual(goals[0].scheduledEntries);
    await archiveGoal("goal");
    expect((await readArchivedGoals())[0].scheduledEntries).toEqual(goals[0].scheduledEntries);
    await restoreGoal("goal"); await deleteGoal("goal");
    expect((await readDeletedGoals())[0].scheduledEntries).toEqual(goals[0].scheduledEntries);
    await restoreGoal("goal");
    expect((await readGoals())[0].scheduledEntries).toEqual(goals[0].scheduledEntries);
  });
  it("rejects unauthenticated writes and another owner's access", async () => {
    await addScheduledRecords("goal", [planned]);
    const id = (await readGoals())[0].scheduledEntries![0].id;
    db.login = "";
    await expect(addScheduledRecords("goal", [planned])).rejects.toThrow("unauthorized");
    db.login = "intruder";
    await expect(addScheduledRecords("goal", [planned])).rejects.toMatchObject({ status: 404 });
    await expect(recordScheduledEntry("goal", id)).rejects.toMatchObject({ status: 404 });
    await updateEntry("goal", id, { value: 0 }); await deleteEntry("goal", id);
    expect(db.entries[0]).toMatchObject({ value: 250, memo: encodeScheduledMemo(planned.memo) });
  });
  it("reports conflicting writes and leaves pending records unchanged", async () => {
    const goals = await addScheduledRecords("goal", [planned]);
    db.conflict = true;
    await expect(recordScheduledEntry("goal", goals[0].scheduledEntries![0].id)).rejects.toMatchObject({ status: 409 });
    expect((await readGoals())[0].entries).toEqual([]);
  });
});
