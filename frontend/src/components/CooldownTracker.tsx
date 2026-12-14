import React, { useEffect, useState } from "react";
import { Owlffer } from "./Owlffer";
import { supabase } from "../lib/supabase";

import { cooldownLabel, today, type Cooldown } from "../utils/cooldowns";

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

async function loadCooldowns() {
  const { data, error } = await supabase
    .from("employer_cooldowns")
    .select("id,company_name,starts_on,eligible_on,reason,notes,cleared_at")
    .order("starts_on", { ascending: false });
  if (error || !data) throw new Error("Cooldowns unavailable");
  return data;
}

export function CooldownTracker() {
  const [rows, setRows] = useState<Cooldown[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [company, setCompany] = useState("");
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [editing, setEditing] = useState(false);
  const date = today();
  function refresh(isCurrent = () => true) {
    return loadCooldowns().then(
      (records) => {
        if (!isCurrent()) return;
        setRows(records);
        setError("");
        setLoaded(true);
      },
      () => {
        if (isCurrent()) setError("Cooldowns unavailable. Verify employer eligibility before applying.");
      },
    );
  }
  useEffect(() => {
    let mounted = true;
    void refresh(() => mounted);
    return () => {
      mounted = false;
    };
  }, []);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (end && end < start) {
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
          company_name: company.trim(),
          starts_on: start,
          eligible_on: end || null,
          reason: reason.trim(),
          notes: notes.trim() || null,
          cleared_at: null,
        },
        { onConflict: "user_id,company_key" },
      );
      if (error) throw error;
      setCompany("");
      setStart(today());
      setEnd("");
      setReason("");
      setNotes("");
      setEditing(false);
      await refresh();
    } catch {
      setError("Could not save cooldown. No change confirmed.");
    } finally {
      setBusy(false);
    }
  }
  //= openspec/changes/add-employer-cooldowns/specs/employer-cooldowns/spec.md#requirement-dashboard-controls
  //# The dashboard SHALL display cooldown status and allow the user to edit a restriction and confirm before clearing it.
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
  function edit(row: Cooldown) {
    setCompany(row.company_name);
    setStart(row.starts_on);
    setEnd(row.eligible_on || "");
    setReason(row.reason);
    setNotes(row.notes || "");
    setEditing(true);
  }
  return (
    <section
      className="mb-8 rounded-lg border border-gray-200 bg-white p-5"
      aria-label="Employer cooldowns"
    >
      <h2 className="text-xl font-semibold text-gray-900">
        Employer cooldowns
      </h2>
      <p className="mt-1 text-sm text-gray-600">
        Track reapplication restrictions. Leave the eligible date blank until
        the employer confirms it. A cooldown with unknown expiry stays blocked.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-red-700">
          {error}
        </p>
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
              onClick={() => edit(row)}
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
      <form onSubmit={save} className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          <span>Employer</span>
          <input
            required
            maxLength={300}
            value={company}
            readOnly={editing}
            onChange={(e) => setCompany(e.target.value)}
            className="block w-full rounded border p-2"
          />
        </label>
        <label className="text-sm">
          <span>Start date</span>
          <input
            type="date"
            required
            value={start}
            onChange={(e) => setStart(e.target.value)}
            className="block w-full rounded border p-2"
          />
        </label>
        <label className="text-sm">
          <span>Earliest eligible date (blank if unknown)</span>
          <input
            type="date"
            min={start}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            className="block w-full rounded border p-2"
          />
        </label>
        <label className="text-sm">
          <span>Reason or source</span>
          <input
            required
            maxLength={2000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="block w-full rounded border p-2"
          />
        </label>
        <label className="sm:col-span-2 text-sm">
          <span>Notes</span>
          <textarea
            maxLength={10000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="block w-full rounded border p-2"
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="rounded bg-[#861F41] px-3 py-2 text-white"
        >
          {editing ? "Save cooldown" : "Add cooldown"}
        </button>
        {editing && (
          <button
            type="button"
            onClick={() => {
              setEditing(false);
              setCompany("");
              setStart(today());
              setEnd("");
              setReason("");
              setNotes("");
            }}
          >
            Cancel edit
          </button>
        )}
      </form>
    </section>
  );
}
