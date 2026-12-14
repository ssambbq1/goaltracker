import { beforeEach, describe, expect, it, vi } from "vitest";

const stores = vi.hoisted(() => ({ updateEntry: vi.fn(), recordScheduledEntry: vi.fn(), moveEntryToMilestone: vi.fn(), deleteEntry: vi.fn() }));
vi.mock("@/lib/auth", () => ({ isUnauthorizedError: () => false }));
vi.mock("@/lib/goalStore", () => stores);
vi.mock("@/lib/scheduledRecords", () => import("../lib/scheduledRecords"));

import { PATCH } from "../app/api/goals/[goalId]/entries/[entryId]/route";

beforeEach(() => { vi.clearAllMocks(); });
const context = { params: Promise.resolve({ goalId: "goal", entryId: "entry" }) };
function request(body: object) {
  return new Request("http://localhost/api/goals/goal/entries/entry", {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

describe("goal entry updates", () => {
  it("moves a record with the explicitly selected date and edited values", async () => {
    const moveToMilestone = { date: "2027-02-15", value: 35, memo: "Next step" };
    stores.moveEntryToMilestone.mockResolvedValue([{ id: "goal" }]);
    const response = await PATCH(request({ moveToMilestone }), context);
    expect(response.status).toBe(200);
    expect(stores.moveEntryToMilestone).toHaveBeenCalledWith("goal", "entry", moveToMilestone);
    expect(stores.updateEntry).not.toHaveBeenCalled();
  });
  it("rejects removed completion undo requests without changing records", async () => {
    const response = await PATCH(request({ record: false, value: 0 }), context);
    expect(response.status).toBe(400);
    expect(stores.updateEntry).not.toHaveBeenCalled();
    expect(stores.recordScheduledEntry).not.toHaveBeenCalled();
  });
  it("still completes milestones", async () => {
    stores.recordScheduledEntry.mockResolvedValue([{ id: "goal", target: 100 }]);
    const response = await PATCH(request({ record: true }), context);
    expect(response.status).toBe(200);
    expect(stores.recordScheduledEntry).toHaveBeenCalledWith("goal", "entry");
    expect(await response.json()).toEqual({ goals: [{ id: "goal", target: 100 }] });
  });
  it("still edits score, memo, and date", async () => {
    stores.updateEntry.mockResolvedValue([]);
    const response = await PATCH(request({ value: 25, memo: "Edited", createdAt: 100 }), context);
    expect(response.status).toBe(200);
    expect(stores.updateEntry).toHaveBeenCalledWith("goal", "entry", { value: 25, memo: "Edited", createdAt: 100 });
  });
});
