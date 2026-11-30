import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ExternalLink, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/cn';
import { saveAbsenceCause, useCauseForm } from './cause';
import { lessonWhen, type AbsenceRow } from './absence-utils';

interface Props {
  /** Registrations to give the same cause (each must have `edit`). */
  rows: AbsenceRow[];
  /** Prefill (when changing an existing cause). */
  initial?: { reason: string; comment: string };
  onCancel?: () => void;
  /** After saving (`ok` false after a partial failure), so the page can reload from Lectio. */
  onSaved: (ok: boolean) => void;
  /** Called when the user opens Lectio instead. */
  onOpenLectio?: () => void;
  className?: string;
}

/** Pick a cause + comment and save it in Lectio for one or more registrations. */
export function CauseEditor({ rows, initial, onCancel, onSaved, onOpenLectio, className }: Props) {
  const targets = rows.filter((r) => r.edit);
  const first = targets[0]?.edit ?? null;
  const form = useCauseForm(first);
  const [reason, setReason] = useState(initial?.reason ?? '');
  const [comment, setComment] = useState(initial?.comment ?? '');
  const [progress, setProgress] = useState(0);

  // Prefill from Lectio's own form when changing a single registration.
  useEffect(() => {
    if (!form.data || targets.length !== 1) return;
    if (!initial?.reason && form.data.reason) setReason(form.data.reason);
    if (!initial?.comment && form.data.note) setComment(form.data.note);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.data]);

  const save = useMutation({
    mutationFn: async () => {
      setProgress(0);
      for (const [i, row] of targets.entries()) {
        try {
          await saveAbsenceCause(row.edit!, reason, comment.trim());
        } catch (error) {
          const what = targets.length > 1 ? `${lessonWhen(row)}: ` : '';
          throw new Error(what + (error instanceof Error ? error.message : String(error)), { cause: error });
        }
        setProgress(i + 1);
      }
    },
    onSuccess: () => onSaved(true),
    onError: () => onSaved(false),
  });

  const reasons = form.data?.reasons ?? [];
  const busy = save.isPending;
  const max = form.data?.noteMax ?? 1000;
  const label = busy
    ? targets.length > 1 ? `Gemmer ${Math.min(progress + 1, targets.length)} af ${targets.length}…` : 'Gemmer…'
    : targets.length > 1 ? `Gem for ${targets.length} moduler` : 'Gem årsag';

  return (
    <form
      className={cn('space-y-2', className)}
      onSubmit={(e) => {
        e.preventDefault();
        if (reason && !busy) save.mutate();
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          disabled={busy || !reasons.length}
          aria-label="Fraværsårsag"
          className="min-w-44 [&_select]:h-8 [&_select]:text-[13px]"
        >
          <option value="" disabled>{form.isPending ? 'Henter årsager…' : 'Vælg årsag'}</option>
          {reasons.map((r) => <option key={r} value={r}>{r}</option>)}
        </Select>
        <Input
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={max}
          disabled={busy}
          placeholder="Kommentar (valgfri)"
          aria-label="Kommentar"
          className="h-8 min-w-40 flex-1 text-[13px]"
        />
        <Button type="submit" size="sm" variant="primary" className="h-8" disabled={!reason || busy || !targets.length}>
          {busy && <Loader2 className="animate-spin" />} {label}
        </Button>
        {onCancel && <Button type="button" size="sm" variant="ghost" className="h-8" onClick={onCancel} disabled={busy}>Annuller</Button>}
      </div>
      {form.error ? (
        <p className="text-[12px] text-danger">Kunne ikke hente årsagerne fra Lectio: {(form.error as Error).message}</p>
      ) : save.error ? (
        <p className="text-[12px] text-danger" role="alert">{(save.error as Error).message}</p>
      ) : null}
      {first && (
        <p className="text-[12px] text-fg-subtle">
          Gemmes direkte i Lectio.{' '}
          <a href={first} target="_blank" rel="noreferrer" onClick={onOpenLectio} className="inline-flex items-center gap-1 font-medium text-fg-muted hover:text-accent">
            Åbn i Lectio <ExternalLink className="size-3" />
          </a>
        </p>
      )}
    </form>
  );
}
