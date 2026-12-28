import { HelpPage, supportEmail } from '../components/HelpPage';

const sections = [
  ['Your account and job search',
    'We use your email, account ID, profile and sign-in provider information to identify you and sync your work. Supabase handles authentication, database storage and file storage. Apple, Google or other providers receive your sign-in request and may share your name, profile picture or email with us.',
    'We store the content you add, including job links, employers, applications, status history, notes, saved jobs, reapplication dates, referrals, interview practice, résumés, documents and writing drafts. This lets you return to your work, review changes and use it across devices.'],
  ['On your iPhone',
    'The iOS app shares a short-lived sign-in token with its widget and share extension through the Keychain. The widget caches employer names, job titles, application IDs and stages on the device. Anyone who can see your widget may see job details. Signing out clears the shared session and widget cache.',
    'When you save a shared job, the extension sends the link and details you confirm to OfferPlus. Cooldown reminders are scheduled locally with your permission. You can turn off notification previews in iOS Settings.',
    'With employer logos enabled, the app requests images from Logo.dev using the employer name or domain. The provider receives your IP address as part of that request. Switch off Employer logos in Applications → Settings to use initials.'],
  ['OfferPlus for Chrome',
    'Clicking the OfferPlus icon gives temporary access to the active tab. The side panel reads the selected HTTPS listing and checks sponsorship wording on your device. It does not monitor other tabs or submit employer forms. You can correct the title and employer before sharing.',
    'Check job and Save job send the title, employer, site and listing URL to OfferPlus. We use these details to check your application history, reapplication restrictions and historical H-1B filings or to save the job. Recording an application also sends the saved job ID and the date you confirm. A job description is sent to OfferPlus only when you review and approve the text for ResumeGPT.',
    'The open panel clears old results and reads the current job only while Chrome allows access. With your approval in ResumeGPT, the panel displays version labels and IDs, keyword counts, coverage, confirmation status, event ID and sent date in memory for the paired job. It does not receive resume text, evidence excerpts, original files or account credentials from the workspace.',
    'Review autofill reads a local profile JSON file you choose and checks the current application form on your device. Unfilled drafts stay in panel memory for up to two minutes or until you close the panel. These answers are never sent to OfferPlus. When you approve, the employer site can read and save the selected answers immediately. You handle uploads, navigation and submission.',
    'The extension keeps a short-lived access token in Chrome session storage. The extension stores a local reconnect reminder after an upgrade until you reconnect. Access lasts up to one hour. Use Disconnect in Account or Disconnect all Chrome sessions in Saved Jobs on the website. Revoking access or removing the extension does not erase saved jobs or applications. Supabase receives your IP address when you connect and may retain it in service logs. Daily feature counts include connections, saves and application activity as described below.',
    'Our use of information from Chrome APIs complies with the Chrome Web Store User Data Policy, including its Limited Use requirements. We do not sell Chrome data or use it for advertising.'],
  ['Files, AI tools and connected services',
    'Only upload information you have permission to use. A résumé shared through a public file link may be accessible to anyone with that link. Keep links private. Deletion cannot recall copies that other people have already saved.',
    'When you choose AI features that use OpenAI, relevant inputs such as résumé text, job descriptions and prompts may be sent to OpenAI to generate results. Review the information before submitting it. Connected agents and browser extensions can access the data you authorize.',
    'When you email support, we use your contact details and message to respond. We use service providers to operate OfferPlus and may share information with your consent, to process payments where applicable or when required by law.'],
  ['Analytics and cookies',
    'We use Vercel to measure website traffic. Browser settings let you manage cookies and local storage. For signed-in users, Supabase stores daily feature counts linked to your account ID. These include application updates, job saves, cooldowns, résumé tools, referrals and interview practice. We use these counts to understand which tools people use.',
    'Counts exclude job details, résumé text, prompts, search terms and contact information. Searching with swelist sends no analytics to OfferPlus.'],
  ['Retention and account deletion',
    'We retain account data while your account is active. We remove daily usage counts older than 90 days the next time usage is recorded. Deleting your account removes its usage counts. Other analytics data is retained for 14 months after your last activity.',
    'On iOS, open Applications → Settings → Delete account. Save what you need first, type DELETE and confirm. This removes your account, uploaded files and associated records across the app and website. Uninstalling the app only removes the app from that device.'],
];

export function Privacy() {
  return (
    <HelpPage title="Privacy policy" page="privacy" summary="How OfferPlus uses your information on the web, in the iOS app and in connected tools.">
      <p className="text-sm text-gray-500">Last updated December 26, 2026</p>
      {sections.map(([heading, ...paragraphs]) => (
        <section key={heading} className="space-y-3">
          <h2 className="text-xl font-semibold text-gray-900">{heading}</h2>
          {paragraphs.map(text => <p key={text}>{text}</p>)}
        </section>
      ))}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-gray-900">Your rights and questions</h2>
        <p>To request access, corrections, an export or deletion of your data, or to withdraw consent, email{' '}
          <a className="break-all font-semibold text-[#861F41] underline" href={'mailto:' + supportEmail}>{supportEmail}</a>.
          We may ask you to verify your account before acting on a request.</p>
        <p>We’ll post changes to this policy here and update the date above.</p>
      </section>
    </HelpPage>
  );
}
