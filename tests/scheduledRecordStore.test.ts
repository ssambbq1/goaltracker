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
import { moveEntryToMilestone } from "../lib/goalStore";

const planned = { memo: "Ship feature", value: 250, createdAt: 1798765200000 };
beforeEach(() => {
  db.login = "owner"; db.conflict = false; db.entries = [];
  db.goals = [{ id: "goal", user_id: "owner", title: "Launch", memo: "", target: 500, unit: "points", deadline: "", created_at_ms: 1 }];
});

describe("planned record persistence", () => {
  it("moves a manual record to the selected date exactly once, preserving its total and ID", async () => {
    const result = await addEntry("goal", { value: 25, memo: "Direct", createdAt: 100 });
    const id = result.entry.id;
    const move = { date: "2027-02-15", value: 25, memo: "Direct" };
    const expected = { id, value: 25, memo: "Direct", createdAt: new Date("2027-02-15T12:00:00").getTime() };
    let goals = await moveEntryToMilestone("goal", id, move);
    expect(goals[0]).toMatchObject({ target: 25, entries: [], scheduledEntries: [expected] });
    goals = await moveEntryToMilestone("goal", id, move);
    expect(goals[0].scheduledEntries).toEqual([expected]);
    expect(db.entries).toHaveLength(1);
    await expect(moveEntryToMilestone("goal", id, { ...move, date: "2027-02-16" })).rejects.toMatchObject({ status: 409 });
    await writeGoals(goals); await archiveGoal("goal");
    expect((await readArchivedGoals())[0].scheduledEntries).toEqual([expected]);
    await restoreGoal("goal"); await deleteGoal("goal");
    expect((await readDeletedGoals())[0].scheduledEntries).toEqual([expected]);
    await restoreGoal("goal");
    expect((await readGoals())[0].scheduledEntries).toEqual([expected]);
  });
  it("moves completed milestones using the new date and current edit draft rather than the original plan", async () => {
    const goals = await addScheduledRecords("goal", [planned]);
    const id = goals[0].scheduledEntries![0].id;
    await recordScheduledEntry("goal", id);
    const saved = await moveEntryToMilestone("goal", id, { date: "2027-04-01", value: 80, memo: "Revised" });
    expect(saved[0]).toMatchObject({ target: 80, entries: [], scheduledEntries: [{ id, value: 80, memo: "Revised", createdAt: new Date("2027-04-01T12:00:00").getTime() }] });
    expect((await recordScheduledEntry("goal", id))[0].entries[0].milestonePlan).toEqual({ value: 80, memo: "Revised", createdAt: new Date("2027-04-01T12:00:00").getTime() });
  });
  it("rejects moves without ownership or valid dates, and leaves conflicting records unchanged", async () => {
    const result = await addEntry("goal", { value: 25, memo: "Direct", createdAt: 100 });
    const id = result.entry.id;
    const move = { date: "2027-02-15", value: 25, memo: "Direct" };
    db.login = "";
    await expect(moveEntryToMilestone("goal", id, move)).rejects.toThrow("unauthorized");
    db.login = "intruder";
    await expect(moveEntryToMilestone("goal", id, move)).rejects.toMatchObject({ status: 404 });
    db.login = "owner";
    await expect(moveEntryToMilestone("goal", "missing", move)).rejects.toMatchObject({ status: 404 });
    await expect(moveEntryToMilestone("goal", id, { ...move, date: "2027-02-30" })).rejects.toMatchObject({ status: 400 });
    db.conflict = true;
    await expect(moveEntryToMilestone("goal", id, move)).rejects.toMatchObject({ status: 409 });
    expect((await readGoals())[0]).toMatchObject({ target: 25, entries: [result.entry], scheduledEntries: [] });
  });
  it("preserves completed milestone metadata and total through edits, serialization and archive/bin cycles", async () => {
    let goals = await addScheduledRecords("goal", [planned]);
    const id = goals[0].scheduledEntries![0].id;
    await recordScheduledEntry("goal", id);
    goals = await updateEntry("goal", id, { memo: "Edited record", value: 999, createdAt: 10 });
    expect(goals[0].entries[0].milestonePlan).toEqual(planned);
    expect(goals[0].target).toBe(999);
    await writeGoals(goals);
    await archiveGoal("goal");
    expect((await readArchivedGoals())[0]).toMatchObject({ target: 999, entries: goals[0].entries });
    await restoreGoal("goal"); await deleteGoal("goal");
    expect((await readDeletedGoals())[0].target).toBe(999);
    await restoreGoal("goal");
    expect((await readGoals())[0]).toMatchObject({ target: 999, entries: goals[0].entries, scheduledEntries: [] });
  });
  it("automatically totals pending milestones and records after every mutation", async () => {
    expect((await readGoals())[0].target).toBe(0);
    let goals = await addScheduledRecords("goal", [planned, { ...planned, value: 50, memo: "Next" }]);
    expect(goals[0].target).toBe(300);
    const firstId = goals[0].scheduledEntries![0].id;
    const secondId = goals[0].scheduledEntries![1].id;
    const manual = await addEntry("goal", { memo: "Direct", value: 20, createdAt: 100 });
    expect(manual.goals[0].target).toBe(320);
    goals = await recordScheduledEntry("goal", firstId);
    expect(goals[0].target).toBe(320);
    expect(goals[0].entries).toHaveLength(2);
    expect(goals[0].scheduledEntries).toHaveLength(1);
    goals = await updateEntry("goal", secondId, { value: 80 });
    expect(goals[0].target).toBe(350);
    goals = await updateEntry("goal", manual.entry.id, { value: 30 });
    expect(goals[0].target).toBe(360);
    expect((await deleteEntry("goal", secondId))[0].target).toBe(280);
    expect((await deleteEntry("goal", firstId))[0].target).toBe(30);
    expect((await deleteEntry("goal", manual.entry.id))[0].target).toBe(0);
  });
  it("keeps pending entries out of progress and converts a check into an ordinary dated record exactly once", async () => {
    let goals = await addScheduledRecords("goal", [planned, { ...planned, memo: "Next", value: 90 }]);
    expect(goals[0]).toMatchObject({ target: 340, unit: "points", entries: [] });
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
