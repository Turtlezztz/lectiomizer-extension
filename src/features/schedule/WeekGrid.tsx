import type { CSSProperties } from 'react';
import { BookOpen, Lock, StickyNote } from 'lucide-react';
import { cn } from '@/lib/cn';
import { fmtLongDate, fmtTime } from '@/lib/format';
import { subjectColor } from '@/lib/subjects';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { hourRange, layoutDay, splitPerson, type Lesson } from './lessons';
import { LessonHover, LessonLink } from './LessonLink';
import { dayKey, WEEKDAYS_SHORT } from './week';
import { minText, minutesText, type Span } from './free-time';
import { hoursText, loadRatio, type DayLoad } from './workload';
import { WeekNotesRow, type DayNote, type NotesControl } from './day-notes';
import { PRIVATE_COLOR, useAppointmentOpener } from './appointments';

export const HOUR_PX = 68;
const PX_PER_MIN = HOUR_PX / 60;
const AXIS_W = 60;
const pad = (n: number) => String(n).padStart(2, '0');

export interface Day {
  date: Date;
  index: number; // 0 = Monday
  lessons: Lesson[];
  /** Someone else's lessons that day, when comparing schedules. */
  compare?: Lesson[];
  /** Free stretches to mark: mellemtimer, or (when comparing) time both are free. */
  free?: Span[];
  /** Elevtimer of assignments due that day; undefined when not shown. */
  load?: DayLoad | null;
  /** Lectio's dagsbemærkninger for the day (school-wide whole-day notes). */
  notes?: DayNote[];
}

/** Thin bar of the day's elevtimer under the date (empty but reserved when nothing is due). */
export function LoadBar({ load, className }: { load: DayLoad | null; className?: string }) {
  if (!load || !load.hours) return <span aria-hidden className={cn('block h-1 w-10', className)} />;
  const label = `${hoursText(load.hours)} elevtid afleveres: ${load.items.map((i) => `${i.title}${i.hold ? ` (${i.hold})` : ''} ${hoursText(i.hours)}`).join(', ')}`;
  const heavy = load.hours >= 4;
  return (
    <span role="img" aria-label={label} title={label} className={cn('block h-1 w-10 overflow-hidden rounded-full bg-surface-3', className)}>
      <span className={cn('block h-full rounded-full', heavy ? 'bg-warning' : 'bg-fg-subtle/70')} style={{ width: `${Math.max(12, loadRatio(load.hours) * 100)}%` }} />
    </span>
  );
}

function DayHeader({ day, today }: { day: Day; today: boolean }) {
  return (
    <div className={cn('flex flex-col items-center gap-0.5 border-l border-border py-2.5', today && 'text-accent-soft-fg')}>
      <span className={cn('text-[11.5px] font-medium tracking-wide uppercase', today ? 'text-accent' : 'text-fg-subtle')}>{WEEKDAYS_SHORT[day.index]}</span>
      <span
        className={cn(
          'flex size-8 items-center justify-center rounded-full text-[17px] font-semibold tabular-nums tracking-[-0.02em]',
          today ? 'bg-accent text-accent-fg shadow-sm' : 'text-fg',
        )}
      >
        {day.date.getDate()}
      </span>
      {day.load !== undefined && <LoadBar load={day.load} className="mt-1" />}
    </div>
  );
}

/** A free stretch in a day column: a quiet dashed mellemtime, or a green "I har begge fri" when comparing. */
export function FreeBand({ span, from, common }: { span: Span; from: number; common: boolean }) {
  const top = (span.startMin - from * 60) * PX_PER_MIN;
  const height = (span.endMin - span.startMin) * PX_PER_MIN - 3;
  const range = `${minText(span.startMin)}–${minText(span.endMin)}`;
  const label = common ? `I har begge fri ${range}` : `Mellemtime ${range} (${minutesText(span.endMin - span.startMin)})`;
  return (
    <div
      title={label}
      aria-label={label}
      role="note"
      className={cn(
        'absolute inset-x-[3px] flex flex-col items-center justify-center overflow-hidden rounded-[9px] px-1 text-center text-[11px] leading-tight',
        common ? 'lx-free-common bg-success-soft text-success-soft-fg ring-1 ring-success/30' : 'lx-free-gap border border-dashed border-border-strong text-fg-subtle',
      )}
      style={{ top, height }}
    >
      {height >= 18 && <span className="truncate font-medium">{common ? 'I har begge fri' : `${minutesText(span.endMin - span.startMin)} fri`}</span>}
      {common && height >= 34 && <span className="truncate tabular-nums opacity-80">{range}</span>}
    </div>
  );
}

/** The other person's lesson in the comparison lane: muted, name and room only. */
export function CompareBlock({ lesson, from }: { lesson: Lesson; from: number }) {
  const c = subjectColor(lesson.hold);
  const top = (lesson.startMin - from * 60) * PX_PER_MIN;
  const height = Math.max(18, (lesson.endMin - lesson.startMin) * PX_PER_MIN - 3);
  const cancelled = lesson.status === 'cancelled';
  const room = lesson.rooms.join(', ');
  const label = `${lesson.name}, ${fmtTime(lesson.startDate)}–${fmtTime(lesson.endDate)}${room ? `, ${room}` : ''}${cancelled ? ' (aflyst)' : ''}`;
  return (
    <div
      title={label}
      aria-label={label}
      className={cn('absolute inset-x-[2px] overflow-hidden rounded-[7px] border border-border bg-surface-2 py-1 pr-1 pl-2 text-[11px] leading-tight text-fg-muted', cancelled && 'line-through opacity-50')}
      style={{ top, height }}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-[3px]" style={{ background: c.bar }} />
      <span className="block truncate font-semibold">{lesson.heading}</span>
      {height >= 34 && room && <span className="block truncate opacity-80">{room}</span>}
    </div>
  );
}

export function LessonBlock({ lesson, col, cols, from }: { lesson: Lesson; col: number; cols: number; from: number }) {
  const own = lesson.private;
  const c = own ? PRIVATE_COLOR : subjectColor(lesson.hold);
  const top = (lesson.startMin - from * 60) * PX_PER_MIN;
  const height = Math.max(22, (lesson.endMin - lesson.startMin) * PX_PER_MIN - 3);
  const cancelled = lesson.status === 'cancelled';
  const changed = lesson.status === 'changed';
  const size = height >= 76 ? 'lg' : height >= 44 ? 'md' : 'sm';
  const room = lesson.rooms.join(', ');
  const teacher = lesson.teachers.map((t) => splitPerson(t).code).join(', ');
  const style: CSSProperties = {
    top,
    height,
    left: `calc(${(col / cols) * 100}% + 3px)`,
    width: `calc(${100 / cols}% - ${cols > 1 ? 4 : 6}px)`,
    backgroundColor: c.bg,
    color: c.fg,
    ...(cancelled && {
      backgroundImage: `repeating-linear-gradient(135deg, transparent 0 7px, color-mix(in oklch, ${c.bar} 16%, transparent) 7px 14px)`,
    }),
  };
  // Line budget: the title gets every line the block has room for, the hold(s) one or two below it,
  // and the bottom row (time, room, teacher, status) the rest.
  const metaH = size === 'lg' ? 32 : size === 'md' ? 16 : 0;
  const body = height - 12 - metaH;
  const groupLines = lesson.group && size !== 'sm' ? (body >= 110 ? 2 : 1) : 0;
  const titleLines = Math.max(1, Math.floor((body - groupLines * 14.5) / 17));
  const icons = (lesson.hasHomework || lesson.hasNote || own) && (
    <span className="flex shrink-0 items-center gap-1">
      {own && <Lock aria-label="Privat aftale" className="size-3.5 opacity-70" />}
      {lesson.hasHomework && <BookOpen aria-label="Lektier" className="size-3.5 opacity-80" />}
      {lesson.hasNote && <StickyNote aria-label="Note" className="size-3.5 opacity-80" />}
    </span>
  );
  const badge = changed ? (
    <span className="shrink-0 rounded-full bg-accent px-1.5 text-[10px] leading-4 font-semibold text-accent-fg">Ændret</span>
  ) : cancelled ? (
    <span className="shrink-0 rounded-full bg-danger px-1.5 text-[10px] leading-4 font-semibold text-white">Aflyst</span>
  ) : null;
  const clamp = (lines: number): CSSProperties => ({ display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines, overflow: 'hidden' });
  return (
    <LessonHover lesson={lesson}>
      <LessonLink
        lesson={lesson}
        style={style}
        className={cn(
          'group absolute flex flex-col overflow-hidden rounded-[9px] py-1.5 pr-1.5 pl-2.5 text-left shadow-card transition-[box-shadow,transform,opacity] duration-150 hover:z-20 hover:-translate-y-px hover:shadow-pop focus-visible:z-20',
          changed && 'ring-2 ring-accent ring-offset-1 ring-offset-surface',
          cancelled && 'opacity-80 hover:opacity-95',
          own && 'border border-dashed border-control-border shadow-none',
          size === 'sm' && 'justify-center py-0',
        )}
      >
        <span aria-hidden className="absolute inset-y-0 left-0 w-[3px]" style={{ background: c.bar }} />
        {size === 'sm' ? (
          <span className="flex min-w-0 items-center gap-1">
            <span className={cn('min-w-0 flex-1 truncate text-[12.5px] leading-[1.35] font-semibold', cancelled && 'line-through decoration-1')}>
              {lesson.heading}
              {room && <span className="font-normal opacity-90"> · {room}</span>}
            </span>
            {icons}
          </span>
        ) : (
          <>
            <span className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <span
                className={cn('text-[12.5px] leading-[1.35] font-semibold [overflow-wrap:anywhere]', cancelled && 'line-through decoration-1')}
                style={clamp(titleLines)}
              >
                {lesson.heading}
              </span>
              {groupLines > 0 && (
                <span className="text-[11px] leading-[1.3] opacity-90 [overflow-wrap:anywhere]" style={clamp(groupLines)}>
                  {lesson.group}
                </span>
              )}
            </span>
            <span className="flex shrink-0 items-end gap-1 pt-0.5">
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5 text-[11.5px] leading-[1.35] opacity-90">
                <span className="tabular-nums">
                  {fmtTime(lesson.startDate)}
                  {size === 'lg' && `–${fmtTime(lesson.endDate)}`}
                </span>
                {room && <span className="truncate font-medium">{room}</span>}
                {size === 'lg' && teacher && <span className="truncate">{teacher}</span>}
              </span>
              {(icons || badge) && (
                <span className="flex shrink-0 items-center gap-1 pb-px">
                  {icons}
                  {badge}
                </span>
              )}
            </span>
          </>
        )}
      </LessonLink>
    </LessonHover>
  );
}

export function NowLine({ now, from, to, label }: { now: Date; from: number; to: number; label?: boolean }) {
  const mins = now.getHours() * 60 + now.getMinutes();
  if (mins < from * 60 || mins > to * 60) return null;
  const top = (mins - from * 60) * PX_PER_MIN;
  if (label) {
    return (
      <span className="absolute right-1.5 z-10 -translate-y-1/2 rounded-full bg-accent px-1.5 text-[10.5px] leading-[18px] font-semibold text-accent-fg tabular-nums shadow-sm" style={{ top }}>
        {fmtTime(now)}
      </span>
    );
  }
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 z-30" style={{ top }}>
      <div className="h-[2px] -translate-y-1/2 bg-accent" />
      <div className="absolute -top-[5px] -left-[5px] size-[10px] rounded-full bg-accent ring-2 ring-surface" />
    </div>
  );
}

const gridCols = (days: number) => ({ gridTemplateColumns: `${AXIS_W}px repeat(${days}, minmax(0, 1fr))` });

function Grid({ days, from, to, children, header, notes }: { days: number; from: number; to: number; header: React.ReactNode; notes?: React.ReactNode; children: React.ReactNode }) {
  const cols = gridCols(days);
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return (
    <Card className="relative">
      <div className="sticky top-0 z-40 grid rounded-t-xl border-b border-border bg-surface/90 backdrop-blur-md mobile:top-[var(--chrome-top)]" style={cols}>
        <div />
        {header}
      </div>
      {notes}
      <div className="relative grid pt-3 pb-4" style={cols}>
        {/* hour lines spanning all day columns */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-3" style={{ left: AXIS_W }}>
          {hours.map((h) => (
            <div key={h} className="absolute inset-x-0 border-t border-border" style={{ top: (h - from) * HOUR_PX }} />
          ))}
          {hours.slice(0, -1).map((h) => (
            <div key={`${h}h`} className="absolute inset-x-0 border-t border-dashed border-border/60" style={{ top: (h - from + 0.5) * HOUR_PX }} />
          ))}
        </div>
        <div aria-hidden className="relative" style={{ height: (to - from) * HOUR_PX }}>
          {hours.map((h) => (
            <span key={h} className="absolute right-2.5 -translate-y-1/2 text-[11px] font-medium text-fg-subtle tabular-nums" style={{ top: (h - from) * HOUR_PX }}>
              {pad(h)}:00
            </span>
          ))}
        </div>
        {children}
      </div>
    </Card>
  );
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export function WeekGrid({ days, now, compareName, notes }: { days: Day[]; now: Date; compareName?: string; notes: NotesControl }) {
  const opener = useAppointmentOpener();
  const comparing = days.some((d) => d.compare);
  const all = days.flatMap((d) => [...d.lessons, ...(d.compare || [])]);
  const [from, to] = hourRange(all);
  const todayKey = dayKey(now);
  const todayIndex = days.findIndex((d) => dayKey(d.date) === todayKey);
  return (
    <Grid
      days={days.length}
      from={from}
      to={to}
      header={days.map((d) => (
        <DayHeader key={d.index} day={d} today={dayKey(d.date) === todayKey} />
      ))}
      notes={<WeekNotesRow days={days} control={notes} cols={gridCols(days.length)} />}
    >
      {todayIndex >= 0 && (
        <div className="pointer-events-none absolute top-3 left-0" style={{ width: AXIS_W, height: (to - from) * HOUR_PX }}>
          <NowLine now={now} from={from} to={to} label />
        </div>
      )}
      {days.map((d, i) => {
        const isToday = i === todayIndex;
        const past = dayKey(d.date) < todayKey;
        return (
          <section
            key={d.index}
            aria-label={fmtLongDate(d.date)}
            className={cn('relative border-l border-border', isToday && 'bg-accent-soft/25', past && 'bg-surface-2/40')}
            style={{ height: (to - from) * HOUR_PX }}
            onDoubleClick={
              opener
                ? (e) => {
                    if (e.target !== e.currentTarget && (e.target as HTMLElement).closest('a,button')) return;
                    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                    const mins = Math.max(0, Math.min(24 * 60 - 60, Math.floor((from * 60 + y / PX_PER_MIN) / 30) * 30));
                    opener.open({ start: `${dayKey(d.date)}T${pad2(Math.floor(mins / 60))}:${pad2(mins % 60)}` });
                  }
                : undefined
            }
          >
            {(d.free || []).map((span) => (
              <FreeBand key={span.startMin} span={span} from={from} common={comparing} />
            ))}
            <div className={cn('pointer-events-none absolute inset-y-0 left-0 [&>*]:pointer-events-auto', comparing ? 'right-[36%]' : 'right-0')}>
              {layoutDay(d.lessons).map(({ item, col, cols }) => (
                <LessonBlock key={item.id} lesson={item} col={col} cols={cols} from={from} />
              ))}
            </div>
            {comparing && (
              <div role="region" className="absolute inset-y-0 right-0 left-[64%] border-l border-dashed border-border" aria-label={compareName ? `Skema for ${compareName}` : 'Sammenligning'}>
                {(d.compare || []).map((l) => (
                  <CompareBlock key={l.id} lesson={l} from={from} />
                ))}
              </div>
            )}
            {isToday && <NowLine now={now} from={from} to={to} />}
          </section>
        );
      })}
    </Grid>
  );
}

// Plausible-looking placeholder blocks while a week loads.
const GHOSTS = [
  [0, 15, 90], [0, 120, 90], [0, 300, 90],
  [1, 15, 90], [1, 210, 90],
  [2, 120, 90], [2, 245, 90], [2, 360, 60],
  [3, 15, 90], [3, 120, 90],
  [4, 15, 90], [4, 210, 90],
];

export function WeekGridSkeleton() {
  const from = 8;
  const to = 16;
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Indlæser skema…</span>
      <Grid
        days={5}
        from={from}
        to={to}
        header={Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex flex-col items-center gap-1.5 border-l border-border py-2.5">
            <Skeleton className="h-3 w-8" />
            <Skeleton className="size-7 rounded-full" />
          </div>
        ))}
      >
        {Array.from({ length: 5 }, (_, day) => (
          <div key={day} className="relative border-l border-border">
            {GHOSTS.filter(([d]) => d === day).map(([, start, len]) => (
              <div key={start} className="absolute inset-x-[3px]" style={{ top: start * PX_PER_MIN, height: len * PX_PER_MIN - 3 }}>
                <Skeleton className="size-full rounded-[9px]" />
              </div>
            ))}
          </div>
        ))}
      </Grid>
    </div>
  );
}
