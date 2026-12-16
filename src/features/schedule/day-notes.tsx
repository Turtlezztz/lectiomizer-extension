// Lectio's dagsbemærkninger: school-wide whole-day notes shown above each day.
// The week grid shows them in full, minimised to a count per day, or not at all;
// the phone keeps them in a sheet (DayNotesSheet) until asked for.
import { ChevronDown, ChevronRight, Eye, EyeOff, Info } from 'lucide-react';
import { cn } from '@/lib/cn';
import { fmtLongDate } from '@/lib/format';
import { Sheet } from '@/components/ui/sheet';
import { useLocalItem } from './stored';

export interface DayNote {
  date: string;
  title: string;
  /** A time span when the note isn't for the whole day. */
  when: string;
  details: string;
}

export type NotesMode = 'open' | 'compact' | 'hidden';
export interface NotesControl {
  mode: NotesMode;
  set: (mode: NotesMode) => void;
}

export function useDayNotesMode(): NotesControl {
  const [mode, set] = useLocalItem<NotesMode>('scheduleDayNotes', 'open');
  return { mode, set };
}

const noteText = (n: DayNote) => [n.when, n.title, n.details].filter(Boolean).join(' · ');
const noteKey = (n: DayNote) => n.title + n.when + n.details;
const countText = (n: number) => `${n} ${n === 1 ? 'dagsnote' : 'dagsnoter'}`;
const iconButton = 'rounded p-0.5 text-fg-subtle hover:bg-surface-2 hover:text-fg mobile:p-2.5 mobile:[&_svg]:size-4 print:hidden [&_svg]:size-3.5';

function Toggles({ control }: { control: NotesControl }) {
  const open = control.mode === 'open';
  return (
    <span className="flex items-center gap-0.5">
      <button type="button" className={iconButton} onClick={() => control.set(open ? 'compact' : 'open')} aria-expanded={open} aria-label={open ? 'Minimér dagsnoter' : 'Udvid dagsnoter'} title={open ? 'Minimér dagsnoter' : 'Udvid dagsnoter'}>
        {open ? <ChevronDown /> : <ChevronRight />}
      </button>
      <button type="button" className={iconButton} onClick={() => control.set('hidden')} aria-label="Skjul dagsnoter" title="Skjul dagsnoter">
        <EyeOff />
      </button>
    </span>
  );
}

/** The week grid's notes row: the toggles in the time axis, then one cell per day. */
export function WeekNotesRow({ days, control, cols }: { days: { index: number; date?: Date; notes?: DayNote[] }[]; control: NotesControl; cols: React.CSSProperties }) {
  if (control.mode === 'hidden' || !days.some((d) => d.notes?.length)) return null;
  const open = control.mode === 'open';
  return (
    <div className="grid border-b border-border" style={cols}>
      <div className={cn('flex justify-end pr-1.5', open ? 'pt-1.5' : 'items-center')}>
        <Toggles control={control} />
      </div>
      {days.map((d) => {
        const notes = d.notes || [];
        const dayLabel = d.date ? fmtLongDate(d.date) : '';
        const listLabel = dayLabel ? `Dagsnoter for ${dayLabel}` : 'Dagsnoter';
        if (!open) {
          return (
            <button
              key={d.index}
              type="button"
              onClick={() => control.set('open')}
              aria-label={notes.length ? `${countText(notes.length)}${dayLabel ? ` for ${dayLabel}` : ''} – udvid` : undefined}
              title={notes.map(noteText).join('\n')}
              className="flex items-center gap-1 border-l border-border px-2 py-1 text-left text-[11.5px] text-fg-subtle hover:bg-surface-2 hover:text-fg-muted disabled:pointer-events-none"
              disabled={!notes.length}
            >
              {notes.length > 0 && <><Info aria-hidden className="size-3 shrink-0" /> {countText(notes.length)}</>}
            </button>
          );
        }
        return (
          <ul key={d.index} aria-label={listLabel} className="flex min-w-0 flex-col gap-1 border-l border-border px-1.5 py-1.5">
            {notes.map((n) => (
              <li key={noteKey(n)} title={noteText(n)} className="flex min-w-0 items-start gap-1 rounded-md bg-surface-2 px-1.5 py-0.5 text-[11.5px] leading-[1.4] text-fg-muted">
                <Info aria-hidden className="mt-[2px] size-3 shrink-0 text-fg-subtle" />
                <span className="min-w-0 truncate">
                  {n.when && <span className="tabular-nums text-fg-subtle">{n.when} · </span>}
                  {n.title}
                </span>
              </li>
            ))}
          </ul>
        );
      })}
    </div>
  );
}

/** In the badge row while the notes are hidden: brings them back. */
export function HiddenNotesBadge({ count, control }: { count: number; control: NotesControl }) {
  if (control.mode !== 'hidden' || !count) return null;
  return (
    <button
      type="button"
      onClick={() => control.set('open')}
      title="Vis dagsnoter igen"
      className="inline-flex h-5 items-center gap-1 rounded-full border border-dashed border-border-strong px-2 text-[11.5px] font-medium text-fg-muted tabular-nums hover:bg-surface-2 hover:text-fg mobile:h-8 mobile:px-3 mobile:text-[13px] print:hidden [&_svg]:size-3"
    >
      <Eye /> {countText(count)} skjult
    </button>
  );
}

/**
 * The phone's day notes: out of the way until asked for, then a sheet with the
 * week's notes by day. `focus` (a day index) is listed first.
 */
export function DayNotesSheet({ days, open, onOpenChange, focus }: { days: { index: number; date: Date; notes?: DayNote[] }[]; open: boolean; onOpenChange: (open: boolean) => void; focus?: number | null }) {
  const withNotes = days.filter((d) => d.notes?.length);
  const ordered = focus == null ? withNotes : [...withNotes.filter((d) => d.index === focus), ...withNotes.filter((d) => d.index !== focus)];
  const count = withNotes.reduce((n, d) => n + d.notes!.length, 0);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Dagsnoter" description={`${countText(count)} i ugen`}>
      <div className="space-y-4 px-4 py-3">
        {ordered.map((d) => (
          <section key={d.index}>
            <h3 className="mb-1.5 text-[13px] font-medium text-fg-muted">
              {d.date.toLocaleDateString('da-DK', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (c) => c.toLocaleUpperCase('da'))}
            </h3>
            <ul className="space-y-1.5">
              {d.notes!.map((n) => (
                <li key={noteKey(n)} className="flex gap-2 rounded-xl bg-surface-2 px-3 py-2 text-[14px] text-fg">
                  <Info aria-hidden className="mt-[3px] size-4 shrink-0 text-fg-subtle" />
                  <span className="min-w-0 whitespace-pre-line">
                    {n.when && <span className="tabular-nums text-fg-muted">{n.when} · </span>}
                    {n.title}
                    {n.details && <span className="mt-0.5 block text-[13px] text-fg-muted">{n.details}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Sheet>
  );
}
