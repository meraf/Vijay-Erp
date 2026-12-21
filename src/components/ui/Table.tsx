import { forwardRef, type CSSProperties, type HTMLAttributes, type TdHTMLAttributes, type ThHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export interface TableProps extends HTMLAttributes<HTMLTableElement> {
  /** Class for the scrolling wrapper. Give it a max height (for example `max-h-[70dvh]`) to make the header stick. */
  containerClassName?: string;
  /** Style for the scrolling wrapper, for example `{ maxHeight: '70dvh' }`. */
  containerStyle?: CSSProperties;
}

/** Styled table inside a wrapper that scrolls sideways, so the page itself never does. */
export const Table = forwardRef<HTMLTableElement, TableProps>(function Table({ className, containerClassName, containerStyle, ...props }, ref) {
  return (
    <div className={cn('relative w-full overflow-auto rounded-xl border border-border bg-card', containerClassName)} style={containerStyle}>
      <table ref={ref} className={cn('w-full caption-bottom border-collapse text-start text-sm', className)} {...props} />
    </div>
  );
});

export const TableHeader = forwardRef<HTMLTableSectionElement, HTMLAttributes<HTMLTableSectionElement>>(function TableHeader({ className, ...props }, ref) {
  return <thead ref={ref} className={cn('bg-muted text-[11px] uppercase tracking-wide text-muted-foreground', className)} {...props} />;
});

export const TableBody = forwardRef<HTMLTableSectionElement, HTMLAttributes<HTMLTableSectionElement>>(function TableBody({ className, ...props }, ref) {
  return <tbody ref={ref} className={cn('[&>tr:last-child]:border-b-0', className)} {...props} />;
});

export const TableRow = forwardRef<HTMLTableRowElement, HTMLAttributes<HTMLTableRowElement>>(function TableRow({ className, ...props }, ref) {
  return <tr ref={ref} className={cn('border-b border-border transition-colors hover:bg-muted/40 data-[selected=true]:bg-primary-soft', className)} {...props} />;
});

export interface TableHeadProps extends ThHTMLAttributes<HTMLTableCellElement> {
  sticky?: boolean;
}

export const TableHead = forwardRef<HTMLTableCellElement, TableHeadProps>(function TableHead({ className, sticky = false, scope = 'col', ...props }, ref) {
  return (
    <th
      ref={ref}
      scope={scope}
      className={cn('whitespace-nowrap bg-muted px-3 py-2.5 text-start align-middle font-semibold', sticky && 'sticky top-0 z-10 shadow-[inset_0_-1px_0_rgb(var(--border))]', className)}
      {...props}
    />
  );
});

export const TableCell = forwardRef<HTMLTableCellElement, TdHTMLAttributes<HTMLTableCellElement>>(function TableCell({ className, ...props }, ref) {
  return <td ref={ref} className={cn('px-3 py-3 align-middle', className)} {...props} />;
});

export const TableCaption = forwardRef<HTMLTableCaptionElement, HTMLAttributes<HTMLTableCaptionElement>>(function TableCaption({ className, ...props }, ref) {
  return <caption ref={ref} className={cn('px-3 py-2 text-sm text-muted-foreground', className)} {...props} />;
});
