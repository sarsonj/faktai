import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { RefreshCw, TriangleAlert, Unplug } from 'lucide-react';
import { toast } from 'sonner';
import {
  BANK_CONNECTION_KEY,
  BANK_PAYMENTS_KEY,
  connectBank,
  disconnectBank,
  getBankConnection,
  syncBank,
  type BankConnection,
} from '../bank-api';
import { useConfirm } from '../components/app/confirm-context';
import { PageHeader } from '../components/app/PageHeader';
import { pluralCz } from '../lib/format';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

function formatDateTime(value: string | null): string {
  return value ? new Date(value).toLocaleString('cs-CZ', { dateStyle: 'medium', timeStyle: 'short' }) : 'zatím ne';
}

const messageOf = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

export function SettingsBankPage() {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: BANK_CONNECTION_KEY, queryFn: getBankConnection });
  const [busy, setBusy] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const connection = query.data?.connection ?? null;
  const showForm = !!query.data?.available && (!connection || replacing || connection.status === 'token_invalid');

  const run = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      toast.error(messageOf(err, fallback));
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: BANK_CONNECTION_KEY });
      void queryClient.invalidateQueries({ queryKey: BANK_PAYMENTS_KEY });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['invoice'] });
    }
  };

  const onConnect = (token: string) =>
    run(async () => {
      await connectBank(token);
      setReplacing(false);
      toast.success('Účet je připojený a platby jsou zkontrolované.');
    }, 'Připojení banky selhalo');

  const onSync = () =>
    run(async () => {
      const { paid, suggested } = await syncBank();
      const parts = [
        paid > 0 && `uhrazeno: ${pluralCz(paid, 'faktura', 'faktury', 'faktur')}`,
        suggested > 0 && `k potvrzení: ${pluralCz(suggested, 'platba', 'platby', 'plateb')}`,
      ].filter(Boolean);
      toast.success(parts.length > 0 ? `Zkontrolováno, ${parts.join(', ')}.` : 'Zkontrolováno, nic nového.');
    }, 'Kontrola plateb selhala');

  const onDisconnect = async () => {
    const ok = await confirm({
      title: 'Odpojit banku?',
      description: 'Token se smaže a platby se přestanou kontrolovat. Uhrazené faktury zůstanou uhrazené.',
      confirmLabel: 'Odpojit',
      destructive: true,
    });
    if (!ok) return;
    await run(async () => {
      await disconnectBank();
      setReplacing(false);
      toast.success('Banka je odpojená.');
    }, 'Odpojení banky selhalo');
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Banka"
        description="Aplikace každou hodinu zkontroluje příchozí platby na účtu Fio a označí uhrazené faktury."
      />
      {query.isPending && <p className="m-0 text-sm text-muted-foreground">Načítám…</p>}
      {query.error && (
        <p className="m-0 text-sm text-destructive">{messageOf(query.error, 'Načtení napojení banky selhalo')}</p>
      )}
      {query.data && !query.data.available && (
        <p className="m-0 text-sm text-muted-foreground">Napojení banky není na serveru zapnuté.</p>
      )}

      {connection && (
        <ConnectionCard
          connection={connection}
          busy={busy}
          canSync={!!query.data?.available && connection.status === 'active'}
          onSync={() => void onSync()}
          onReplace={showForm || !query.data?.available ? null : () => setReplacing(true)}
          onDisconnect={() => void onDisconnect()}
        />
      )}

      {showForm && (
        <TokenForm
          title={connection ? 'Nový token' : 'Připojit účet Fio'}
          busy={busy}
          onSubmit={(token) => void onConnect(token)}
          onCancel={replacing ? () => setReplacing(false) : null}
        />
      )}
    </div>
  );
}

function ConnectionCard({
  connection,
  busy,
  canSync,
  onSync,
  onReplace,
  onDisconnect,
}: {
  connection: BankConnection;
  busy: boolean;
  canSync: boolean;
  onSync: () => void;
  onReplace: (() => void) | null;
  onDisconnect: () => void;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-5">
        <dl className="m-0 flex flex-wrap gap-x-10 gap-y-3 text-sm">
          <div>
            <dt className="text-muted-foreground">Účet</dt>
            <dd className="m-0 mt-1 text-base font-semibold tabular-nums">
              {connection.accountNumber}/{connection.bankCode}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Token</dt>
            <dd className="m-0 mt-1 font-mono">…{connection.tokenHint}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Poslední úspěšná kontrola</dt>
            <dd className="m-0 mt-1">{formatDateTime(connection.lastSuccessAt)}</dd>
          </div>
        </dl>

        {connection.lastError && (
          <p className="m-0 flex items-start gap-2 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              {connection.status === 'token_invalid'
                ? `${connection.lastError} Platby se nekontrolují.`
                : `Poslední kontrola (${formatDateTime(connection.lastCheckedAt)}) se nepovedla: ${connection.lastError} Zkusíme to znovu za hodinu.`}
            </span>
          </p>
        )}
        {!connection.matchesInvoiceAccount && (
          <p className="m-0 flex items-start gap-2 text-sm">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>
              Na fakturách máte jiný účet. Zkontrolujte ho v{' '}
              <Link to="/settings/subject" className="text-primary">
                nastavení subjektu
              </Link>
              , jinak se platby nemusí najít.
            </span>
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || !canSync} onClick={onSync}>
            <RefreshCw />
            Zkontrolovat teď
          </Button>
          {onReplace && (
            <Button variant="outline" disabled={busy} onClick={onReplace}>
              Vyměnit token
            </Button>
          )}
          <Button variant="ghost" disabled={busy} onClick={onDisconnect} className="text-destructive sm:ml-auto">
            <Unplug />
            Odpojit
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function TokenForm({
  title,
  busy,
  onSubmit,
  onCancel,
}: {
  title: string;
  busy: boolean;
  onSubmit: (token: string) => void;
  onCancel: (() => void) | null;
}) {
  const [token, setToken] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (token.trim()) onSubmit(token.trim());
  };
  return (
    <Card>
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <h2 className="m-0 text-base font-semibold">{title}</h2>
          <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5 text-sm text-muted-foreground">
            <li>Ve Fio internetbankingu otevřete Nastavení → API a přidejte nový token.</li>
            <li>
              Zvolte právo <strong className="text-foreground">Sledování účtu</strong>. Právo zadávat platby aplikace
              nepotřebuje, nedávejte jí ho.
            </li>
            <li>
              Zapněte <strong className="text-foreground">automatické prodlužování</strong>, jinak token skončí
              nejpozději za 180 dní.
            </li>
            <li>Token potvrďte v bance, počkejte 5 minut a vložte ho sem.</li>
          </ol>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-2">
          <Label htmlFor="fio-token">Token</Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id="fio-token"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={token}
              onChange={(event) => setToken(event.target.value)}
              className="min-w-60 flex-1 font-mono"
            />
            <Button type="submit" disabled={busy || !token.trim()}>
              {busy ? 'Ověřuji…' : 'Připojit'}
            </Button>
            {onCancel && (
              <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
                Zrušit
              </Button>
            )}
          </div>
          <p className="m-0 text-sm text-muted-foreground">
            {busy
              ? 'Čekám na odpověď z Fia, může to trvat i půl minuty.'
              : 'Token se uloží šifrovaně a už se nikde nezobrazí. Ukládají se jen platby, které patří k fakturám.'}
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
