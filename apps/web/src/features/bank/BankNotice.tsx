import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Landmark, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BANK_CONNECTION_KEY, BANK_PAYMENTS_KEY, getBankConnection, listBankPayments } from '../../bank-api';
import { pluralCz } from '../../lib/format';

const LINK_CLASS =
  'flex items-center gap-3 rounded-lg border px-4 py-3 text-sm font-medium text-foreground no-underline transition-colors';

/** Pruh nad seznamem faktur – ukáže se, jen když je s platbami co řešit (CR-0070). */
export function BankNotice() {
  const connection = useQuery({ queryKey: BANK_CONNECTION_KEY, queryFn: getBankConnection }).data?.connection;
  const payments = useQuery({
    queryKey: BANK_PAYMENTS_KEY,
    queryFn: listBankPayments,
    enabled: !!connection,
  }).data;
  const count = connection ? (payments?.length ?? 0) : 0;
  const tokenInvalid = connection?.status === 'token_invalid';
  if (!tokenInvalid && count === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      {tokenInvalid && (
        <Link to="/settings/bank" className={`${LINK_CLASS} border-destructive/40 bg-destructive/5 hover:bg-destructive/10`}>
          <TriangleAlert className="size-4 shrink-0 text-destructive" aria-hidden="true" />
          <span className="flex-1">Fio token přestal platit, platby se nekontrolují.</span>
          <span className="text-primary">Vložit nový</span>
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
        </Link>
      )}
      {count > 0 && (
        <Link to="/invoices/payments" className={`${LINK_CLASS} border-primary/30 bg-primary/5 hover:bg-primary/10`}>
          <Landmark className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="flex-1">
            {pluralCz(count, 'platba čeká', 'platby čekají', 'plateb čeká')} na potvrzení
          </span>
          <span className="text-primary">Zkontrolovat</span>
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
