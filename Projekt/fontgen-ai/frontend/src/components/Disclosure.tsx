import { ReactNode, useId, useState } from 'react';
import { ChevronRightIcon } from './Icons';

export interface DisclosureProps {
  title: ReactNode;
  hint?: ReactNode;
  titleClassName?: string;
  defaultOpen?: boolean;
  /** Render the content only once the section has been opened (for heavy content). */
  lazy?: boolean;
  children: ReactNode;
}

/** Accessible collapsible panel with smooth CSS grid-row reveal and 48px touch target. */
export function Disclosure({
  title,
  hint,
  titleClassName = 'text-neutral-800',
  defaultOpen = false,
  lazy = false,
  children,
}: DisclosureProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [hasOpened, setHasOpened] = useState(defaultOpen);
  const triggerId = useId();
  const panelId = useId();

  const toggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) setHasOpened(true);
      return next;
    });
  };

  return (
    <div
      className={`rounded-md border transition-colors duration-200 ${
        open ? 'border-neutral-300 bg-surface-subtle' : 'border-neutral-200 bg-surface'
      }`}
    >
      <button
        id={triggerId}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
        className={`t-press w-full flex items-center justify-between gap-3 px-3.5 py-2.5 min-h-[48px] text-left rounded-md transition-colors hover:bg-neutral-50 ${titleClassName}`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <ChevronRightIcon
            className={`w-4 h-4 shrink-0 text-neutral-500 transition-transform duration-200 ease-[var(--ease-smooth-out)] ${
              open ? 'rotate-90 text-neutral-900' : ''
            }`}
          />
          <span className="min-w-0">
            <span className="block text-sm font-medium leading-snug">{title}</span>
            {hint && <span className="block text-xs text-neutral-500 font-normal mt-0.5">{hint}</span>}
          </span>
        </span>
      </button>

      <div
        id={panelId}
        role="region"
        aria-labelledby={triggerId}
        aria-hidden={!open}
        className={`grid transition-[grid-template-rows,opacity] duration-[250ms] ease-[var(--ease-smooth-out)] ${
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
        }`}
      >
        <div className="overflow-hidden">
          {(!lazy || hasOpened) && (
            <div className={`px-3.5 pb-3.5 pt-1 ${open ? 't-panel-reveal' : ''}`}>{children}</div>
          )}
        </div>
      </div>
    </div>
  );
}
