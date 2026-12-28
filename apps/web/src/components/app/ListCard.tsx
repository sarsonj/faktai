import type { ReactNode } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/**
 * Karta seznamu s lištou filtrů nahoře (CR-0069, Gestalt: společná oblast).
 * Vlevo záložky nebo počet, vpravo hledání a další filtry.
 */
export function ListCard({
  toolbarStart,
  toolbarEnd,
  children,
  className,
}: {
  toolbarStart?: ReactNode;
  toolbarEnd?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('overflow-hidden rounded-xl border bg-card', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">{toolbarStart}</div>
        <div className="flex flex-wrap items-center gap-2">{toolbarEnd}</div>
      </div>
      {children}
    </div>
  );
}

/** Hledací pole do lišty seznamu. */
export function ListSearch({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className?: string;
}) {
  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        aria-label="Hledat"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn('w-64 max-w-full pl-9', className)}
      />
    </div>
  );
}

/** Prázdný stav uvnitř karty seznamu. */
export function ListEmpty({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      {icon}
      <p className="m-0 text-muted-foreground">{children}</p>
    </div>
  );
}
