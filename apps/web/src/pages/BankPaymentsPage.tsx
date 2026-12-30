import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  BANK_PAYMENTS_KEY,
  confirmBankPayment,
  listBankPayments,
  rejectBankPayment,
  type BankPaymentInvoice,
  type BankPaymentSuggestion,
} from '../bank-api';
import { PageHeader } from '../components/app/PageHeader';
import { formatDateCz } from '../date-utils';
import { formatMoney } from '../lib/format';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

function invoiceNote(payment: BankPaymentSuggestion, invoice: BankPaymentInvoice): string {
  if (invoice.alreadyPaid) return 'Už je uhrazená ručně, jen se k ní doplní platba.';
  if (payment.mode === 'all') return '';
  if (Number(invoice.difference) !== 0) {
    return invoice.variableSymbolMatches ? 'Variabilní symbol sedí, částka ne.' : 'Známý plátce, ale jiná částka.';
  }
  if (invoice.variableSymbolMatches) return 'Částka i variabilní symbol sedí.';
  return payment.counterAccount
    ? 'Částka sedí, variabilní symbol ne. Po potvrzení se další platby z tohoto účtu spárují samy.'
    : 'Částka sedí, variabilní symbol ne.';
}

function InvoiceRow({ payment, invoice }: { payment: BankPaymentSuggestion; invoice: BankPaymentInvoice }) {
  const difference = Number(invoice.difference);
  const note = invoiceNote(payment, invoice);
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-6 gap-y-1">
      <div className="min-w-0 flex-1 basis-60">
        <Link to={`/invoices/${invoice.id}`} className="font-semibold text-primary no-underline hover:underline">
          Faktura {invoice.invoiceNumber ?? 'bez čísla'}
        </Link>
        <div className="truncate text-sm" title={invoice.description}>
          {invoice.customerName}
          {invoice.description && <span className="text-muted-foreground"> · {invoice.description}</span>}
        </div>
        {note && <p className="m-0 mt-1 text-sm text-muted-foreground">{note}</p>}
      </div>
      <div className="tabular-nums sm:text-right">
        <div className="font-medium">{formatMoney(invoice.totalWithVat)}</div>
        {difference !== 0 && (
          <div className="mt-0.5 text-sm font-semibold text-destructive">
            rozdíl {difference > 0 ? '+' : ''}
            {formatMoney(difference)}
          </div>
        )}
      </div>
    </div>
  );
}

function PaymentCard({ payment }: { payment: BankPaymentSuggestion }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const mustChoose = payment.mode === 'choose' && payment.invoices.length > 1;
  // Výběr platí, jen dokud je faktura mezi nabízenými (návrh se může přepočítat).
  const selected = mustChoose
    ? payment.invoices.filter((invoice) => invoice.id === chosen)
    : payment.invoices;

  const run = async (action: () => Promise<void>, success: string) => {
    setBusy(true);
    try {
      await action();
      toast.success(success);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Akce selhala');
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: BANK_PAYMENTS_KEY });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['invoice'] });
    }
  };

  const details = [
    payment.counterName,
    payment.counterAccount,
    payment.variableSymbol && `VS ${payment.variableSymbol}`,
  ].filter(Boolean);

  return (
    <Card className="gap-0 py-0">
      <CardContent className="flex flex-col gap-1 bg-muted/40 px-6 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 className="m-0 text-xl font-bold tabular-nums">{formatMoney(payment.amount)}</h2>
          <span className="text-sm text-muted-foreground">přišlo {formatDateCz(payment.date)}</span>
        </div>
        <p className="m-0 text-sm break-words text-muted-foreground">{details.join(' · ') || 'Bez údajů o plátci'}</p>
        {payment.message && <p className="m-0 text-sm break-words text-muted-foreground">„{payment.message}“</p>}
      </CardContent>

      <CardContent className="flex flex-col gap-4 border-t px-6 py-4">
        {payment.mode === 'all' && (
          <p className="m-0 text-sm text-muted-foreground">Částka je přesný součet těchto faktur:</p>
        )}
        {mustChoose ? (
          <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
            <legend className="mb-2 p-0 text-sm text-muted-foreground">Ke které faktuře platba patří?</legend>
            {payment.invoices.map((invoice) => (
              <label
                key={invoice.id}
                className={cn(
                  'flex cursor-pointer items-start gap-3 rounded-lg border px-4 py-3',
                  chosen === invoice.id && 'border-primary bg-primary/5',
                )}
              >
                <input
                  type="radio"
                  name={`payment-${payment.id}`}
                  className="mt-1 accent-primary"
                  checked={chosen === invoice.id}
                  onChange={() => setChosen(invoice.id)}
                />
                <InvoiceRow payment={payment} invoice={invoice} />
              </label>
            ))}
          </fieldset>
        ) : (
          payment.invoices.map((invoice) => <InvoiceRow key={invoice.id} payment={payment} invoice={invoice} />)
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void run(() => rejectBankPayment(payment.id, payment.invoices.map((invoice) => invoice.id)), 'Platba se k těmto fakturám už nabízet nebude.')
            }
          >
            {payment.invoices.length > 1 ? 'Nepatří k žádné' : 'Nepatří k faktuře'}
          </Button>
          <Button
            disabled={busy || selected.length === 0}
            onClick={() =>
              void run(
                () => confirmBankPayment(payment.id, selected.map((invoice) => invoice.id)),
                selected.length > 1 ? 'Faktury jsou uhrazené.' : 'Platba je přiřazená k faktuře.',
              )
            }
          >
            <BadgeCheck />
            Potvrdit úhradu
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function BankPaymentsPage() {
  const query = useQuery({ queryKey: BANK_PAYMENTS_KEY, queryFn: listBankPayments });
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow={
          <Link to="/invoices" className="text-muted-foreground no-underline hover:text-foreground">
            Vydané faktury
          </Link>
        }
        title="Platby k potvrzení"
        description="Platby z banky, u kterých si aplikace není jistá, ke které faktuře patří."
      />
      {query.isPending && <p className="m-0 text-sm text-muted-foreground">Načítám platby…</p>}
      {query.error && (
        <p className="m-0 text-sm text-destructive">
          {query.error instanceof Error ? query.error.message : 'Načtení plateb selhalo'}
        </p>
      )}
      {query.data?.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <BadgeCheck className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="m-0 text-muted-foreground">Nic nečeká na potvrzení.</p>
          </CardContent>
        </Card>
      )}
      {query.data?.map((payment) => <PaymentCard key={payment.id} payment={payment} />)}
    </div>
  );
}
