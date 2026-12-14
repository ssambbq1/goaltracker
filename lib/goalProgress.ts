type ScoreEntry = { value: number };
type DatedScoreEntry = ScoreEntry & { id: string; createdAt: number };

function normalize(value: number) {
  return Math.round((value + Number.EPSILON) * 1_000_000_000) / 1_000_000_000;
}

export function sumGoalScores(entries: readonly ScoreEntry[], scheduledEntries: readonly ScoreEntry[] = []) {
  return [...entries, ...scheduledEntries].reduce((total, entry) => normalize(total + entry.value), 0);
}

export function getCumulativeEntries<T extends DatedScoreEntry>(entries: readonly T[]): Array<T & { chartValue: number }> {
  let total = 0;
  return [...entries].sort((a, b) => a.createdAt - b.createdAt).map((entry) => {
    total = normalize(total + entry.value);
    return { ...entry, chartValue: total };
  });
}

export function getMilestoneChartEntries(entries: readonly DatedScoreEntry[], scheduledEntries: readonly DatedScoreEntry[]): Array<DatedScoreEntry & { chartValue: number }> {
  const timeline = [
    ...entries.map((entry) => ({ entry, scheduled: false })),
    ...scheduledEntries.map((entry) => ({ entry, scheduled: true })),
  ].sort((a, b) => a.entry.createdAt - b.entry.createdAt);
  let total = 0;
  const result: Array<DatedScoreEntry & { chartValue: number }> = [];
  for (const { entry, scheduled } of timeline) {
    total = normalize(total + entry.value);
    if (scheduled) result.push({ ...entry, chartValue: total });
  }
  return result;
}
