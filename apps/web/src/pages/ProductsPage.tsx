import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal, Package, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { getSubject } from '../subject-api';
import { createProduct, deleteProduct, listProducts, PRODUCTS_QUERY_KEY, updateProduct } from '../catalog-api';
import { formatMoney, matchesSearch } from '../lib/format';
import { normalizeDecimalInput } from '../features/invoice-editor/editor-state';
import { useConfirm } from '../components/app/confirm-context';
import { Field } from '../components/app/Field';
import { PageHeader } from '../components/app/PageHeader';
import type { Product, ProductInput } from '../types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type FormState = { name: string; unit: string; unitPrice: string; vatRate: number };

/** Katalog produktů a služeb (CR-0067). */
export function ProductsPage() {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const subjectQuery = useQuery({ queryKey: ['subject'], queryFn: getSubject });
  const vatPayer = subjectQuery.data?.isVatPayer ?? true;
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<{ id: string | null; form: FormState } | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const query = useQuery({ queryKey: PRODUCTS_QUERY_KEY, queryFn: listProducts });
  const items = useMemo(() => (query.data ?? []).filter((p) => matchesSearch([p.name], search)), [query.data, search]);

  const openEditor = (product?: Product) => {
    setFormError(null);
    setEditing({
      id: product?.id ?? null,
      form: product
        ? { name: product.name, unit: product.unit, unitPrice: product.unitPrice, vatRate: product.vatRate }
        : { name: '', unit: 'ks', unitPrice: '', vatRate: vatPayer ? 21 : 0 },
    });
  };
  const patch = (value: Partial<FormState>) =>
    setEditing((current) => current && { ...current, form: { ...current.form, ...value } });

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    const payload: ProductInput = {
      name: editing.form.name,
      unit: editing.form.unit || 'ks',
      unitPrice: normalizeDecimalInput(editing.form.unitPrice),
      vatRate: editing.form.vatRate,
    };
    setSaving(true);
    setFormError(null);
    try {
      if (editing.id) await updateProduct(editing.id, payload);
      else await createProduct(payload);
      await queryClient.invalidateQueries({ queryKey: PRODUCTS_QUERY_KEY });
      toast.success(editing.id ? 'Produkt byl uložen.' : 'Produkt byl přidán.');
      setEditing(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Uložení produktu selhalo.');
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async (product: Product) => {
    const ok = await confirm({
      title: `Smazat produkt ${product.name}?`,
      description: 'Produkt zmizí z nabídky, vystavené faktury zůstanou beze změny.',
      confirmLabel: 'Smazat',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteProduct(product.id);
      await queryClient.invalidateQueries({ queryKey: PRODUCTS_QUERY_KEY });
      toast.success('Produkt byl smazán.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Smazání produktu selhalo.');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Produkty"
        description="Položky, které fakturujete opakovaně. V editoru faktury je stačí začít psát do popisu položky."
        actions={
          <Button onClick={() => openEditor()}>
            <Plus />
            Nový produkt
          </Button>
        }
      />

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          type="search"
          aria-label="Hledat"
          placeholder="Hledat produkt…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="w-72 max-w-full bg-card pl-9"
        />
      </div>

      {query.isError && (
        <p className="m-0 text-sm text-destructive">
          {query.error instanceof Error ? query.error.message : 'Načtení produktů selhalo'}
        </p>
      )}

      {query.data && items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border bg-card px-6 py-12 text-center">
          <Package className="size-8 text-muted-foreground" aria-hidden="true" />
          <p className="m-0 max-w-md text-muted-foreground">
            {search
              ? 'Pro zadané hledání nebyl nalezen žádný produkt.'
              : 'Zatím tu nic není. Přidejte produkt, nebo v editoru faktury uložte položku ikonou záložky.'}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table className="min-w-[560px]">
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="pl-4">Název</TableHead>
                <TableHead>Jednotka</TableHead>
                <TableHead className="text-right">Cena za jednotku</TableHead>
                {vatPayer && <TableHead>DPH</TableHead>}
                <TableHead className="w-12 pr-4">
                  <span className="sr-only">Akce</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {query.isPending && (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                    Načítám produkty…
                  </TableCell>
                </TableRow>
              )}
              {items.map((product) => (
                <TableRow key={product.id}>
                  <TableCell className="w-full max-w-0 pl-4">
                    <button
                      type="button"
                      onClick={() => openEditor(product)}
                      className="block max-w-full truncate text-left font-semibold text-primary hover:underline"
                      title={product.name}
                    >
                      {product.name}
                    </button>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{product.unit}</TableCell>
                  <TableCell className="text-right font-medium whitespace-nowrap tabular-nums">
                    {formatMoney(product.unitPrice)}
                  </TableCell>
                  {vatPayer && <TableCell className="text-muted-foreground">{product.vatRate} %</TableCell>}
                  <TableCell className="pr-4 text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Akce pro ${product.name}`}>
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => openEditor(product)}>
                          <Pencil />
                          Upravit
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => void onDelete(product)}>
                          <Trash2 />
                          Smazat
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-5">
            <DialogHeader>
              <DialogTitle>{editing?.id ? 'Upravit produkt' : 'Nový produkt'}</DialogTitle>
              <DialogDescription>Název se použije jako popis položky na faktuře.</DialogDescription>
            </DialogHeader>
            {editing && (
              <div className="grid grid-cols-2 gap-4">
                <Field id="product-name" label="Název" className="col-span-2">
                  <Input
                    id="product-name"
                    required
                    autoFocus
                    placeholder="Např. Balíček 5 lekcí"
                    value={editing.form.name}
                    onChange={(event) => patch({ name: event.target.value })}
                  />
                </Field>
                <Field id="product-price" label={vatPayer ? 'Cena za jednotku bez DPH' : 'Cena za jednotku'}>
                  <Input
                    id="product-price"
                    required
                    inputMode="decimal"
                    placeholder="0,00"
                    value={editing.form.unitPrice}
                    onChange={(event) => patch({ unitPrice: event.target.value })}
                    className="text-right tabular-nums"
                  />
                </Field>
                <Field id="product-unit" label="Jednotka">
                  <Input
                    id="product-unit"
                    required
                    value={editing.form.unit}
                    onChange={(event) => patch({ unit: event.target.value })}
                  />
                </Field>
                {vatPayer && (
                  <Field id="product-vat" label="Sazba DPH">
                    <Select value={String(editing.form.vatRate)} onValueChange={(value) => patch({ vatRate: Number(value) })}>
                      <SelectTrigger id="product-vat" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="21">21 %</SelectItem>
                        <SelectItem value="12">12 %</SelectItem>
                        <SelectItem value="0">0 %</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                )}
              </div>
            )}
            {formError && <p className="m-0 text-sm text-destructive">{formError}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditing(null)} disabled={saving}>
                Zrušit
              </Button>
              <Button type="submit" disabled={saving}>
                {editing?.id ? 'Uložit' : 'Přidat produkt'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
