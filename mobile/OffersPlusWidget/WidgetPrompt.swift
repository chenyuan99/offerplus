//= openspec/changes/integrate-owlffer-companions/specs/companion-feedback/spec.md#requirement-widget-prompts
//# The widget SHALL show a static sign-in or empty prompt, giving sign-out precedence over cached records and preserving populated lists.
enum WidgetPrompt {
    case signIn
    case empty

    init?(isSignedIn: Bool, hasApplications: Bool) {
        if !isSignedIn {
            self = .signIn
        } else if !hasApplications {
            self = .empty
        } else {
            return nil
        }
    }
}
