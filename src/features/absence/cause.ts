// Registering an absence cause from the app: load Lectio's own "Angiv
// fraværsårsag" form (fravaer_aarsag.aspx) for the registration and post it
// back with the chosen cause, exactly as clicking "Gem" in Lectio would.
import { useQuery } from '@tanstack/react-query';
import { getPage, postback } from '@/lib/lectio/client';
import { readAbsenceCauseForm } from '@/lib/lectio/readers/absence.js';

export interface AbsenceCauseForm {
  reasons: string[];
  reason: string;
  note: string;
  noteMax: number | null;
  reasonField: string;
  noteField: string | null;
  save: { target: string; argument: string };
  errors: string[];
}

export const readCauseForm = (doc: Document) => readAbsenceCauseForm(doc) as AbsenceCauseForm;

/** The causes the school offers (and the current cause), from one registration's form. */
export function useCauseForm(url: string | null) {
  return useQuery({
    queryKey: ['absence-cause-form', url],
    enabled: !!url,
    staleTime: 5 * 60_000,
    queryFn: async () => readCauseForm(await getPage(url!)),
  });
}

/** Save a cause (and optional comment) for one registration. Throws Lectio's message when it refuses. */
export async function saveAbsenceCause(url: string, reason: string, note: string): Promise<void> {
  const doc = await getPage(url);
  const form = readCauseForm(doc);
  if (!form.reasons.includes(reason)) throw new Error(`Lectio tilbyder ikke årsagen "${reason}" her`);
  const fields: Record<string, string> = { [form.reasonField]: reason };
  if (form.noteField) fields[form.noteField] = note;
  const result = await postback(doc, { ...form.save, fields });
  // Saved: Lectio leaves the form (back to the absence page). Still on it: either
  // it kept the values (also saved) or it shows why it refused.
  if (!result.querySelector(`select[name="${CSS.escape(form.reasonField)}"]`)) return;
  const after = readCauseForm(result);
  if (after.reason === reason && after.errors.length === 0) return;
  throw new Error(after.errors[0] || 'Lectio gemte ikke fraværsårsagen. Prøv igen, eller åbn modulet i Lectio.');
}
