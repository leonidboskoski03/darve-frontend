import { Wizard } from '@/features/wizard/index';
/* Same font loads as the landing page (+ 400 for body copy) — latin subsets. */
import '@fontsource/space-grotesk/latin-400.css';
import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-600.css';
import '@fontsource/space-grotesk/latin-700.css';
import '@fontsource/dm-mono/latin-400.css';
import '@fontsource/dm-mono/latin-500.css';
import '@fontsource/syne/latin-700.css';

export function Component() {
  return <Wizard />;
}
