import { useContext } from 'react';
import { Wizard } from '@/features/wizard/index';
import { CreatorSessionContext, useCreatorSession } from '@/features/session-status/index';
/* Same font loads as the landing page. */
import '@fontsource-variable/geist/wght.css';
import '@fontsource-variable/geist-mono/wght.css';
import '@fontsource/syne/latin-700.css';

function AuthenticatedWizard() {
  const { controller, snapshot } = useCreatorSession();
  return <Wizard session={controller} scope={snapshot.scope} />;
}

export function Component() {
  const session = useContext(CreatorSessionContext);
  return session?.origin ? <AuthenticatedWizard /> : <Wizard />;
}
