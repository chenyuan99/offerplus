import { Owlffer } from '../components/Owlffer';
import { Component, useState } from 'react';
import Auth from '../components/auth/Auth';

//= openspec/changes/restore-registration/specs/registration/spec.md#requirement-registration-recovery
//# The registration page SHALL keep a sign-in link and a retry action available if the form fails to render.
class RegistrationForm extends Component<{ onBusy: (busy: boolean) => void }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return <Auth view="sign_up" onBusy={this.props.onBusy} />;

    return (
      <div className="space-y-4 text-center">
        <p role="alert" className="text-gray-900">We couldn’t load the registration form.</p>
        <button
          type="button"
          className="rounded-md bg-[#861F41] px-4 py-2 font-medium text-white hover:bg-[#621531]"
          onClick={() => this.setState({ failed: false })}
        >
          Retry
        </button>
      </div>
    );
  }
}

//= openspec/changes/integrate-owlffer-discovery/specs/discovery-feedback/spec.md#requirement-account-feedback
//# Login and registration SHALL greet visitors and show mail on the email instructions screen and after a successful login link request.
export default function RegisterPage() {
  const [busy, setBusy] = useState(false);
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-center"><Owlffer mood="hello" size={64} /></div>
        <h2 className="mt-4 text-center text-3xl font-extrabold text-gray-900">
          Create a new account
        </h2>
        <p className="mt-2 text-center text-sm text-gray-600">
          Or{' '}
          <a
            href={busy ? undefined : '/login'}
            aria-disabled={busy}
            className="font-medium text-[#861F41] hover:text-[#621531]"
          >
            sign in to your existing account
          </a>
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-4 shadow-sm sm:rounded-lg sm:px-10">
          <RegistrationForm onBusy={setBusy} />
        </div>
      </div>
    </div>
  );
}
