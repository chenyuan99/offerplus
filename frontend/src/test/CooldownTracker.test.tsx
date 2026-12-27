import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { CooldownTracker } from "../components/CooldownTracker";
import { cooldownLabel } from "../utils/cooldowns";
const { from, upsert, update, auth } = vi.hoisted(() => ({
  from: vi.fn(),
  upsert: vi.fn(),
  update: vi.fn(),
  auth: vi.fn(),
}));
vi.mock("../lib/supabase", () => ({
  supabase: { from, auth: { getUser: auth } },
}));
const record = {
  id: 1,
  company_name: "Example Employer",
  starts_on: "2020-01-01",
  eligible_on: null,
  reason: "Recruiter notice",
  notes: null,
  cleared_at: null,
};
describe("CooldownTracker", () => {
  it("labels unknown expiry, exact boundary and cleared record", () => {
    expect(cooldownLabel(record, "2026-01-01")).toBe(
      "Blocked — expiry unverified",
    );
    expect(
      cooldownLabel({ ...record, eligible_on: "2026-01-02" }, "2026-01-01"),
    ).toBe("Blocked until 2026-01-02");
    expect(
      cooldownLabel({ ...record, eligible_on: "2026-01-02" }, "2026-01-02"),
    ).toBe("Expired");
    expect(
      cooldownLabel({ ...record, cleared_at: "2026-01-02" }, "2026-01-02"),
    ).toBe("Cleared");
  });
  //= openspec/changes/add-employer-cooldowns/specs/employer-cooldowns/spec.md#requirement-cooldown-controls
  //# The Reapply page SHALL display cooldown status and allow the user to edit a restriction and confirm before clearing it.
  it("requires confirmation before clearing a cooldown", async () => {
    const eq = vi.fn().mockResolvedValue({ error: null });
    update.mockReturnValue({ eq });
    from.mockReturnValue({
      select: () => ({ order: async () => ({ data: [record], error: null }) }),
      update,
    });
    vi.stubGlobal(
      "confirm",
      vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true),
    );
    try {
      render(<CooldownTracker />);
      const button = await screen.findByRole("button", { name: "Clear" });
      fireEvent.click(button);
      expect(update).not.toHaveBeenCalled();
      fireEvent.click(button);
      await waitFor(() => expect(eq).toHaveBeenCalledWith("id", record.id));
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("shows unknown expiry and upserts an edited record for the current owner", async () => {
    from.mockReturnValue({
      select: () => ({ order: async () => ({ data: [record], error: null }) }),
      upsert,
      update,
    });
    auth.mockResolvedValue({
      data: { user: { id: "synthetic-owner" } },
      error: null,
    });
    upsert.mockResolvedValue({ error: null });
    render(<CooldownTracker />);
    expect(
      await screen.findByText(/Blocked — expiry unverified/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText(/Earliest eligible date/), {
      target: { value: "2027-02-01" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save cooldown" }));
    await waitFor(() =>
      expect(upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: "synthetic-owner",
          company_name: "Example Employer",
          eligible_on: "2027-02-01",
        }),
        { onConflict: "user_id,company_key" },
      ),
    );
  });
});
