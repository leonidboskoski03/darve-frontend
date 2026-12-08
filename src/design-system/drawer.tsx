import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from './button';
import './overlays.css';

type DrawerProps = {
  open: boolean;
  title: string;
  description?: string;
  onDismiss: () => void;
  children: ReactNode;
  /** Right edge on wide screens; always a bottom sheet on phones. */
  side?: 'right' | 'left';
  className?: string;
};

/** Side panel with native modal semantics: top layer, inert page and Escape to close. */
export function Drawer({
  open,
  title,
  description,
  onDismiss,
  children,
  side = 'right',
  className,
}: DrawerProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
    return () => {
      if (node.open) node.close();
    };
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={['ds-drawer', `ds-drawer--${side}`, className].filter(Boolean).join(' ')}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onClose={(event) => {
        if (open && !event.currentTarget.open) onDismiss();
      }}
      onClick={(event) => {
        // A click on the backdrop lands on the dialog element itself.
        if (event.target === event.currentTarget) onDismiss();
      }}
    >
      <div className="ds-drawer__panel">
        <div className="ds-drawer__header">
          <h2 id={titleId}>{title}</h2>
          <Button tone="quiet" aria-label="Close panel" onClick={onDismiss}>
            <X size={20} aria-hidden="true" />
          </Button>
        </div>
        {description ? (
          <p id={descriptionId} className="ds-drawer__description">
            {description}
          </p>
        ) : null}
        <div className="ds-drawer__body">{children}</div>
      </div>
    </dialog>
  );
}
