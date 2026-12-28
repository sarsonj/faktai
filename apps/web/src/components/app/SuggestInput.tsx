import { useId, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export type Suggestion<T> = {
  key: string;
  value: T;
  label: ReactNode;
  detail?: ReactNode;
};

type Props<T> = Omit<ComponentProps<typeof Input>, 'onSelect'> & {
  suggestions: Suggestion<T>[];
  onPick: (value: T) => void;
  /** Nadpis nad nabídkou, např. „Uložení odběratelé“. */
  heading?: string;
};

/**
 * Textové pole s nabídkou uložených hodnot (adresář, katalog). Psaní funguje
 * jako u běžného pole; výběr z nabídky (myší nebo šipkami + Enter) zavolá onPick.
 */
export function SuggestInput<T>({ suggestions, onPick, heading, className, ...inputProps }: Props<T>) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const visible = open && suggestions.length > 0 && !inputProps.disabled;

  const pick = (item: Suggestion<T>) => {
    onPick(item.value);
    setOpen(false);
    setActive(-1);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!visible) {
      if (event.key === 'ArrowDown') setOpen(true);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => (index + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
    } else if (event.key === 'Enter' && active >= 0) {
      event.preventDefault();
      pick(suggestions[active]);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="relative">
      <Input
        {...inputProps}
        className={className}
        role="combobox"
        aria-expanded={visible}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        onFocus={(event) => {
          setOpen(true);
          inputProps.onFocus?.(event);
        }}
        onBlur={(event) => {
          setOpen(false);
          setActive(-1);
          inputProps.onBlur?.(event);
        }}
        onChange={(event) => {
          setOpen(true);
          setActive(-1);
          inputProps.onChange?.(event);
        }}
        onKeyDown={onKeyDown}
      />
      {visible && (
        <div
          id={listId}
          role="listbox"
          className="absolute top-full left-0 z-30 mt-1 w-max max-w-[min(26rem,90vw)] min-w-full max-h-72 overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {heading && <div className="px-2 pt-1 pb-1.5 text-xs font-medium text-muted-foreground">{heading}</div>}
          {suggestions.map((item, index) => (
            <div
              key={item.key}
              role="option"
              aria-selected={index === active}
              // mousedown místo click: proběhne před blur pole
              onMouseDown={(event) => {
                event.preventDefault();
                pick(item);
              }}
              onMouseEnter={() => setActive(index)}
              className={cn(
                'flex cursor-pointer items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-sm',
                index === active && 'bg-accent text-accent-foreground',
              )}
            >
              <span className="min-w-0 truncate font-medium">{item.label}</span>
              {item.detail && <span className="shrink-0 text-xs text-muted-foreground">{item.detail}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
