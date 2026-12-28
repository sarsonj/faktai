import { useState } from 'react';
import { searchRegistryCompanies } from '../../registry-api';
import type { RegistryCompanyResult } from '../../types';
import type { Suggestion } from './SuggestInput';

/** Značka posledního řádku našeptávače názvu: „Hledat v ARES“. */
export const ARES_SEARCH = Symbol('ares-search');

/**
 * Načtení firmy z ARES (CR-0069, Gestalt: blízkost) – tlačítko u pole IČO
 * a hledání podle názvu jako poslední položka našeptávače.
 */
export type OnApply = (item: RegistryCompanyResult) => void;

export function useAresLookup() {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [results, setResults] = useState<RegistryCompanyResult[]>([]);

  const run = async (term: string, onApply: OnApply | null) => {
    const applySingle = onApply !== null;
    const trimmed = term.trim();
    if (!trimmed) {
      setMessage(applySingle ? 'Nejdřív vyplňte IČO.' : 'Zadejte název.');
      return;
    }
    setLoading(true);
    setMessage(null);
    setResults([]);
    try {
      const items = await searchRegistryCompanies(trimmed);
      if (onApply && items.length === 1) {
        onApply(items[0]);
      } else {
        setResults(items);
        if (items.length === 0) setMessage('V ARES nebyl nalezen žádný záznam.');
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Vyhledání v ARES selhalo.');
    } finally {
      setLoading(false);
    }
  };

  const apply = (item: RegistryCompanyResult, onApply: OnApply) => {
    onApply(item);
    setResults([]);
    setMessage(null);
  };

  return {
    loading,
    message,
    results,
    apply,
    byIco: (ico: string, onApply: OnApply) => void run(ico, onApply),
    byName: (name: string) => void run(name, null),
  };
}

export type AresLookup = ReturnType<typeof useAresLookup>;

/** Poslední položka našeptávače názvu. */
export function aresSuggestion(name: string): Suggestion<typeof ARES_SEARCH> | null {
  if (name.trim().length < 3) return null;
  return {
    key: 'ares-search',
    value: ARES_SEARCH,
    label: `Hledat „${name.trim()}“ v ARES`,
    detail: 'veřejný registr firem',
  };
}
