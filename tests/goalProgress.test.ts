import { describe, expect, it } from "vitest";
import { getCumulativeEntries, getMilestoneChartEntries, sumGoalScores } from "../lib/goalProgress";

describe("cumulative goal scores", () => {
  const records = [{ id: "later", value: 20, createdAt: 300 }, { id: "first", value: 10, createdAt: 100 }];
  const plans = [{ id: "last", value: 40, createdAt: 400 }, { id: "middle", value: 30, createdAt: 200 }];

  it("adds records in chronological order without mutating their source", () => {
    expect(getCumulativeEntries(records).map((entry) => [entry.id, entry.chartValue])).toEqual([["first", 10], ["later", 30]]);
    expect(records[0].id).toBe("later");
  });
  it("uses actual and pending scores for the full score", () => {
    expect(sumGoalScores(records, plans)).toBe(100);
    expect(sumGoalScores([])).toBe(0);
    expect(sumGoalScores([{ value: 0.1 }], [{ value: 0.2 }])).toBe(0.3);
  });
  it("places milestones on the cumulative timeline while keeping records independent", () => {
    expect(getMilestoneChartEntries(records, plans).map((entry) => [entry.id, entry.chartValue])).toEqual([["middle", 40], ["last", 100]]);
    expect(getCumulativeEntries(records).at(-1)?.chartValue).toBe(30);
  });
  it("keeps the full score unchanged when a milestone becomes a record", () => {
    const completed = { ...plans[0], createdAt: 500 };
    expect(sumGoalScores([...records, completed], [plans[1]])).toBe(sumGoalScores(records, plans));
    expect(getCumulativeEntries([...records, completed]).at(-1)?.chartValue).toBe(70);
  });
  it("handles milestones without records, equal dates, zero and negative scores", () => {
    expect(getMilestoneChartEntries([], plans).map((entry) => entry.chartValue)).toEqual([30, 70]);
    expect(getMilestoneChartEntries([{ id: "record", createdAt: 1, value: 5 }], [{ id: "plan", createdAt: 1, value: 10 }])[0].chartValue).toBe(15);
    expect(getCumulativeEntries([{ id: "zero", value: 0, createdAt: 1 }, { id: "negative", value: -5, createdAt: 2 }]).map((entry) => entry.chartValue)).toEqual([0, -5]);
  });
});
