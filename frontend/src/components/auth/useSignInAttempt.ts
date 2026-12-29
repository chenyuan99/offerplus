import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { authService } from '../../services/authService';
import { accountChanged, atSessionBoundary, generation, beginAttempt, discardAttempt, readAttempt, providerLabels, type Attempt, type Provider } from '../../lib/signInAttempt';
import { clearSignInReturn, rememberSignInReturn } from './signInReturn';

type Method = Provider | 'email';
type Status = 'pending' | 'failed' | 'cancelled' | 'sent';
type Feedback = { method: Method; status: Status };
type Active = { button: HTMLButtonElement; method: Method; timer: number; id?: string };

function release(attempt: Active) {
  window.clearTimeout(attempt.timer);
  if (attempt.id && readAttempt()?.id === attempt.id) {
    discardAttempt();
    clearSignInReturn();
  }
}

//= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-shared-attempt
//# Each entry screen SHALL accept one active provider or email submission, keep focus and progress on its control, and release all choices on recovery.
//= openspec/changes/add-apple-web-sign-in/specs/apple-web/spec.md#requirement-attempt-recovery
//# Each screen SHALL start one Apple attempt, restore focus silently on cancellation and announce a single recoverable error on failure or timeout.
export function useSignInAttempt(register: boolean, onBusy?: (busy: boolean) => void, formView?: Attempt['formView']) {
  const { state } = useLocation();
  const [params] = useSearchParams();
  const active = useRef<Active | null>(null);
  const [feedback, setFeedback] = useState<Feedback | undefined>(() => {
    const navigation = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
    const previous = navigation?.type === 'back_forward' && readAttempt();
    if (previous && previous.entry === (register ? '/register' : '/login')) {
      return { method: previous.provider, status: 'cancelled' };
    }
    if (state?.status === 'cancelled' || state?.status === 'failed') {
      return { method: state.method, status: state.status };
    }
  });
  const pending = feedback?.status === 'pending' ? feedback.method : undefined;

  const finish = useCallback((attempt: Active, status: Status) => {
    if (active.current !== attempt) return;
    active.current = null;
    release(attempt);
    onBusy?.(false);
    setFeedback({ method: attempt.method, status });
    attempt.button.focus();
  }, [onBusy]);

  useEffect(() => {
    const navigation = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (navigation?.type === 'back_forward' && readAttempt()?.entry === (register ? '/register' : '/login')) {
      discardAttempt();
      clearSignInReturn();
    }
    function returned(event: PageTransitionEvent) {
      if (event.persisted && active.current) finish(active.current, 'cancelled');
    }
    window.addEventListener('pageshow', returned);
    return () => {
      window.removeEventListener('pageshow', returned);
      if (active.current) release(active.current);
      active.current = null;
    };
  }, [finish, register]);

  function acquire(method: Method, button: HTMLButtonElement) {
    if (active.current) return;
    const attempt: Active = { method, button, timer: window.setTimeout(() => {
      if (active.current !== attempt) return;
      // Stop a stalled top-level authorization before an email retry can start.
      if (method !== 'email') window.stop?.();
      finish(attempt, 'failed');
    }, 30_000) };
    active.current = attempt;
    onBusy?.(true);
    button.focus();
    setFeedback({ method, status: 'pending' });
    clearSignInReturn();
    return attempt;
  }

  async function run(method: Method, button: HTMLButtonElement, work: (request: Active, current: () => boolean) => Promise<void>) {
    const request = acquire(method, button);
    if (!request) return;
    try {
      const started = atSessionBoundary(() => active.current === request ? accountChanged() : undefined);
      const id = typeof started === 'string' ? started : await started;
      const current = () => !!id && active.current === request && generation() === id;
      if (!current()) throw new Error('Superseded');
      await work(request, current);
    } catch {
      finish(request, 'failed');
    }
  }

  function start(method: Provider, button: HTMLButtonElement) {
    return run(method, button, async (request, current) => {
      const attempt = beginAttempt(register, method, formView);
      request.id = attempt.id;
      rememberSignInReturn(params.get('redirectTo'), attempt.id);
      await authService.startProvider(attempt, current);
    });
  }

  function submit(event: FormEvent<HTMLFormElement>, send: (current: () => boolean) => Promise<boolean>) {
    event.preventDefault();
    const button = event.currentTarget.querySelector<HTMLButtonElement>('button[type=submit]');
    if (!button) return;
    return run('email', button, async (request, current) => {
      const sent = await send(current);
      finish(request, sent ? 'sent' : 'failed');
    });
  }

  function control(method: Method) {
    return {
      disabled: !!pending && pending !== method,
      'aria-disabled': !!pending,
      'aria-busy': pending === method,
      'data-method': method,
    };
  }

  const failed = feedback?.status === 'failed' ? feedback.method : undefined;
  const restore = feedback?.status === 'cancelled' || failed ? feedback?.method : undefined;
  return {
    pending, failed, restore, start, submit, control,
    sent: feedback?.status === 'sent',
    edited: () => { if (!active.current) setFeedback(undefined); },
    progress: pending && pending !== 'email' ? 'Opening ' + providerLabels[pending] + '…' : '',
  };
}

export type SignIn = ReturnType<typeof useSignInAttempt>;
