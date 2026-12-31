import { VerifiedOwner } from '../components/auth/verifiedOwner';
import { Dashboard } from '../pages/Dashboard';

export function VerifiedDashboard({ owner = 'owner' }: Readonly<{ owner?: string }>) {
  return <VerifiedOwner.Provider value={{ id: owner }}><Dashboard /></VerifiedOwner.Provider>;
}
