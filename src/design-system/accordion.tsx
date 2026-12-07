import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import './overlays.css';

export type AccordionItem = {
  id: string;
  title: ReactNode;
  content: ReactNode;
  defaultOpen?: boolean;
};

/**
 * Built on native details/summary, so it works with keyboard and screen readers and
 * stays usable without script. Pass `single` to keep only one section open at a time.
 */
export function Accordion({
  items,
  single = false,
  className,
}: {
  items: AccordionItem[];
  single?: boolean;
  className?: string;
}) {
  return (
    <div className={['ds-accordion', className].filter(Boolean).join(' ')}>
      {items.map((item) => (
        <details
          key={item.id}
          className="ds-accordion__item"
          open={item.defaultOpen}
          {...(single ? { name: 'ds-accordion' } : {})}
        >
          <summary className="ds-accordion__summary">
            <span>{item.title}</span>
            <ChevronDown className="ds-accordion__icon" size={18} aria-hidden="true" />
          </summary>
          <div className="ds-accordion__content">{item.content}</div>
        </details>
      ))}
    </div>
  );
}
