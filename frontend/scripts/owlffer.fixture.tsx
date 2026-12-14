import { createRoot } from 'react-dom/client';
import { Owlffer } from '../src/components/Owlffer';

const moods = ['celebration', 'searching', 'waiting', 'mail', 'encouragement', 'accepted'] as const;

createRoot(document.body).render(moods.map(mood => <Owlffer key={mood} mood={mood} size={72} />));
