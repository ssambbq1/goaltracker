import { describe, expect, it } from "vitest";
import { decodeScheduledMemo, encodeScheduledMemo, validateScheduledRecords } from "../lib/scheduledRecords";
import { decodeCompletedMilestone, encodeCompletedMilestone } from "../lib/scheduledRecords";
import { validateMilestoneMove } from "../lib/scheduledRecords";

describe("planned record encoding and validation", () => {
  it("validates real date-only move dates and edited milestone content", () => {
    const move = { date: "2028-02-29", value: 0, memo: " Leap day " };
    expect(validateMilestoneMove(move)).toEqual({ memo: "Leap day", value: 0, createdAt: new Date("2028-02-29T12:00:00").getTime() });
    for (const input of [null, {}, { ...move, date: "" }, { ...move, date: "2027-02-29" }, { ...move, date: "2028-04-31" }, { ...move, date: "2028-2-29" }, { ...move, date: 1 }, { ...move, value: NaN }, { ...move, memo: "" }]) {
      expect(() => validateMilestoneMove(input)).toThrow();
    }
  });
  it("preserves completed milestone provenance without classifying it as pending", () => {
    const plan = { memo: "Original", value: 40, createdAt: 1000 };
    const encoded = encodeCompletedMilestone("Edited", plan);
    expect(decodeCompletedMilestone(encoded)).toEqual({ memo: "Edited", plan });
    expect(decodeScheduledMemo(encoded)).toBeNull();
    for (const memo of ["ordinary", "__boostmaster_completed_milestone_v1__:bad", '__boostmaster_completed_milestone_v1__:{"memo":"a","plan":{}}']) {
      expect(decodeCompletedMilestone(memo)).toBeNull();
    }
  });
  it("preserves multiline and Korean memos without treating ordinary prose as plans", () => {
    const memo = "중간 목표\n완료 시 30점 🎯";
    expect(decodeScheduledMemo(encodeScheduledMemo(memo))).toBe(memo);
    for (const text of ["ordinary memo", "", "__boostmaster_scheduled_record_v1__:bad", '__boostmaster_scheduled_record_v1__:{"memo":3}']) {
      expect(decodeScheduledMemo(text)).toBeNull();
    }
  });
  it("keeps the requested date and score without weight normalization", () => {
    const items = [{ memo: " Part one ", value: 250, createdAt: 1798765200000 }, { memo: "Part two", value: -5, createdAt: 1798851600000 }];
    expect(validateScheduledRecords(items)).toEqual([{ ...items[0], memo: "Part one" }, items[1]]);
    expect(validateScheduledRecords([{ memo: "Zero", value: 0, createdAt: 1 }])[0].value).toBe(0);
  });
  it("rejects malformed batches before any writes", () => {
    const valid = { memo: "Launch", value: 10, createdAt: 1000 };
    for (const input of [null, {}, [], [null], [{ ...valid, memo: " " }], [{ ...valid, value: NaN }], [{ ...valid, value: "1" }], [{ ...valid, createdAt: Infinity }], [{ ...valid, createdAt: 9e20 }], Array(101).fill(valid)]) {
      expect(() => validateScheduledRecords(input)).toThrow();
    }
  });
});
