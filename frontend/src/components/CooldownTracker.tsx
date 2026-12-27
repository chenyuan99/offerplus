import React, { useEffect, useRef, useState } from "react";
import { Owlffer } from "./Owlffer";
import { supabase } from "../lib/supabase";
import { button, primary } from "../career/ui";
import { loadCooldowns } from "../services/cooldowns";
import { cooldownLabel, findCooldown, today, type Cooldown } from "../utils/cooldowns";

//= openspec/changes/integrate-owlffer-discovery/specs/discovery-feedback/spec.md#requirement-cooldown-guidance
//# The cooldown panel SHALL show at most one pose, prioritizing active or unknown expiry over expired records and withholding feedback on errors.
function CooldownGuidance({ rows, date }: Readonly<{ rows: Cooldown[]; date: string }>) {
  const started = rows.filter(row => !row.cleared_at && row.starts_on <= date);
  if (started.length === 0) return null;
  const waiting = started.some(row => !row.eligible_on || row.eligible_on > date);
  return (
    <div className="mt-3 flex items-center gap-3 text-sm text-gray-700">
      <Owlffer mood={waiting ? "waiting" : "discovery"} size={48} />
      <p>{waiting
        ? "Some cooldowns are still active. Check each employer’s dates below."
        : "A recorded cooldown has expired. Verify the employer’s policy before reapplying."}</p>
    </div>
  );
}

type Draft = { company: string; start: string; end: string; reason: string; notes: string; editing: boolean };

function newDraft(company = ""): Draft {
  return { company, start: today(), end: "", reason: "", notes: "", editing: false };
}

function editDraft(row: Cooldown): Draft {
  return {
    company: row.company_name,
    start: row.starts_on,
    end: row.eligible_on || "",
    reason: row.reason,
    notes: row.notes || "",
    editing: true,
  };
}

// Saving replaces the employer's record, so an existing one must open for editing.
function draftFor(employer: string, rows: Cooldown[]) {
  const existing = findCooldown(rows, employer);
  return existing ? editDraft(existing) : newDraft(employer);
}

const field = "block w-full rounded border p-2";

interface FormProps {
  draft: Draft;
  busy: boolean;
  onChange: (draft: Draft) => void;
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
}

function CooldownForm({ draft, busy, onChange, onSubmit, onCancel }: Readonly<FormProps>) {
  const form = useRef<HTMLFormElement>(null);
  // The list can be long. Bring the form into view for the record being edited.
  useEffect(() => {
    form.current?.querySelector<HTMLInputElement>("input:not([readonly])")?.focus();
  }, []);
  return (
    <form ref={form} onSubmit={onSubmit} aria-label={draft.editing ? "Edit cooldown" : "New cooldown"}
      className="mt-4 grid gap-3 border-t border-gray-200 pt-4 sm:grid-cols-2">
      <label className="text-sm">
        <span>Employer</span>
        <input
          required
          maxLength={300}
          value={draft.company}
          readOnly={draft.editing}
          onChange={(e) => onChange({ ...draft, company: e.target.value })}
          className={field}
        />
      </label>
      <label className="text-sm">
        <span>Start date</span>
        <input
          type="date"
          required
          value={draft.start}
          onChange={(e) => onChange({ ...draft, start: e.target.value })}
          className={field}
        />
      </label>
      <label className="text-sm">
        <span>Earliest eligible date (blank if unknown)</span>
        <input
          type="date"
          min={draft.start}
          value={draft.end}
          onChange={(e) => onChange({ ...draft, end: e.target.value })}
          className={field}
        />
      </label>
      <label className="text-sm">
        <span>Reason or source</span>
        <input
          required
          maxLength={2000}
          value={draft.reason}
          onChange={(e) => onChange({ ...draft, reason: e.target.value })}
          className={field}
        />
      </label>
      <label className="sm:col-span-2 text-sm">
        <span>Notes</span>
        <textarea
          maxLength={10000}
          value={draft.notes}
          onChange={(e) => onChange({ ...draft, notes: e.target.value })}
          className={field}
        />
      </label>
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <button type="submit" disabled={busy} className={primary}>
          {draft.editing ? "Save cooldown" : "Add cooldown"}
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className={button}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function CooldownTracker({ employer = "" }: Readonly<{ employer?: string }>) {
  const [rows, setRows] = useState<Cooldown[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  const date = today();
  function refresh(isCurrent = () => true) {
    return loadCooldowns().then(
      (records) => {
        if (!isCurrent()) return undefined;
        setRows(records);
        setError("");
        setLoaded(true);
        return records;
      },
      () => {
        if (isCurrent()) setError("Cooldowns unavailable. Verify employer eligibility before applying.");
        return undefined;
      },
    );
  }
  function open(isCurrent = () => true) {
    return refresh(isCurrent).then((records) => {
      if (records && employer) setDraft(draftFor(employer, records));
    });
  }
  useEffect(() => {
    let mounted = true;
    void open(() => mounted);
    return () => {
      mounted = false;
    };
    // Load once. The employer is fixed for the life of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    if (draft.end && draft.end < draft.start) {
      setError("Eligible date must be on or after the start date.");
      return;
    }
    setBusy(true);
    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();
      if (authError || !user) throw new Error("Not signed in");
      const { error } = await supabase.from("employer_cooldowns").upsert(
        {
          user_id: user.id,
          company_name: draft.company.trim(),
          starts_on: draft.start,
          eligible_on: draft.end || null,
          reason: draft.reason.trim(),
          notes: draft.notes.trim() || null,
          cleared_at: null,
        },
        { onConflict: "user_id,company_key" },
      );
      if (error) throw error;
      setDraft(undefined);
      await refresh();
    } catch {
      setError("Could not save cooldown. No change confirmed.");
    } finally {
      setBusy(false);
    }
  }
  //= openspec/changes/add-employer-cooldowns/specs/employer-cooldowns/spec.md#requirement-cooldown-controls
  //# The Reapply page SHALL display cooldown status and allow the user to edit a restriction and confirm before clearing it.
  async function clear(row: Cooldown) {
    if (
      !window.confirm(
        "Clear the cooldown for " +
          row.company_name +
          "? Only do this after verifying eligibility.",
      )
    )
      return;
    setBusy(true);
    try {
      const { error } = await supabase
        .from("employer_cooldowns")
        .update({ cleared_at: new Date().toISOString() })
        .eq("id", row.id);
      if (error) throw error;
      await refresh();
    } catch {
      setError("Could not clear cooldown.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="rounded-lg border border-gray-200 bg-white p-5"
      aria-label="Employer cooldowns"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-gray-900">
          Employer cooldowns
        </h2>
        {loaded && !draft && (
          <button type="button" className={primary} onClick={() => setDraft(newDraft())}>
            Add cooldown
          </button>
        )}
      </div>
      <p className="mt-1 text-sm text-gray-600">
        Track reapplication restrictions. Leave the eligible date blank until
        the employer confirms it. A cooldown with unknown expiry stays blocked.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-red-700">
          {error}
        </p>
      )}
      {!loaded && error && (
        <button type="button" className={`mt-3 ${button}`} onClick={() => void open()}>
          Try again
        </button>
      )}
      {draft && (
        <CooldownForm key={draft.editing ? draft.company : "new"} draft={draft} busy={busy}
          onChange={setDraft} onSubmit={save} onCancel={() => setDraft(undefined)} />
      )}
      {!loaded && !error && (
        <p className="mt-3 text-sm text-gray-500">Loading cooldowns…</p>
      )}
      {loaded && rows.length === 0 && !error && (
        <p className="mt-3 text-sm text-gray-500">No cooldowns recorded.</p>
      )}
      {!error && <CooldownGuidance rows={rows} date={date} />}
      <ul className="divide-y divide-gray-200">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center gap-3 py-3">
            <div className="flex-1">
              <p className="font-medium">{row.company_name}</p>
              <p className="text-sm text-gray-700">
                {cooldownLabel(row, date)} · {row.reason}
              </p>
              {row.notes && (
                <p className="text-sm text-gray-500">{row.notes}</p>
              )}
            </div>
            <button
              type="button"
              className="text-[#861F41]"
              onClick={() => setDraft(editDraft(row))}
              disabled={busy}
            >
              Edit
            </button>
            {!row.cleared_at && (
              <button
                type="button"
                className="text-gray-700"
                onClick={() => void clear(row)}
                disabled={busy}
              >
                Clear
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
