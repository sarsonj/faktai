import { useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookmarkPlus, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { createProduct, listProducts, PRODUCTS_QUERY_KEY } from '../../catalog-api';
import { formatMoney, matchesSearch, normalizeSearchText } from '../../lib/format';
import type { Product } from '../../types';
import { SuggestInput, type Suggestion } from '../../components/app/SuggestInput';
import { DecimalInput } from '../../components/app/DecimalInput';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { calculateLine, normalizeDecimalInput, type EditorItemState } from './editor-state';

// Položka v jednom řádku (CR-0069): popis | množství | jednotka | cena/j. | DPH | celkem | odebrat.
// V úzkém kontejneru se popis zalomí nad ostatní pole.
const GRID_VAT =
  'grid grid-cols-3 items-center gap-2 @[620px]:grid-cols-[minmax(0,1fr)_60px_60px_100px_84px_96px_36px]';
const GRID_NO_VAT =
  'grid grid-cols-3 items-center gap-2 @[620px]:grid-cols-[minmax(0,1fr)_64px_72px_112px_104px_36px]';

export function ItemsSection({
  items,
  readOnly,
  vatCharged,
  onChange,
  onAdd,
  onRemove,
  footer,
}: {
  items: EditorItemState[];
  readOnly: boolean;
  vatCharged: boolean;
  onChange: (index: number, patch: Partial<EditorItemState>) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
  /** Obsah pod položkami – poznámka na faktuře (CR-0069). */
  footer?: ReactNode;
}) {
  const grid = vatCharged ? GRID_VAT : GRID_NO_VAT;
  const queryClient = useQueryClient();
  const productsQuery = useQuery({ queryKey: PRODUCTS_QUERY_KEY, queryFn: listProducts, enabled: !readOnly });
  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data]);
  const productNames = useMemo(() => new Set(products.map((product) => normalizeSearchText(product.name))), [products]);

  // Nabídka z katalogu (CR-0067) podle rozepsaného popisu.
  const suggestionsFor = (description: string): Suggestion<Product>[] => {
    const matches = products.filter((product) => matchesSearch([product.name], description));
    if (matches.length === 1 && normalizeSearchText(matches[0].name) === normalizeSearchText(description)) return [];
    return matches.slice(0, 8).map((product) => ({
      key: product.id,
      value: product,
      label: product.name,
      detail: `${formatMoney(product.unitPrice)} / ${product.unit}`,
    }));
  };

  const applyProduct = (index: number, product: Product) => {
    onChange(index, {
      description: product.name,
      unit: product.unit,
      unitPrice: product.unitPrice,
      ...(vatCharged ? { vatRate: product.vatRate } : {}),
    });
  };

  const saveAsProduct = async (item: EditorItemState) => {
    try {
      await createProduct({
        name: item.description.trim(),
        unit: item.unit.trim() || 'ks',
        unitPrice: normalizeDecimalInput(item.unitPrice) || '0',
        vatRate: item.vatRate,
      });
      await queryClient.invalidateQueries({ queryKey: PRODUCTS_QUERY_KEY });
      toast.success(`„${item.description.trim()}“ je uložená v produktech.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Uložení produktu selhalo.');
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Položky</CardTitle>
        {!readOnly && (
          <Button type="button" variant="outline" size="sm" onClick={onAdd}>
            <Plus />
            Přidat položku
          </Button>
        )}
      </CardHeader>
      <CardContent className="@container flex flex-col gap-3">
        <div className={cn(grid, 'hidden text-xs font-medium text-muted-foreground @[620px]:grid')} aria-hidden="true">
          <span>Popis</span>
          <span className="text-right">Množ.</span>
          <span>Jednotka</span>
          <span className="text-right">Cena/j.</span>
          {vatCharged && <span>DPH</span>}
          <span className="text-right">Celkem</span>
          <span />
        </div>

        {items.map((item, index) => {
          const line = calculateLine(item, vatCharged);
          const n = index + 1;
          const canSave =
            !readOnly && item.description.trim() !== '' && !productNames.has(normalizeSearchText(item.description));
          return (
            <div
              key={index}
              className={cn(grid, index > 0 && 'border-t pt-3 @[620px]:border-t-0 @[620px]:pt-0')}
            >
              <div className="relative col-span-full @[620px]:col-span-1">
                <SuggestInput
                  aria-label={`Popis položky ${n}`}
                  placeholder={readOnly ? undefined : 'Popis nebo produkt'}
                  disabled={readOnly}
                  value={item.description}
                  onChange={(event) => onChange(index, { description: event.target.value })}
                  suggestions={readOnly ? [] : suggestionsFor(item.description)}
                  onPick={(product) => applyProduct(index, product)}
                  heading="Produkty"
                  className={canSave ? 'pr-9' : undefined}
                />
                {canSave && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Uložit položku ${n} do produktů`}
                        onClick={() => void saveAsProduct(item)}
                        className="absolute top-0.5 right-0.5 size-8 text-muted-foreground"
                      >
                        <BookmarkPlus />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Uložit do produktů</TooltipContent>
                  </Tooltip>
                )}
              </div>
              <DecimalInput
                aria-label={`Množství položky ${n}`}
                disabled={readOnly}
                value={item.quantity}
                minFractionDigits={0}
                maxFractionDigits={3}
                onValueChange={(value) => onChange(index, { quantity: value })}
              />
              <Input
                aria-label={`Jednotka položky ${n}`}
                disabled={readOnly}
                value={item.unit}
                onChange={(event) => onChange(index, { unit: event.target.value })}
              />
              <DecimalInput
                aria-label={`Cena za jednotku položky ${n}`}
                disabled={readOnly}
                value={item.unitPrice}
                onValueChange={(value) => onChange(index, { unitPrice: value })}
              />
              {vatCharged && (
                <Select
                  disabled={readOnly}
                  value={String(item.vatRate)}
                  onValueChange={(value) => onChange(index, { vatRate: Number(value) })}
                >
                  <SelectTrigger aria-label={`Sazba DPH položky ${n}`} className="w-full whitespace-nowrap">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="21">21 %</SelectItem>
                    <SelectItem value="12">12 %</SelectItem>
                    <SelectItem value="0">0 %</SelectItem>
                  </SelectContent>
                </Select>
              )}
              <span className="flex items-center justify-end text-sm font-medium whitespace-nowrap tabular-nums">
                {formatMoney(line.withVat)}
              </span>
              <div className="flex justify-end">
                {!readOnly && items.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Odebrat položku ${n}`}
                    onClick={() => onRemove(index)}
                  >
                    <Trash2 />
                  </Button>
                )}
              </div>
            </div>
          );
        })}

        {!vatCharged && <p className="m-0 text-xs text-muted-foreground">Položky jsou bez DPH.</p>}

        {footer && <div className="mt-2 border-t pt-4">{footer}</div>}
      </CardContent>
    </Card>
  );
}
