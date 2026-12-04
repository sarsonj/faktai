import { useState } from 'react';
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileCode2, Info, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { exportTaxReportXml, previewControlStatement, previewVatReturn } from '../tax-reports-api';
import type { ControlStatementPreviewSummary } from '../tax-reports-api';
import { getSubject } from '../subject-api';
import { formatMoney } from '../lib/format';
import { PageHeader } from '../components/app/PageHeader';
import type { TaxPeriodType, TaxReportType } from '../types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const MONTHS = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];

type Period = { periodType: TaxPeriodType; year: number; value: number };

function previousPeriod(periodType: TaxPeriodType): Period {
  const now = new Date();
  const year = now.getFullYear();
  if (periodType === 'month') {
    const month = now.getMonth() + 1;
    return month === 1 ? { periodType, year: year - 1, value: 12 } : { periodType, year, value: month - 1 };
  }
  const quarter = Math.floor(now.getMonth() / 3) + 1;
  return quarter === 1 ? { periodType, year: year - 1, value: 4 } : { periodType, year, value: quarter - 1 };
}

function periodLabel(period: Period): string {
  return period.periodType === 'month'
    ? `${MONTHS[period.value - 1]} ${period.year}`
    : `${period.value}. čtvrtletí ${period.year}`;
}

/** Lhůta pro podání: 25. den po skončení období. */
function filingDeadline(period: Period): string {
  const endMonth = period.periodType === 'month' ? period.value : period.value * 3;
  const deadline = new Date(period.year, endMonth, 25);
  return deadline.toLocaleDateString('cs-CZ');
}

function PreviewRow({ label, row, value }: { label: string; row: string; value: string }) {
  if (Number(value) === 0) return null;
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <dt className="text-muted-foreground">
        <span className="mr-2 inline-block w-14 text-xs whitespace-nowrap tabular-nums">ř. {row}</span>
        {label}
      </dt>
      <dd className="m-0 font-medium tabular-nums">{formatMoney(value).replace(',00', '')}</dd>
    </div>
  );
}

function money(value: string | number): string {
  return formatMoney(value).replace(',00', '');
}

function KhSection({ code, title, children }: { code: string; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <h4 className="m-0 text-sm font-semibold">
        <span className="mr-2 text-xs text-muted-foreground tabular-nums">{code}</span>
        {title}
      </h4>
      <ul className="m-0 flex list-none flex-col divide-y p-0">{children}</ul>
    </div>
  );
}

function KhRow({ label, detail, amount }: { label: string; detail?: string; amount: string }) {
  return (
    <li className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <span className="min-w-0">
        <span className="block truncate">{label}</span>
        {detail ? <span className="block truncate text-xs text-muted-foreground">{detail}</span> : null}
      </span>
      <span className="shrink-0 font-medium tabular-nums">{amount}</span>
    </li>
  );
}

function documentsLabel(count: number): string {
  if (count === 1) return '1 doklad';
  if (count >= 2 && count <= 4) return `${count} doklady`;
  return `${count} dokladů`;
}

const vatOf = (sums: { vat21: string; vat12: string }) => Number(sums.vat21) + Number(sums.vat12);
const baseOf = (sums: { base21: string; base12: string }) => Number(sums.base21) + Number(sums.base12);

/** Náhled oddílů kontrolního hlášení (stejná data jako XML export). */
export function ControlStatementPreview({ summary }: { summary: ControlStatementPreviewSummary }) {
  const empty =
    summary.a1.length + summary.a2.length + summary.a4.length + summary.b1.length + summary.b2.length === 0 &&
    !summary.a5 &&
    !summary.b3;
  if (empty) {
    return <p className="m-0 text-sm text-muted-foreground">V období nejsou žádné doklady.</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      {summary.a1.length > 0 && (
        <KhSection code="A.1" title="Vydané – přenesení daňové povinnosti">
          {summary.a1.map((row) => (
            <KhRow
              key={row.invoiceId}
              label={`${row.invoiceNumber} · ${row.customerName}`}
              detail={`DIČ ${row.customerDic} · kód ${row.reverseChargeCode}`}
              amount={`${money(row.totalWithoutVat)} základ`}
            />
          ))}
        </KhSection>
      )}
      {summary.a2.length > 0 && (
        <KhSection code="A.2" title="Přijaté z EU (daň přiznává příjemce)">
          {summary.a2.map((row) => (
            <KhRow
              key={row.documentId}
              label={`${row.documentNumber} · ${row.supplierName}`}
              detail={`${row.supplierVatId} · základ ${money(baseOf(row))}`}
              amount={`DPH ${money(vatOf(row))}`}
            />
          ))}
        </KhSection>
      )}
      {summary.a4.length > 0 && (
        <KhSection code="A.4" title="Vydané plátcům nad 10 000 Kč">
          {summary.a4.map((row) => (
            <KhRow
              key={row.invoiceId}
              label={`${row.invoiceNumber} · ${row.customerName}`}
              detail={`DIČ ${row.customerDic}`}
              amount={`${money(row.totalWithVat)} s DPH`}
            />
          ))}
        </KhSection>
      )}
      {summary.a5 && (
        <KhSection code="A.5" title="Vydané ostatní (souhrnně)">
          <KhRow
            label={documentsLabel(summary.a5.invoiceCount)}
            detail={`základ ${money(baseOf(summary.a5))}`}
            amount={`DPH ${money(vatOf(summary.a5))}`}
          />
        </KhSection>
      )}
      {summary.b1.length > 0 && (
        <KhSection code="B.1" title="Přijaté – přenesení daňové povinnosti">
          {summary.b1.map((row) => (
            <KhRow
              key={row.documentId}
              label={`${row.documentNumber} · ${row.supplierName}`}
              detail={`DIČ ${row.supplierDic}${row.reverseChargeCode ? ` · kód ${row.reverseChargeCode}` : ''} · základ ${money(baseOf(row))}`}
              amount={`DPH ${money(vatOf(row))}`}
            />
          ))}
        </KhSection>
      )}
      {summary.b2.length > 0 && (
        <KhSection code="B.2" title="Přijaté nad 10 000 Kč">
          {summary.b2.map((row) => (
            <KhRow
              key={row.documentId}
              label={`${row.documentNumber} · ${row.supplierName}`}
              detail={`DIČ ${row.supplierDic} · základ ${money(baseOf(row))}`}
              amount={`DPH ${money(vatOf(row))}`}
            />
          ))}
        </KhSection>
      )}
      {summary.b3 && (
        <KhSection code="B.3" title="Přijaté ostatní (souhrnně)">
          <KhRow
            label={documentsLabel(summary.b3.documentCount)}
            detail={`základ ${money(baseOf(summary.b3))}`}
            amount={`DPH ${money(vatOf(summary.b3))}`}
          />
        </KhSection>
      )}
    </div>
  );
}

function TaxReportsForm({ initialPeriodType }: { initialPeriodType: TaxPeriodType }) {
  const [period, setPeriod] = useState<Period>(() => previousPeriod(initialPeriodType));
  const [exporting, setExporting] = useState<TaxReportType | null>(null);
  const currentYear = new Date().getFullYear();
  const years = [currentYear, currentYear - 1, currentYear - 2];

  const preview = useQuery({
    queryKey: ['tax-preview', period],
    queryFn: () => previewVatReturn(period),
    retry: false,
  });
  const rows = preview.data?.summary.rows;
  const khPreview = useQuery({
    queryKey: ['tax-preview-kh', period],
    queryFn: () => previewControlStatement(period),
    retry: false,
  });

  const onExport = async (reportType: TaxReportType) => {
    setExporting(reportType);
    try {
      await exportTaxReportXml({ ...period, reportType });
      toast.success('XML soubor byl vygenerován a stažen.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Export XML selhal');
    } finally {
      setExporting(null);
    }
  };

  const periodValues =
    period.periodType === 'month'
      ? MONTHS.map((name, index) => ({ value: index + 1, label: `${String(index + 1).padStart(2, '0')} – ${name}` }))
      : [1, 2, 3, 4].map((q) => ({ value: q, label: `${q}. čtvrtletí` }));

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardContent className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="period-type">Období</Label>
            <Select
              value={period.periodType}
              onValueChange={(value) => setPeriod(previousPeriod(value as TaxPeriodType))}
            >
              <SelectTrigger id="period-type" className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="month">Měsíční</SelectItem>
                <SelectItem value="quarter">Čtvrtletní</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="period-value">{period.periodType === 'month' ? 'Měsíc' : 'Čtvrtletí'}</Label>
            <Select value={String(period.value)} onValueChange={(value) => setPeriod({ ...period, value: Number(value) })}>
              <SelectTrigger id="period-value" className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {periodValues.map((option) => (
                  <SelectItem key={option.value} value={String(option.value)}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="period-year">Rok</Label>
            <Select value={String(period.year)} onValueChange={(value) => setPeriod({ ...period, year: Number(value) })}>
              <SelectTrigger id="period-year" className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {years.map((year) => (
                  <SelectItem key={year} value={String(year)}>
                    {year}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p className="m-0 ml-auto flex items-center gap-2 text-sm text-muted-foreground">
            <Info className="size-4" aria-hidden="true" />
            Lhůta pro podání: {filingDeadline(period)}
          </p>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Přiznání k DPH</CardTitle>
            <CardDescription>{periodLabel(period)}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-4">
            {preview.isPending ? (
              <p className="m-0 text-sm text-muted-foreground">Počítám…</p>
            ) : preview.isError ? (
              <p className="m-0 text-sm text-destructive">
                {preview.error instanceof Error ? preview.error.message : 'Náhled se nepodařilo spočítat.'}
              </p>
            ) : rows ? (
              <>
                <p className="m-0 text-sm text-muted-foreground">
                  {preview.data.invoiceCount + preview.data.receivedDocumentCount === 0
                    ? 'V období nejsou žádné doklady.'
                    : `Z ${preview.data.invoiceCount} vydaných faktur a ${preview.data.receivedDocumentCount} přijatých dokladů`}
                </p>
                <dl className="m-0 divide-y">
                  <PreviewRow row="1" label="Daň 21 %" value={rows.r1_vat} />
                  <PreviewRow row="2" label="Daň 12 %" value={rows.r2_vat} />
                  <PreviewRow row="3–4" label="Daň z pořízení zboží z EU" value={String(Number(rows.r3_vat) + Number(rows.r4_vat))} />
                  <PreviewRow row="5–6" label="Daň ze služeb z EU" value={String(Number(rows.r5_vat) + Number(rows.r6_vat))} />
                  <PreviewRow row="10–11" label="Daň z přijatého přenesení" value={String(Number(rows.r10_vat) + Number(rows.r11_vat))} />
                  <PreviewRow row="20" label="Dodání zboží do EU" value={rows.r20_euGoods} />
                  <PreviewRow row="21" label="Služby do EU" value={rows.r21_euServices} />
                  <PreviewRow row="22" label="Vývoz" value={rows.r22_export} />
                  <PreviewRow row="25" label="Přenesení daňové povinnosti" value={rows.r25_reverseCharge} />
                  <PreviewRow row="40–41" label="Odpočet – tuzemsko" value={String(Number(rows.r40_deduction) + Number(rows.r41_deduction))} />
                  <PreviewRow row="43–44" label="Odpočet – přenesení a EU" value={String(Number(rows.r43_deduction) + Number(rows.r44_deduction))} />
                  <PreviewRow row="50" label="Osvobozená plnění" value={rows.r50_exempt} />
                  <PreviewRow row="62" label="Daň na výstupu celkem" value={rows.r62_outputVat} />
                  <PreviewRow row="63" label="Odpočet celkem" value={rows.r63_deduction} />
                  <div className="flex items-baseline justify-between gap-4 pt-2.5">
                    <dt className="font-semibold">{Number(rows.r65_excessDeduction) > 0 ? 'Nadměrný odpočet' : 'Daň k úhradě'}</dt>
                    <dd className="m-0 text-lg font-bold tabular-nums">
                      {formatMoney(Number(rows.r65_excessDeduction) > 0 ? rows.r65_excessDeduction : rows.r64_taxDue).replace(',00', '')}
                    </dd>
                  </div>
                </dl>
              </>
            ) : null}
            <Button className="mt-auto" disabled={exporting !== null} onClick={() => void onExport('vat_return')}>
              {exporting === 'vat_return' ? <Loader2 className="animate-spin" /> : <Download />}
              Stáhnout XML přiznání
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Kontrolní hlášení</CardTitle>
            <CardDescription>{periodLabel(period)}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-4">
            {khPreview.isPending ? (
              <p className="m-0 text-sm text-muted-foreground">Počítám…</p>
            ) : khPreview.isError ? (
              <p className="m-0 text-sm text-destructive">
                {khPreview.error instanceof Error ? khPreview.error.message : 'Náhled se nepodařilo spočítat.'}
              </p>
            ) : (
              <ControlStatementPreview summary={khPreview.data.summary} />
            )}
            <p className="m-0 text-xs text-muted-foreground">
              XML se před stažením ověří proti schématu finanční správy.
            </p>
            <Button
              variant="outline"
              className="mt-auto"
              disabled={exporting !== null}
              onClick={() => void onExport('control_statement')}
            >
              {exporting === 'control_statement' ? <Loader2 className="animate-spin" /> : <FileCode2 />}
              Stáhnout XML kontrolního hlášení
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function TaxReportsPage() {
  const subject = useQuery({ queryKey: ['subject'], queryFn: getSubject });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="DPH podklady" description="XML podání pro finanční úřad z vydaných faktur a přijatých dokladů." />
      {subject.isPending ? (
        <p className="m-0 text-muted-foreground">Načítám…</p>
      ) : subject.isError ? (
        <p className="m-0 text-destructive">
          {subject.error instanceof Error ? subject.error.message : 'Načtení subjektu selhalo'}
        </p>
      ) : !subject.data.isVatPayer ? (
        <Card>
          <CardContent className="flex items-center gap-3 text-sm text-muted-foreground">
            <Info className="size-5" aria-hidden="true" />
            Nejste plátce DPH – přiznání k DPH ani kontrolní hlášení nepodáváte.
          </CardContent>
        </Card>
      ) : (
        <TaxReportsForm initialPeriodType={subject.data.vatPeriodType ?? 'quarter'} />
      )}
    </div>
  );
}
