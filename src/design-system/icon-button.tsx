import type { ComponentProps, ReactNode } from 'react';
import { Button } from './button';
import { controlStyles, type ControlTone } from './control-styles';
import { Tooltip } from './tooltip';
import './icon-button.css';

type IconControl = { label: string; children: ReactNode; tone?: ControlTone };

type IconButtonProps = IconControl &
  Omit<ComponentProps<typeof Button>, 'aria-label' | 'children' | 'tone'>;

/** A square, named control. The busy spinner takes the place of the icon. */
export function IconButton({
  label,
  children,
  tone = 'quiet',
  busy = false,
  className,
  ...props
}: IconButtonProps) {
  return (
    <Tooltip label={label}>
      <Button
        {...props}
        aria-label={label}
        tone={tone}
        busy={busy}
        className={['ds-icon-control', className].filter(Boolean).join(' ')}
      >
        {busy ? null : children}
      </Button>
    </Tooltip>
  );
}

type IconLinkProps = IconControl & Omit<ComponentProps<'a'>, 'aria-label' | 'children'>;

export function IconLink({ label, tone = 'quiet', className, children, ...props }: IconLinkProps) {
  return (
    <Tooltip label={label}>
      <a
        {...props}
        aria-label={label}
        className={controlStyles(tone, ['ds-icon-control', className].filter(Boolean).join(' '))}
      >
        {children}
      </a>
    </Tooltip>
  );
}
