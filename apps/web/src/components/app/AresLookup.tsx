import { Building2, Loader2 } from 'lucide-react';
import type { AresLookup, OnApply } from './ares-lookup';
import { Button } from '@/components/ui/button';

/** Tlačítko vedle pole IČO. */
export function AresIcoButton({
  lookup,
  ico,
  onApply,
  disabled,
}: {
  lookup: AresLookup;
  ico: string;
  onApply: OnApply;
  disabled?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      disabled={disabled || lookup.loading}
      onClick={() => lookup.byIco(ico, onApply)}
      className="shrink-0"
    >
      {lookup.loading ? <Loader2 className="animate-spin" /> : null}
      Načíst z ARES
    </Button>
  );
}

/** Zpráva a výsledky hledání v ARES. */
export function AresResults({ lookup, onApply }: { lookup: AresLookup; onApply: OnApply }) {
  if (!lookup.message && lookup.results.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {lookup.message && <p className="m-0 text-sm text-muted-foreground">{lookup.message}</p>}
      {lookup.results.length > 0 && (
        <ul className="m-0 flex list-none flex-col divide-y rounded-lg border p-0">
          {lookup.results.map((item) => (
            <li key={`${item.ico}-${item.name}`}>
              <button
                type="button"
                onClick={() => lookup.apply(item, onApply)}
                className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-accent"
              >
                <Building2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{item.name}</span>
                  <span className="block truncate text-muted-foreground">
                    IČO {item.ico}
                    {item.city ? ` · ${item.city}` : ''}
                  </span>
                </span>
                <span className="text-primary">Použít</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
