import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { generateJobGPT } from '../services/jobgptService';
import type { Problem } from './content';

export default function MockInterview({ problem }: Readonly<{ problem: Problem }>) {
  const { user, loading } = useAuth();
  if (loading) return <p>Preparing practice…</p>;
  return <PracticeDraft key={problem.slug + '/' + (user?.id ?? 'guest')} problem={problem} signedIn={Boolean(user)} />;
}

//= openspec/changes/add-interview-hub/specs/interview-hub/spec.md#requirement-mock-interview
//# AI feedback SHALL require sign-in and explicit consent for the current answer.
function PracticeDraft({ problem, signedIn }: Readonly<{ problem: Problem; signedIn: boolean }>) {
  const [answer, setAnswer] = useState('');
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState('');

  function edit(text: string) {
    setAnswer(text);
    setConsent(false);
    setFeedback('');
  }

  async function review() {
    if (!signedIn || !consent || pending || !answer.trim()) return;
    setPending(true);
    setConsent(false);
    setFeedback('');
    try {
      const result = await generateJobGPT({
        mode: 'general', consent: true, resumeText: '', companyName: '',
        input: [
          'Coach a mock interview. Evaluate the answer against the question. Give one strength, one concrete improvement and a follow-up question.',
          'Question: ' + problem.prompt, 'Answer: ' + answer.trim(),
        ].join('\n'),
      });
      setFeedback(result.response);
    } catch {
      setFeedback('Feedback is unavailable. Your draft is still here. You can retry or compare it with the solution.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-gray-200 bg-white p-5">
      <h2 className="text-xl font-semibold">Mock interview</h2>
      <p className="text-sm text-gray-600">Practice aloud or draft your response. Drafts clear when you leave this exercise or change accounts. Leave out personal and confidential details.</p>
      <label className="block text-sm font-medium">
        <span>Your answer</span>
        <textarea rows={5} value={answer} disabled={pending} maxLength={4000} autoComplete="off" spellCheck={false}
          onChange={event => edit(event.target.value)}
          className="mt-2 block w-full rounded-lg border border-gray-300 bg-white p-3 text-base text-gray-900" />
      </label>
      {signedIn ? (
        <>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1 accent-[#861F41]" checked={consent} disabled={pending || !answer.trim()}
              onChange={event => setConsent(event.target.checked)} />
            <span>I agree to send this question and my answer through JobGPT to OpenAI for feedback.</span>
          </label>
          <button type="button" onClick={review} disabled={pending || !consent || !answer.trim()}
            className="min-h-11 rounded-lg bg-[#861F41] px-4 font-semibold text-white disabled:opacity-50">
            {pending ? 'Reviewing…' : 'Get AI feedback'}
          </button>
          <output className="block whitespace-pre-wrap wrap-anywhere" aria-live="polite">{feedback}</output>
        </>
      ) : (
        <p className="text-sm text-gray-600"><Link to="/login" className="font-semibold text-[#861F41] underline">Sign in</Link> before you start for optional AI feedback.</p>
      )}
    </section>
  );
}
