import am from '../../../../messages/am/masterdata.json';
import en from '../../../../messages/en/masterdata.json';
import hi from '../../../../messages/hi/masterdata.json';
import om from '../../../../messages/om/masterdata.json';
import { buildWords, type ColumnLabels, type ImportWords, type WordMessages } from './csv';
import { LOCALES, type Locale } from './types';

const bundle = { en, hi, am, om } as const;

/** Column headers of the CSV files in every language (`masterdata.csv.columns`). */
export const columnLabels = (): ColumnLabels => Object.fromEntries(LOCALES.map((l) => [l, bundle[l].csv.columns])) as unknown as ColumnLabels;
/** Spellings accepted in type and yes/no cells, from the same messages. */
export const importWords = (): ImportWords =>
  buildWords(Object.fromEntries(LOCALES.map((l) => [l, bundle[l] as WordMessages])) as Record<Locale, WordMessages>);

export const asLocale = (value: string | null | undefined): Locale => (LOCALES as readonly string[]).includes(value ?? '') ? (value as Locale) : 'en';
