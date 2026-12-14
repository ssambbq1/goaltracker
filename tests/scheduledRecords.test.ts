import { describe, expect, it } from "vitest";
import { decodeScheduledMemo, encodeScheduledMemo, validateScheduledRecords } from "../lib/scheduledRecords";

describe("planned record encoding and validation", () => {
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
