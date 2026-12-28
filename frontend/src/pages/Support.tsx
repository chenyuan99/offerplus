import { ChevronDown, Mail } from 'lucide-react';
import { HelpPage, supportEmail } from '../components/HelpPage';

const questions = [
  ['How do I connect OfferPlus for Chrome?',
    'In Chrome 116 or later, open an HTTPS job listing and select OfferPlus in the Extensions menu. Choose Connect OfferPlus, sign in on offerplus.io and return to the consent window. Approve access and return to the same side panel. After upgrading, choose Reconnect if prompted. Access lasts up to one hour. In Saved Jobs on the website, choose Disconnect all Chrome sessions to revoke access.'],
  ['What if Chrome shows the wrong job or a save fails?',
    'Open the individual listing and click the OfferPlus toolbar icon to grant access to that tab. Correct the job title and employer before checking or saving. If the link is wrong, close the side panel and open the correct listing. After a connection error, check Saved Jobs before retrying. For an unregistered installation, contact support with your extension version. Never email passwords or sign-in codes.'],
  ['How do I get back into my account?',
    'Use the same sign-in method and email you used originally. If you used Hide My Email, choose Apple again. For an email link, request a new one and open only the latest message on the device where you started. Check your spam folder if it hasn’t arrived.'],
  ['Why is my tracker empty?',
    'Check your email in Applications → Settings → Your profile on iOS. Clear search and filters, then pull down to refresh. If you still see different jobs on the web, check that both devices use the same account.'],
  ['How do I save a job from Safari?',
    'Open the job posting, tap Share and choose OfferPlus. Look under More if it’s missing. Review the details and save. If asked to sign in, open OfferPlus and try sharing again.'],
  ['Why is my widget out of date?',
    'Open OfferPlus while connected, then pull down on Applications. The widget highlights active assessments and interviews. iOS controls when widgets refresh. Remove the widget if you prefer to keep job details off your Home Screen.'],
  ['How do I control reminders and logos?',
    'Manage cooldown reminders in Reapply and check Settings → Notifications → OfferPlus on your device. For initials instead of remote logos, open Applications → Settings and switch off Employer logos.'],
  ['How do I delete my account?',
    'Save any files you need first. Sign in to OfferPlus on iOS, open Applications → Settings → Delete account, type DELETE and confirm. If prompted, sign out, sign back in and repeat these steps within 15 minutes. This permanently removes your account across devices and the web. If you can’t access the app or need help with a deletion request, email support.'],
  ['How do I disconnect Apple after deletion?',
    'On your iPhone, open Settings → Apple Account → Sign in with Apple. Select OfferPlus and choose Delete or Stop Using. Disconnecting Apple alone leaves your OfferPlus account in place.'],
];

//= openspec/changes/prepare-ios-store/specs/store-accounts/spec.md#requirement-information
//# The website SHALL provide public privacy and support pages covering iOS data and account deletion.
export function Support() {
  return (
    <HelpPage title="OfferPlus support" page="support" summary="Get help with sign-in, your job tracker and the iPhone app.">
      <section>
        <h2 className="text-xl font-semibold text-gray-900">Contact us</h2>
        <p className="my-3">Tell us what happened, your device and your app version. Leave out passwords, sign-in links, résumés and private job details.</p>
        <a href={'mailto:' + supportEmail} className="inline-flex max-w-full items-center gap-2 rounded-xl bg-[#861f41] px-4 py-3 font-semibold text-white hover:bg-[#681633]">
          <Mail size={18} aria-hidden="true" /><span className="break-all">{supportEmail}</span>
        </a>
      </section>
      <section>
        <h2 className="mb-2 text-xl font-semibold text-gray-900">Common questions</h2>
        {questions.map(([question, answer]) => (
          <details key={question} className="group border-t border-gray-200">
            <summary className="flex cursor-pointer items-center justify-between gap-4 py-4 font-medium text-gray-900">
              {question}<ChevronDown className="shrink-0 group-open:rotate-180" size={18} aria-hidden="true" />
            </summary>
            <p className="pb-5">{answer}</p>
          </details>
        ))}
      </section>
    </HelpPage>
  );
}
