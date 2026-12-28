import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal, Pencil, Plus, Search, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { createCustomer, CUSTOMERS_QUERY_KEY, deleteCustomer, listCustomers, updateCustomer } from '../catalog-api';
import { formatDateCz } from '../date-utils';
import { matchesSearch } from '../lib/format';
import { useConfirm } from '../components/app/confirm-context';
import { PageHeader } from '../components/app/PageHeader';
import { CustomerSection, type CustomerFields } from '../features/invoice-editor/CustomerSection';
import type { Customer } from '../types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const EMPTY: CustomerFields = {
  customerName: '',
  customerIco: '',
  customerDic: '',
  customerStreet: '',
  customerCity: '',
  customerPostalCode: '',
  customerCountryCode: 'CZ',
};

function toFields(customer: Customer): CustomerFields {
  return {
    customerName: customer.name,
    customerIco: customer.ico ?? '',
    customerDic: customer.dic ?? '',
    customerStreet: customer.street,
    customerCity: customer.city,
    customerPostalCode: customer.postalCode,
    customerCountryCode: customer.countryCode,
  };
}

/** Adresář odběratelů (CR-0066). */
export function CustomersPage() {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<{ id: string | null; fields: CustomerFields } | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const query = useQuery({ queryKey: CUSTOMERS_QUERY_KEY, queryFn: listCustomers });
  const items = useMemo(
    () => (query.data ?? []).filter((c) => matchesSearch([c.name, c.ico, c.dic, c.city], search)),
    [query.data, search],
  );

  const openEditor = (customer?: Customer) => {
    setFormError(null);
    setEditing({ id: customer?.id ?? null, fields: customer ? toFields(customer) : EMPTY });
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    const f = editing.fields;
    const payload = {
      name: f.customerName,
      ico: f.customerIco || undefined,
      dic: f.customerDic || undefined,
      street: f.customerStreet,
      city: f.customerCity,
      postalCode: f.customerPostalCode,
      countryCode: f.customerCountryCode || 'CZ',
    };
    setSaving(true);
    setFormError(null);
    try {
      if (editing.id) await updateCustomer(editing.id, payload);
      else await createCustomer(payload);
      await queryClient.invalidateQueries({ queryKey: CUSTOMERS_QUERY_KEY });
      toast.success(editing.id ? 'Odběratel byl uložen.' : 'Odběratel byl přidán do adresáře.');
      setEditing(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Uložení odběratele selhalo.');
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async (customer: Customer) => {
    const ok = await confirm({
      title: `Smazat odběratele ${customer.name}?`,
      description: 'Odběratel zmizí jen z adresáře, vystavené faktury zůstanou beze změny.',
      confirmLabel: 'Smazat',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteCustomer(customer.id);
      await queryClient.invalidateQueries({ queryKey: CUSTOMERS_QUERY_KEY });
      toast.success('Odběratel byl smazán.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Smazání odběratele selhalo.');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Zákazníci"
        description="Adresář odběratelů. Doplňuje se sám při vystavení faktury, v editoru faktury je stačí vybrat."
        actions={
          <Button onClick={() => openEditor()}>
            <Plus />
            Nový zákazník
          </Button>
        }
      />

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          type="search"
          aria-label="Hledat"
          placeholder="Hledat název, IČO, město…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="w-72 max-w-full bg-card pl-9"
        />
      </div>

      {query.isError && (
        <p className="m-0 text-sm text-destructive">
          {query.error instanceof Error ? query.error.message : 'Načtení adresáře selhalo'}
        </p>
      )}

      {query.data && items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border bg-card px-6 py-12 text-center">
          <Users className="size-8 text-muted-foreground" aria-hidden="true" />
          <p className="m-0 text-muted-foreground">
            {search ? 'Pro zadané hledání nebyl nalezen žádný zákazník.' : 'Adresář je zatím prázdný. Zákazníci se přidají sami s první vystavenou fakturou.'}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table className="min-w-[640px]">
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="pl-4">Název</TableHead>
                <TableHead>IČO / DIČ</TableHead>
                <TableHead>Adresa</TableHead>
                <TableHead>Naposledy fakturováno</TableHead>
                <TableHead className="w-12 pr-4">
                  <span className="sr-only">Akce</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {query.isPending && (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                    Načítám adresář…
                  </TableCell>
                </TableRow>
              )}
              {items.map((customer) => (
                <TableRow key={customer.id}>
                  <TableCell className="pl-4 align-top">
                    <button
                      type="button"
                      onClick={() => openEditor(customer)}
                      className="text-left font-semibold text-primary hover:underline"
                    >
                      {customer.name}
                    </button>
                  </TableCell>
                  <TableCell className="align-top text-muted-foreground tabular-nums">
                    {customer.ico ?? '–'}
                    {customer.dic && <div className="text-[13px]">{customer.dic}</div>}
                  </TableCell>
                  <TableCell className="align-top text-muted-foreground">
                    {customer.street}, {customer.postalCode} {customer.city}
                    {customer.countryCode !== 'CZ' ? `, ${customer.countryCode}` : ''}
                  </TableCell>
                  <TableCell className="align-top text-muted-foreground">
                    {customer.lastInvoicedAt ? formatDateCz(customer.lastInvoicedAt) : '–'}
                  </TableCell>
                  <TableCell className="pr-4 text-right align-top">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Akce pro ${customer.name}`}>
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => openEditor(customer)}>
                          <Pencil />
                          Upravit
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => void onDelete(customer)}>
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
        <DialogContent className="sm:max-w-xl">
          <form onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-5">
            <DialogHeader>
              <DialogTitle>{editing?.id ? 'Upravit zákazníka' : 'Nový zákazník'}</DialogTitle>
              <DialogDescription>Údaje se při výběru v editoru faktury vyplní do odběratele.</DialogDescription>
            </DialogHeader>
            {editing && (
              <CustomerSection
                embedded
                readOnly={false}
                value={editing.fields}
                onChange={(patch) => setEditing((current) => current && { ...current, fields: { ...current.fields, ...patch } })}
              />
            )}
            {formError && <p className="m-0 text-sm text-destructive">{formError}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditing(null)} disabled={saving}>
                Zrušit
              </Button>
              <Button type="submit" disabled={saving}>
                {editing?.id ? 'Uložit' : 'Přidat zákazníka'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
