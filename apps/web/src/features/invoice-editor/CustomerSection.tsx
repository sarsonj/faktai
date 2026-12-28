import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CUSTOMERS_QUERY_KEY, listCustomers } from '../../catalog-api';
import { matchesSearch, normalizeSearchText } from '../../lib/format';
import type { Customer, RegistryCompanyResult } from '../../types';
import { SuggestInput, type Suggestion } from '../../components/app/SuggestInput';
import { AresIcoButton, AresResults } from '../../components/app/AresLookup';
import { ARES_SEARCH, aresSuggestion, useAresLookup } from '../../components/app/ares-lookup';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { EditorState } from './editor-state';
import { Field } from '../../components/app/Field';

type CustomerFields = Pick<
  EditorState,
  | 'customerName'
  | 'customerIco'
  | 'customerDic'
  | 'customerStreet'
  | 'customerCity'
  | 'customerPostalCode'
  | 'customerCountryCode'
>;

export type { CustomerFields };

export function CustomerSection({
  value,
  readOnly,
  onChange,
  embedded = false,
}: {
  value: CustomerFields;
  readOnly: boolean;
  onChange: (patch: Partial<CustomerFields>) => void;
  /** Bez karty a bez nabídky z adresáře – pro formulář samotného adresáře (CR-0066). */
  embedded?: boolean;
}) {
  const customersQuery = useQuery({
    queryKey: CUSTOMERS_QUERY_KEY,
    queryFn: listCustomers,
    enabled: !readOnly && !embedded,
  });

  // Nabídka z adresáře (CR-0066): podle názvu, IČO nebo města; prázdné pole ukáže naposledy fakturované.
  const customerSuggestions = useMemo<Suggestion<Customer>[]>(() => {
    const typed = value.customerName;
    const matches = (customersQuery.data ?? []).filter((customer) =>
      matchesSearch([customer.name, customer.ico, customer.city], typed),
    );
    if (matches.length === 1 && normalizeSearchText(matches[0].name) === normalizeSearchText(typed)) return [];
    return matches.slice(0, 8).map((customer) => ({
      key: customer.id,
      value: customer,
      label: customer.name,
      detail: [customer.ico ? `IČO ${customer.ico}` : null, customer.city].filter(Boolean).join(' · '),
    }));
  }, [customersQuery.data, value.customerName]);

  const applyCustomer = (customer: Customer) => {
    onChange({
      customerName: customer.name,
      customerIco: customer.ico ?? '',
      customerDic: customer.dic ?? '',
      customerStreet: customer.street,
      customerCity: customer.city,
      customerPostalCode: customer.postalCode,
      customerCountryCode: customer.countryCode,
    });
  };

  const ares = useAresLookup();
  const applyAres = (item: RegistryCompanyResult) =>
    onChange({
      customerName: item.name || value.customerName,
      customerIco: item.ico || value.customerIco,
      customerDic: item.dic ?? '',
      customerStreet: item.street || value.customerStreet,
      customerCity: item.city || value.customerCity,
      customerPostalCode: item.postalCode || value.customerPostalCode,
      customerCountryCode: item.countryCode || value.customerCountryCode,
    });

  const nameSuggestions: Suggestion<Customer | typeof ARES_SEARCH>[] = readOnly
    ? []
    : [...customerSuggestions, ...[aresSuggestion(value.customerName)].filter((s) => s !== null)];

  const content = (
    <>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-6">
          <Field
            id="customer-name"
            label="Název / jméno"
            hint={
              readOnly
                ? undefined
                : embedded
                  ? 'Začněte psát a můžete firmu vyhledat v ARES.'
                  : 'Začněte psát a vyberte odběratele z adresáře, nebo ho vyhledejte v ARES.'
            }
            className="sm:col-span-6"
          >
            <SuggestInput
              id="customer-name"
              required
              disabled={readOnly}
              value={value.customerName}
              onChange={(event) => onChange({ customerName: event.target.value })}
              suggestions={nameSuggestions}
              onPick={(picked) => (picked === ARES_SEARCH ? ares.byName(value.customerName) : applyCustomer(picked))}
              heading={customerSuggestions.length > 0 ? 'Adresář odběratelů' : undefined}
            />
          </Field>
          {!readOnly && ares.results.length + (ares.message ? 1 : 0) > 0 && (
            <div className="sm:col-span-6">
              <AresResults lookup={ares} onApply={applyAres} />
            </div>
          )}
          <Field id="customer-ico" label="IČO" className="sm:col-span-3">
            <div className="flex gap-2">
              <Input
                id="customer-ico"
                disabled={readOnly}
                inputMode="numeric"
                value={value.customerIco}
                onChange={(event) => onChange({ customerIco: event.target.value.replace(/\s+/g, '') })}
              />
              {!readOnly && <AresIcoButton lookup={ares} ico={value.customerIco} onApply={applyAres} />}
            </div>
          </Field>
          <Field id="customer-dic" label="DIČ" className="sm:col-span-3">
            <Input
              id="customer-dic"
              disabled={readOnly}
              value={value.customerDic}
              onChange={(event) => onChange({ customerDic: event.target.value })}
            />
          </Field>
          <Field id="customer-street" label="Ulice a číslo" className="sm:col-span-6">
            <Input
              id="customer-street"
              required
              disabled={readOnly}
              value={value.customerStreet}
              onChange={(event) => onChange({ customerStreet: event.target.value })}
            />
          </Field>
          <Field id="customer-city" label="Město" className="sm:col-span-3">
            <Input
              id="customer-city"
              required
              disabled={readOnly}
              value={value.customerCity}
              onChange={(event) => onChange({ customerCity: event.target.value })}
            />
          </Field>
          <Field id="customer-zip" label="PSČ" className="sm:col-span-2">
            <Input
              id="customer-zip"
              required
              disabled={readOnly}
              inputMode="numeric"
              value={value.customerPostalCode}
              onChange={(event) => onChange({ customerPostalCode: event.target.value.replace(/\s+/g, '') })}
            />
          </Field>
          <Field id="customer-country" label="Země" className="sm:col-span-1">
            <Input
              id="customer-country"
              required
              disabled={readOnly}
              maxLength={2}
              value={value.customerCountryCode}
              onChange={(event) =>
                onChange({ customerCountryCode: event.target.value.replace(/\s+/g, '').toUpperCase() })
              }
            />
          </Field>
        </div>
    </>
  );

  if (embedded) return <div className="flex flex-col gap-5">{content}</div>;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Odběratel</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">{content}</CardContent>
    </Card>
  );
}
