import type { LucideIcon } from 'lucide-react';

export interface EmptyStateProps {
  icon: LucideIcon;
  /** One line: what goes here. */
  text: string;
  /** The one way to start, or out of a search that found nothing. Left out where there is nothing to press. */
  action?: { label: string; onClick: () => void };
  className?: string;
}

/** What a screen says while it has nothing to show. */
export function EmptyState({ icon: Icon, text, action, className = '' }: EmptyStateProps) {
  return (
    <div
      data-empty-state
      className={`flex flex-col items-center justify-center gap-3 px-4 py-10 text-center ${className}`}
    >
      <span className="size-12 rounded-card border border-border bg-secondary flex items-center justify-center text-muted-foreground">
        <Icon size={22} aria-hidden="true" />
      </span>
      <p className="max-w-sm text-balance text-sm text-muted-foreground">{text}</p>
      {action && (
        <button type="button" onClick={action.onClick} className="btn-secondary">
          {action.label}
        </button>
      )}
    </div>
  );
}
