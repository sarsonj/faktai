import { useState, type ComponentProps } from 'react';
import { formatDecimalCz } from '../../lib/format';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/**
 * Číselné pole, které mimo editaci ukazuje český zápis („1 600,00“) – CR-0069.
 * Při psaní přijímá čárku i tečku; hodnotu předává jako text, normalizuje ji až payload.
 */
export function DecimalInput({
  value,
  onValueChange,
  minFractionDigits = 2,
  maxFractionDigits = minFractionDigits,
  className,
  ...props
}: Omit<ComponentProps<typeof Input>, 'value' | 'onChange' | 'type'> & {
  value: string;
  onValueChange: (value: string) => void;
  minFractionDigits?: number;
  maxFractionDigits?: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const formatted = formatDecimalCz(value, minFractionDigits, maxFractionDigits);

  return (
    <Input
      {...props}
      inputMode="decimal"
      value={draft ?? formatted}
      onFocus={(event) => {
        setDraft(formatted);
        props.onFocus?.(event);
      }}
      onChange={(event) => {
        setDraft(event.target.value);
        onValueChange(event.target.value);
      }}
      onBlur={(event) => {
        setDraft(null);
        props.onBlur?.(event);
      }}
      className={cn('text-right tabular-nums', className)}
    />
  );
}
