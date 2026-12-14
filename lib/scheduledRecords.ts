const PREFIX = "__boostmaster_scheduled_record_v1__:";
const COMPLETED_PREFIX = "__boostmaster_completed_milestone_v1__:";

export type MilestonePlan = { memo: string; value: number; createdAt: number };

export function encodeCompletedMilestone(memo: string, plan: MilestonePlan) {
  return COMPLETED_PREFIX + JSON.stringify({ memo, plan: { memo: plan.memo, value: plan.value, createdAt: plan.createdAt } });
}

export function decodeCompletedMilestone(memo: string): { memo: string; plan: MilestonePlan } | null {
  if (!memo.startsWith(COMPLETED_PREFIX)) return null;
  try {
    const data = JSON.parse(memo.slice(COMPLETED_PREFIX.length));
    if (typeof data?.memo !== "string") return null;
    const [plan] = validateScheduledRecords([data.plan]);
    return { memo: data.memo, plan };
  } catch { return null; }
}

export class ScheduledRecordError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export function encodeScheduledMemo(memo: string) {
  return PREFIX + JSON.stringify({ memo });
}

export function decodeScheduledMemo(memo: string): string | null {
  if (!memo.startsWith(PREFIX)) return null;
  try {
    const value = JSON.parse(memo.slice(PREFIX.length));
    return value && typeof value.memo === "string" ? value.memo : null;
  } catch { return null; }
}

export function validateMilestoneMove(input: unknown): MilestonePlan {
  if (!input || typeof input !== "object" || !("date" in input)
    || typeof input.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new ScheduledRecordError("중간목표 날짜를 선택해 주세요.");
  }
  const date = new Date(`${input.date}T12:00:00`);
  const normalized = `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  if (!Number.isFinite(date.getTime()) || normalized !== input.date) {
    throw new ScheduledRecordError("올바른 중간목표 날짜를 선택해 주세요.");
  }
  const [plan] = validateScheduledRecords([{ ...input, createdAt: date.getTime() }]);
  return plan;
}

export function validateScheduledRecords(input: unknown): Array<{ value: number; memo: string; createdAt: number }> {
  if (!Array.isArray(input) || input.length < 1 || input.length > 100) throw new ScheduledRecordError("중간목표는 한 번에 1~100개까지 저장할 수 있습니다.");
  return input.map((item) => {
    if (!item || typeof item.value !== "number" || !Number.isFinite(item.value)
      || typeof item.memo !== "string" || !item.memo.trim() || item.memo.trim().length > 2000
      || typeof item.createdAt !== "number" || !Number.isFinite(item.createdAt) || !Number.isFinite(new Date(item.createdAt).getTime())) {
      throw new ScheduledRecordError("각 중간목표의 내용, 날짜, 점수를 확인해 주세요.");
    }
    return { value: item.value, memo: item.memo.trim(), createdAt: item.createdAt };
  });
}
