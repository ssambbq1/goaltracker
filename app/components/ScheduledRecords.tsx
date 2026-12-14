"use client";

import { useState } from "react";
import type { Goal, ProgressEntry } from "../../lib/goalStore";

type Draft = { memo: string; date: string; value: string };
function dateInput(timestamp = Date.now()) {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function emptyDraft(): Draft { return { memo: "", date: dateInput(), value: "" }; }

export default function ScheduledRecords({ goal, language, busy, open, onOpenChange: setOpen, onBusyChange, onSaved }: {
  goal: Goal;
  language: "ko" | "en";
  busy: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onBusyChange: (busy: boolean) => void;
  onSaved: (goals: Goal[], recorded: boolean) => void;
}) {
  const ko = language === "ko";
  const [editingId, setEditingId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>(() => [emptyDraft()]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pending = (goal.scheduledEntries ?? []).slice().sort((a, b) => a.createdAt - b.createdAt);
  const valid = drafts.every((item) => item.memo.trim() && item.date && item.value.trim() && Number.isFinite(Number(item.value)) && Number.isFinite(new Date(`${item.date}T12:00:00`).getTime()));

  async function mutate(method: string, body?: object, entryId?: string, recorded = false) {
    if (busy) return;
    onBusyChange(true); setError(""); setNotice("");
    try {
      const url = `/api/goals/${encodeURIComponent(goal.id)}/entries${entryId ? `/${encodeURIComponent(entryId)}` : ""}`;
      const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const data = await response.json() as { goals?: Goal[]; error?: string };
      if (!response.ok || !data.goals) throw new Error(data.error || (ko ? "저장하지 못했습니다." : "Failed to save."));
      onSaved(data.goals, recorded);
      setOpen(false); setEditingId(null); setDrafts([emptyDraft()]);
      setNotice(recorded ? (ko ? "기록 내역에 저장되었습니다." : "Saved to record history.") : (ko ? "저장되었습니다." : "Saved."));
    } catch (error) { setError(error instanceof Error ? error.message : "Failed to save."); }
    finally { onBusyChange(false); }
  }

  function edit(entry?: ProgressEntry) {
    setEditingId(entry?.id ?? null);
    setDrafts(entry ? [{ memo: entry.memo, date: dateInput(entry.createdAt), value: String(entry.value) }] : [emptyDraft()]);
    setOpen(true); setError("");
  }

  return <section className="md-scheduled-records" aria-label={ko ? "중간목표" : "Milestones"} aria-busy={busy}>
    <div className="md-record-plan-heading">
      <h2 className="text-base font-semibold">{ko ? "중간목표" : "Milestones"}{pending.length ? ` (${pending.length})` : ""}</h2>
      <button type="button" disabled={busy || open} onClick={() => edit()}>{ko ? "중간목표+" : "Milestone+"}</button>
    </div>
    {open && <form onSubmit={(event) => {
      event.preventDefault();
      if (!valid) return;
      const items = drafts.map((item) => ({ memo: item.memo.trim(), value: Number(item.value), createdAt: new Date(`${item.date}T12:00:00`).getTime() }));
      void mutate(editingId ? "PATCH" : "POST", editingId ? items[0] : { scheduledEntries: items }, editingId ?? undefined);
    }}>
      <fieldset disabled={busy}>
        {drafts.map((item, index) => <div className="md-record-plan-draft" key={index}>
          <label>{ko ? `중간목표 ${index + 1}` : `Milestone ${index + 1}`}
            <input required maxLength={2000} value={item.memo} onChange={(event) => setDrafts((items) => items.map((item, i) => i === index ? { ...item, memo: event.target.value } : item))} />
          </label>
          <label>{ko ? "날짜" : "Date"}
            <input type="date" required value={item.date} onChange={(event) => setDrafts((items) => items.map((item, i) => i === index ? { ...item, date: event.target.value } : item))} />
          </label>
          <label>{ko ? `점수 (${goal.unit})` : `Score (${goal.unit})`}
            <input type="number" step="any" required value={item.value} onChange={(event) => setDrafts((items) => items.map((item, i) => i === index ? { ...item, value: event.target.value } : item))} />
          </label>
          {!editingId && <button type="button" disabled={drafts.length <= 1} aria-label={ko ? `중간목표 ${index + 1} 삭제` : `Remove milestone ${index + 1}`}
            onClick={() => setDrafts((items) => items.filter((_, i) => i !== index))}>×</button>}
        </div>)}
      </fieldset>
      <div className="md-record-plan-actions">
        {!editingId && <button type="button" disabled={busy || drafts.length >= 100} onClick={() => setDrafts((items) => [...items, emptyDraft()])}>{ko ? "입력 행 추가" : "Add row"}</button>}
        <button type="submit" className="md-record-plan-primary" disabled={busy || !valid}>{ko ? "저장" : "Save"}</button>
        <button type="button" disabled={busy} onClick={() => { setOpen(false); setEditingId(null); }}>{ko ? "취소" : "Cancel"}</button>
      </div>
    </form>}
    <div className="md-record-plan-list">
      {pending.length === 0 && !open && <p>{ko ? "등록된 중간목표가 없습니다." : "No milestones yet."}</p>}
      {pending.map((entry) => <div className="md-record-plan-row" key={entry.id}>
        <label className="md-record-plan-check">
          <input type="checkbox" checked={false} disabled={busy || open} aria-label={ko ? `${entry.memo} 기록으로 저장` : `Record ${entry.memo}`}
            onChange={() => void mutate("PATCH", { record: true }, entry.id, true)} />
          <span><span>{entry.memo}</span><time dateTime={dateInput(entry.createdAt)}>{dateInput(entry.createdAt)}</time></span>
          <strong>{entry.value} {goal.unit}</strong>
        </label>
        <div className="md-record-plan-actions">
          <button type="button" disabled={busy || open} aria-label={ko ? `${entry.memo} 수정` : `Edit ${entry.memo}`} onClick={() => edit(entry)}>{ko ? "수정" : "Edit"}</button>
          <button type="button" disabled={busy || open} aria-label={ko ? `${entry.memo} 삭제` : `Delete ${entry.memo}`} onClick={() => void mutate("DELETE", undefined, entry.id)}>{ko ? "삭제" : "Delete"}</button>
        </div>
      </div>)}
    </div>
    {error && <p role="alert" className="md-record-plan-error">{error}</p>}
    <span className="sr-only" role="status">{notice}</span>
  </section>;
}
