import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-[var(--primary)] text-[var(--primary-foreground)]',
        secondary: 'border-transparent bg-[var(--secondary)] text-[var(--secondary-foreground)]',
        notStarted:
          'bg-[var(--status-not-started-bg)] text-[var(--status-not-started-fg)] border-[var(--status-not-started-border)]',
        draft:
          'bg-[var(--status-draft-bg)] text-[var(--status-draft-fg)] border-[var(--status-draft-border)]',
        submitted:
          'bg-[var(--status-submitted-bg)] text-[var(--status-submitted-fg)] border-[var(--status-submitted-border)]',
        pendingVerification:
          'bg-[var(--status-pending-verification-bg)] text-[var(--status-pending-verification-fg)] border-[var(--status-pending-verification-border)]',
        verified:
          'bg-[var(--status-verified-bg)] text-[var(--status-verified-fg)] border-[var(--status-verified-border)]',
        rejected:
          'bg-[var(--status-rejected-bg)] text-[var(--status-rejected-fg)] border-[var(--status-rejected-border)]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
