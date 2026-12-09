import type { ReactNode } from 'react';
import { Info } from 'lucide-react';
import { Tooltip } from './tooltip';
import './overlays.css';

/** A small ⓘ button that explains a term or a screen in a tooltip. */
export function InfoTip({
  topic,
  label,
  placement = 'top',
  size = 'sm',
}: {
  /** Read as "About {topic}". */
  topic: string;
  label: string;
  placement?: 'top' | 'bottom';
  size?: 'sm' | 'lg';
}) {
  return (
    <Tooltip label={label} placement={placement}>
      <button
        type="button"
        className={`ds-info-tip ds-info-tip--${size}`}
        aria-label={`About ${topic}`}
      >
        <Info aria-hidden="true" />
      </button>
    </Tooltip>
  );
}

/** A page title with the screen's ⓘ explanation beside it. The heading's own name stays clean. */
export function TitleRow({
  children,
  topic,
  info,
}: {
  children: ReactNode;
  topic: string;
  info: string;
}) {
  return (
    <div className="ds-title-row">
      {children}
      <InfoTip topic={topic} label={info} placement="bottom" size="lg" />
    </div>
  );
}
