"use client";

import { useEffect, useRef, useState } from "react";
import type { Goal } from "../../lib/goalStore";

export type MilestoneMoveDraft = {
  goalId: string;
  entryId: string;
  value: number;
  memo: string;
  date: string;
};

export default function MoveRecordToMilestoneDialog({ draft, language, busy, onBusyChange, onSaved, onCancel }: {
  draft: MilestoneMoveDraft;
  language: "ko" | "en";
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onSaved: (goals: Goal[]) => void;
  onCancel: () => void;
}) {
  const ko = language === "ko";
  const [date, setDate] = useState(draft.date);
  const [error, setError] = useState("");
  const dateRef = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);

  useEffect(() => {
    const previousFocus = document.activeElement;
    dateRef.current?.focus();
    return () => { if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus(); };
  }, []);

  async function move() {
    if (busy || submitting.current || !date) return;
    submitting.current = true;
    onBusyChange(true);
    setError("");
    try {
      const response = await fetch(`/api/goals/${encodeURIComponent(draft.goalId)}/entries/${encodeURIComponent(draft.entryId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ moveToMilestone: { date, value: draft.value, memo: draft.memo } }),
      });
      const data = await response.json() as { goals?: Goal[]; error?: string };
      if (!response.ok || !Array.isArray(data.goals)) throw new Error(data.error || (ko ? "중간목표로 보내지 못했습니다." : "Failed to move record."));
      onSaved(data.goals);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Failed to move record.");
    } finally {
      submitting.current = false;
      onBusyChange(false);
    }
  }

  return <div className="fixed inset-0 z-[130] flex items-center justify-center bg-stone-950/40 px-4 py-6 backdrop-blur-sm">
    <section role="dialog" aria-modal="true" aria-labelledby="move-milestone-title" aria-busy={busy}
      className="md-dialog w-full max-w-sm border border-stone-300 bg-white text-stone-900"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault(); event.stopPropagation();
          if (!busy && !submitting.current) onCancel();
        }
        if (event.key !== "Tab") return;
        const controls = event.currentTarget.querySelectorAll<HTMLElement>("input:not(:disabled), button:not(:disabled)");
        const first = controls[0], last = controls[controls.length - 1];
        if (!first) { event.preventDefault(); return; }
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }}>
      <h2 id="move-milestone-title">{ko ? "중간목표로 보내기" : "Move to milestone"}</h2>
      <p className="mt-3 break-words text-sm text-stone-700">{draft.memo}</p>
      <form className="mt-4 grid gap-4" onSubmit={(event) => { event.preventDefault(); void move(); }}>
        <label className="grid min-w-0 gap-2 text-sm font-medium">
          {ko ? "중간목표 날짜" : "Milestone date"}
          <input ref={dateRef} type="date" required value={date} disabled={busy}
            onChange={(event) => setDate(event.target.value)}
            className="w-full min-w-0 rounded-md border border-stone-300 px-3 py-2 outline-none focus:border-emerald-600" />
        </label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={busy} onClick={onCancel}
            className="min-h-12 rounded-md border border-stone-300 px-4 text-sm font-semibold hover:bg-stone-100 disabled:opacity-60">
            {ko ? "취소" : "Cancel"}
          </button>
          <button type="submit" disabled={busy || !date}
            className="min-h-12 rounded-md bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">
            {ko ? "보내기" : "Move"}
          </button>
        </div>
      </form>
    </section>
  </div>;
}
