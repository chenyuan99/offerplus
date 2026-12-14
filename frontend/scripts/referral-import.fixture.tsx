import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { ReferralImport } from '../src/referrals/ReferralImport';

function Preview() {
  const [owner, setOwner] = useState('first');
  return <>
    <button onClick={() => setOwner('second')}>Change account</button>
    <ReferralImport userId={owner} onImported={() => setOwner('saved')} onClose={() => setOwner('closed')} />
  </>;
}

createRoot(document.body).render(<Preview />);
