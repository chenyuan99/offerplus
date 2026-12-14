@main
struct WidgetPromptTests {
    //= openspec/changes/integrate-owlffer-companions/specs/companion-feedback/spec.md#requirement-widget-prompts
    //# The widget SHALL show a static sign-in or empty prompt, giving sign-out precedence over cached records and preserving populated lists.
    static func main() {
        precondition(WidgetPrompt(isSignedIn: false, hasApplications: true) == .signIn)
        precondition(WidgetPrompt(isSignedIn: false, hasApplications: false) == .signIn)
        precondition(WidgetPrompt(isSignedIn: true, hasApplications: false) == .empty)
        precondition(WidgetPrompt(isSignedIn: true, hasApplications: true) == nil)
        print("Widget prompt tests passed")
    }
}
