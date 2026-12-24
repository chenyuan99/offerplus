import Foundation
import UserNotifications
import Supabase

@MainActor
final class CooldownStore: ObservableObject {
    @Published private(set) var rows: [Cooldown]?
    @Published private(set) var reminders: Set<String> = []
    @Published private(set) var failed = false
    @Published var message: String?
    let owner: UUID
    private var request = UUID()
    private let center = UNUserNotificationCenter.current()

    init(owner: UUID) { self.owner = owner }

    func refresh() async {
        let current = UUID()
        request = current
        do {
            let result: [Cooldown] = try await supabase.from("employer_cooldowns")
                .select("id,company_name,starts_on,eligible_on,reason,notes,cleared_at")
                .eq("user_id", value: owner)
                .order("starts_on", ascending: false).execute().value
            guard current == request, !Task.isCancelled else { return }
            rows = result
            failed = false
            await reconcile(result)
        } catch {
            if current == request && !Task.isCancelled { failed = true }
        }
    }

    func save(_ values: CooldownUpdate) async throws {
        let _: Cooldown = try await supabase.from("employer_cooldowns")
            .upsert(values, onConflict: "user_id,company_key")
            .select().single().execute().value
        await refresh()
    }

    func clear(_ row: Cooldown) async {
        do {
            let _: Cooldown = try await supabase.from("employer_cooldowns")
                .update(["cleared_at": ISO8601DateFormatter().string(from: Date())])
                .eq("user_id", value: owner).eq("id", value: row.id)
                .select().single().execute().value
            cancel(row.reminderID(owner: owner))
            await refresh()
        } catch { message = "Couldn’t clear this cooldown. Refresh and try again." }
    }

    private func cancel(_ id: String) {
        center.removePendingNotificationRequests(withIdentifiers: [id])
        reminders.remove(id)
    }

    func toggle(_ row: Cooldown) async {
        let id = row.reminderID(owner: owner)
        if reminders.contains(id) { cancel(id); return }
        do {
            guard try await center.requestAuthorization(options: [.alert, .sound]) else {
                message = "Allow OfferPlus notifications in Settings to receive reminders."
                return
            }
            guard let current = rows?.first(where: { $0.id == row.id }) else { return }
            try await schedule(current)
        } catch { message = "Couldn’t schedule this reminder. Please try again." }
    }

    private func schedule(_ row: Cooldown) async throws {
        guard let date = row.reminderDate(now: Date()), supabase.auth.currentUser?.id == owner else { return }
        let id = row.reminderID(owner: owner)
        let content = UNMutableNotificationContent()
        content.title = "Check your reapplication date"
        content.body = "A recorded cooldown has ended. Verify the employer’s policy in OfferPlus."
        content.sound = .default
        let parts = Cooldown.calendar.dateComponents([.timeZone, .year, .month, .day, .hour, .minute], from: date)
        let trigger = UNCalendarNotificationTrigger(dateMatching: parts, repeats: false)
        try await center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
        guard supabase.auth.currentUser?.id == owner else { cancel(id); return }
        reminders.insert(id)
    }

    // Reconcile existing opt-ins only. A sync must never prompt for permission.
    private func reconcile(_ rows: [Cooldown]) async {
        let pending = await center.pendingNotificationRequests()
        guard supabase.auth.currentUser?.id == owner else { return }
        reminders = []
        for item in pending where item.identifier.hasPrefix("eligibility.") {
            guard let row = rows.first(where: { $0.reminderID(owner: owner) == item.identifier }),
                  let date = row.reminderDate(now: Date()) else {
                cancel(item.identifier)
                continue
            }
            if (item.trigger as? UNCalendarNotificationTrigger)?.nextTriggerDate() != date {
                do { try await schedule(row) }
                catch { cancel(item.identifier); message = "Couldn’t update your reminder. Turn it on again." }
            } else {
                reminders.insert(item.identifier)
            }
        }
    }

    static func removeReminders() async {
        let center = UNUserNotificationCenter.current()
        let pending = await center.pendingNotificationRequests()
        let ids = pending.map(\.identifier).filter { $0.hasPrefix("eligibility.") }
        center.removePendingNotificationRequests(withIdentifiers: ids)
        let delivered = await center.deliveredNotifications()
        center.removeDeliveredNotifications(withIdentifiers: delivered.map(\.request.identifier).filter { $0.hasPrefix("eligibility.") })
    }
}
