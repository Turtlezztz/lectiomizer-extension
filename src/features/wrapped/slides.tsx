// The slides of Lectio Wrapped, built from the numbers in ./stats. A slide is
// left out when its numbers aren't there (no assignments, no absence …).
import { useState, type ReactNode } from 'react';
import { CalendarX2, Coffee, Compass, Crown, Download, Footprints, HeartHandshake, LoaderCircle, RotateCcw, Share2, Sunrise, Target, Zap } from 'lucide-react';
import { cn } from '@/lib/cn';
import { fmtNumber, type AssignmentStats, type LessonStats, type Persona } from './stats';
import { Rise, useCountUp, type Slide, type Theme } from './Story';
import { canShareImage, saveSummaryImage, type ImageSummary } from './image';

export const THEMES = {
  violet: { bg: '#2a0f5c', fg: '#ffffff', accent: '#ffd84d', blobs: ['#ff4fd8', '#6c3bff'] },
  lime: { bg: '#c8f560', fg: '#10230a', accent: '#10230a', blobs: ['#7ee04a', '#f5ff9e'] },
  pink: { bg: '#ff3d7f', fg: '#ffffff', accent: '#ffe14d', blobs: ['#ffb03a', '#b0127a'] },
  green: { bg: '#0e1b14', fg: '#ffffff', accent: '#1ed760', blobs: ['#1ed760', '#0a5a34'] },
  blue: { bg: '#1438d6', fg: '#ffffff', accent: '#9ff0ff', blobs: ['#4fc3ff', '#7b2cff'] },
  orange: { bg: '#ff7a1f', fg: '#2a0d00', accent: '#2a0d00', blobs: ['#ffcc33', '#e0301e'] },
  sunrise: { bg: '#ffc93c', fg: '#2b1400', accent: '#c2410c', blobs: ['#ff7a3d', '#fff1a8'] },
  red: { bg: '#c8102e', fg: '#ffffff', accent: '#ffd2d9', blobs: ['#ff6b5b', '#5c0a24'] },
  teal: { bg: '#0f6e6e', fg: '#ffffff', accent: '#b8fff0', blobs: ['#2fe0c0', '#0a3f5c'] },
  indigo: { bg: '#24125e', fg: '#ffffff', accent: '#c7b8ff', blobs: ['#5b5bff', '#e14bff'] },
  mint: { bg: '#b8f0d8', fg: '#06301f', accent: '#06301f', blobs: ['#5fd6a8', '#f0fff8'] },
  persona: { bg: 'linear-gradient(160deg, #ff4fd8 0%, #6c3bff 55%, #1438d6 100%)', fg: '#ffffff', accent: '#ffd84d', blobs: ['#ffd84d', '#4fc3ff'] },
  summary: { bg: '#121212', fg: '#ffffff', accent: '#1ed760', blobs: ['#6c3bff', '#0a5a34'] },
} satisfies Record<string, Theme>;

export interface WrappedData {
  year: string;
  period: string;
  lessons: LessonStats;
  tasks: AssignmentStats | null;
  away: { label: string; value: string; percent: number } | null;
  persona: Persona;
}

const WEEKDAYS = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag'];
const monthShort = (year: number, month: number) => new Date(year, month, 1).toLocaleDateString('da-DK', { month: 'short' }).replace('.', '');
const monthLong = (year: number, month: number) => new Date(year, month, 1).toLocaleDateString('da-DK', { month: 'long' });
const longDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('da-DK', { weekday: 'long', day: 'numeric', month: 'long' });
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
const plural = (n: number, one: string, many: string) => `${fmtNumber(n)} ${n === 1 ? one : many}`;

/** Font size that keeps a word on one line in the slide (cqw = % of the slide's width). */
export const fitSize = (text: string, max: number) => `${Math.min(max, 132 / Math.max(3, text.length))}cqw`;

function Eyebrow({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  return (
    <Rise delay={delay}>
      <p className="text-[clamp(17px,5.2cqw,24px)] leading-snug font-semibold">{children}</p>
    </Rise>
  );
}

function Big({ children, size = '24cqw', delay = 250, className }: { children: ReactNode; size?: string; delay?: number; className?: string }) {
  return (
    <div className={cn('wr-pop', className)} style={{ animationDelay: `${delay}ms` }}>
      <p className="leading-[0.9] font-black tracking-[-0.045em] tabular-nums break-words" style={{ fontSize: size }}>
        {children}
      </p>
    </div>
  );
}

function Body({ children, delay = 900, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <Rise delay={delay} className={className}>
      <p className="text-[clamp(15px,4.4cqw,20px)] leading-snug font-medium opacity-90">{children}</p>
    </Rise>
  );
}

function Count({ value, max = 32 }: { value: number; max?: number }) {
  const shown = useCountUp(value);
  return <Big size={fitSize(fmtNumber(value), max)}>{fmtNumber(Math.round(shown))}</Big>;
}

function Center({ children }: { children: ReactNode }) {
  return <div className="flex flex-1 flex-col justify-center gap-5">{children}</div>;
}

function Icon({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  return (
    <Rise delay={delay}>
      <div className="flex size-14 items-center justify-center rounded-2xl bg-current/10 [&_svg]:size-7">{children}</div>
    </Rise>
  );
}

export function buildSlides(data: WrappedData, actions: { onReplay: () => void; onClose: () => void }): Slide[] {
  const s = data.lessons;
  const slides: Slide[] = [];
  const add = (id: string, theme: Theme, content: ReactNode, duration?: number) => slides.push({ id, theme, content, duration });

  // 1. Hours
  const films = Math.round(s.hours / 2);
  add(
    'hours',
    THEMES.lime,
    <Center>
      <Eyebrow>I år har du siddet i undervisning i</Eyebrow>
      <Count value={s.hours} max={32} />
      <Eyebrow delay={600}>timer.</Eyebrow>
      <Body>
        Det er {plural(s.held, 'modul', 'moduler')} på {plural(s.days, 'skoledag', 'skoledage')}
        {films >= 2 && <> – eller {fmtNumber(films)} film i træk</>}.
      </Body>
    </Center>,
  );

  // 2. Number one subject
  if (s.topSubject) {
    const share = pct(s.topSubject.count, s.held);
    add(
      'top-subject',
      THEMES.pink,
      <Center>
        <Icon><Crown /></Icon>
        <Eyebrow delay={150}>Dit nr. 1 fag var</Eyebrow>
        <Big size={fitSize(s.topSubject.subject, 22)} delay={500}>{s.topSubject.subject}</Big>
        <Body delay={1100}>
          {plural(s.topSubject.hours, 'time', 'timer')} og {plural(s.topSubject.count, 'modul', 'moduler')}. Det er {share} % af al din undervisning.
        </Body>
      </Center>,
    );
  }

  // 3. Top five
  if (s.topSubjects.length >= 2) {
    const max = s.topSubjects[0].hours || 1;
    add(
      'top-five',
      THEMES.green,
      <div className="flex flex-1 flex-col justify-center gap-6">
        <Eyebrow>Dine top-fag</Eyebrow>
        <ol className="space-y-4">
          {s.topSubjects.map((t, i) => (
            <Rise key={t.subject} delay={250 + i * 180}>
              <li className="flex items-center gap-4">
                <span className="w-8 text-[clamp(28px,9cqw,44px)] leading-none font-black tabular-nums" style={{ color: THEMES.green.accent }}>{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[clamp(18px,6cqw,28px)] leading-tight font-bold">{t.subject}</p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                      <div className="wr-grow-x h-full rounded-full" style={{ width: `${(t.hours / max) * 100}%`, background: THEMES.green.accent, animationDelay: `${400 + i * 180}ms` }} />
                    </div>
                    <span className="w-16 text-right text-[13px] font-medium tabular-nums opacity-75">{fmtNumber(t.hours)} t</span>
                  </div>
                </div>
              </li>
            </Rise>
          ))}
        </ol>
      </div>,
      8500,
    );
  }

  // 4. The year month by month
  const months = s.months.filter((m) => m.hours > 0);
  if (months.length >= 2) {
    const peak = months.reduce((a, b) => (b.hours > a.hours ? b : a));
    const max = peak.hours || 1;
    add(
      'months',
      THEMES.blue,
      <div className="flex flex-1 flex-col justify-center gap-6">
        <Eyebrow>Sådan så dit år ud</Eyebrow>
        <div className="flex h-[58cqw] items-end gap-1.5" aria-hidden>
          {s.months.map((m, i) => {
            const top = m === peak;
            return (
              <div key={`${m.year}-${m.month}`} className="flex h-full flex-1 flex-col items-center gap-1.5">
                <div className="relative w-full flex-1">
                  <div
                    className="wr-grow-y absolute inset-x-0 bottom-0 rounded-md"
                    style={{ height: `${Math.max(3, (m.hours / max) * 100)}%`, background: top ? THEMES.blue.accent : 'rgb(255 255 255 / 0.35)', animationDelay: `${200 + i * 70}ms` }}
                  />
                </div>
                <span className={cn('text-[10.5px] font-semibold', top ? 'opacity-100' : 'opacity-75')}>{monthShort(m.year, m.month)}</span>
              </div>
            );
          })}
        </div>
        <Body delay={1100}>
          <b className="font-extrabold">{monthLong(peak.year, peak.month).replace(/^./, (c) => c.toUpperCase())}</b> var din travleste måned med {plural(peak.hours, 'time', 'timer')}.
          {s.busiestWeek && <> Den hårdeste uge var uge {s.busiestWeek.week} med {s.busiestWeek.count} moduler.</>}
        </Body>
      </div>,
      8500,
    );
  }

  // 5. Weekday and the longest day
  const maxDay = Math.max(...s.weekdays);
  if (maxDay > 0) {
    const toughest = s.weekdays.indexOf(maxDay);
    add(
      'weekday',
      THEMES.orange,
      <div className="flex flex-1 flex-col justify-center gap-5">
        <Icon><Zap /></Icon>
        <Eyebrow delay={150}>Din hårdeste ugedag var</Eyebrow>
        <Big size={fitSize(WEEKDAYS[toughest], 22)} delay={450}>{WEEKDAYS[toughest]}</Big>
        <div className="space-y-1.5">
          {s.weekdays.map((h, i) => (
            <div key={i} className="flex items-center gap-3">
              <span className="w-8 text-[12px] font-bold uppercase opacity-80">{WEEKDAYS[i].slice(0, 3)}</span>
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-black/10">
                <div className="wr-grow-x h-full rounded-full" style={{ width: `${(h / maxDay) * 100}%`, background: i === toughest ? THEMES.orange.accent : 'rgb(0 0 0 / 0.3)', animationDelay: `${700 + i * 90}ms` }} />
              </div>
            </div>
          ))}
        </div>
        {s.longestDay && s.longestDay.count >= 2 && (
          <Body delay={1300}>
            Din længste dag var {longDate(s.longestDay.date)}: {s.longestDay.count} moduler fra {s.longestDay.from} til {s.longestDay.to}.
          </Body>
        )}
      </div>,
      8000,
    );
  }

  // 6. Mornings
  if (s.early > 0) {
    add(
      'early',
      THEMES.sunrise,
      <Center>
        <Icon><Sunrise /></Icon>
        <Eyebrow delay={150}>Vækkeuret ringede tidligt</Eyebrow>
        <Count value={s.early} max={30} />
        <Eyebrow delay={600}>moduler startede før kl. 9.</Eyebrow>
        <Body>
          Det er {pct(s.early, s.held)} % af dem alle. {pct(s.early, s.held) >= 50 ? 'Kaffen har fortjent en tak.' : 'Heldigvis var der også sene mødetider.'}
        </Body>
      </Center>,
    );
  }

  // 7. Cancelled
  add(
    'cancelled',
    THEMES.red,
    s.cancelled > 0 ? (
      <Center>
        <Icon><CalendarX2 /></Icon>
        <Eyebrow delay={150}>Bonus-fritid! Der blev aflyst</Eyebrow>
        <Count value={s.cancelled} max={32} />
        <Eyebrow delay={600}>moduler.</Eyebrow>
        <Body>
          Det gav dig {plural(s.cancelledHours, 'time', 'timer')} ekstra fri.
          {s.mostCancelled && <> {s.mostCancelled.subject} blev aflyst oftest ({s.mostCancelled.count} gange).</>}
        </Body>
      </Center>
    ) : (
      <Center>
        <Icon><CalendarX2 /></Icon>
        <Eyebrow delay={150}>Aflyste moduler</Eyebrow>
        <Big size="34cqw">0</Big>
        <Body>Ingen aflysninger i år. Alt blev til noget!</Body>
      </Center>
    ),
  );

  // 8. People and places
  if (s.teacherCount > 0) {
    add(
      'people',
      THEMES.teal,
      <div className="flex flex-1 flex-col justify-center gap-6">
        <Eyebrow>Du har haft</Eyebrow>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Count value={s.teacherCount} max={22} />
            <Rise delay={600}><p className="mt-1 text-[clamp(15px,4.6cqw,20px)] font-semibold">lærere</p></Rise>
          </div>
          <div>
            <Count value={s.roomCount} max={22} />
            <Rise delay={600}><p className="mt-1 text-[clamp(15px,4.6cqw,20px)] font-semibold">lokaler</p></Rise>
          </div>
        </div>
        {s.topTeachers.length > 0 && (
          <Rise delay={900}>
            <p className="mb-2 text-[13px] font-bold tracking-[0.06em] uppercase opacity-75">Oftest sammen med</p>
            <ol className="space-y-1.5">
              {s.topTeachers.map((t, i) => (
                <li key={t.name} className="flex items-baseline gap-3 text-[clamp(16px,5cqw,22px)] font-bold">
                  <span className="w-5 tabular-nums" style={{ color: THEMES.teal.accent }}>{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{t.name}</span>
                  <span className="text-[13px] font-medium tabular-nums opacity-75">{t.count} mod.</span>
                </li>
              ))}
            </ol>
          </Rise>
        )}
        {s.topRoom && <Body delay={1200}>Dit stamlokale var {s.topRoom.room}, hvor du havde {plural(s.topRoom.count, 'modul', 'moduler')}.</Body>}
      </div>,
      8000,
    );
  }

  // 9. Assignments
  if (data.tasks && data.tasks.total > 0) {
    const t = data.tasks;
    add(
      'tasks',
      THEMES.indigo,
      <Center>
        <Icon><Target /></Icon>
        <Eyebrow delay={150}>Du afleverede</Eyebrow>
        <Count value={t.delivered} max={32} />
        <Eyebrow delay={600}>{t.delivered === 1 ? 'opgave' : 'opgaver'} af {fmtNumber(t.total)}.</Eyebrow>
        {t.hours > 0 && (
          <Body>
            Det er {plural(t.hours, 'elevtime', 'elevtimer')} – {t.delivered === t.total ? 'og du nåede dem alle. Stærkt!' : 'godt kæmpet.'}
          </Body>
        )}
      </Center>,
    );
  }

  // 10. Absence
  if (data.away) {
    const present = Math.max(0, Math.round((100 - data.away.percent) * 10) / 10);
    add(
      'absence',
      THEMES.mint,
      <Center>
        <Icon><Footprints /></Icon>
        <Eyebrow delay={150}>Du var til stede i</Eyebrow>
        <Big size={fitSize(`${fmtNumber(present)} %`, 28)}>{fmtNumber(present)} %</Big>
        <Eyebrow delay={600}>af tiden.</Eyebrow>
        <Body>
          {data.away.label || 'Fravær'}: {data.away.value}. {data.away.percent < 5 ? 'Flot fremmøde!' : data.away.percent < 10 ? 'Godt gået.' : 'Næste år bliver dit år.'}
        </Body>
      </Center>,
    );
  }

  // 11. Lectio type
  add(
    'persona',
    THEMES.persona,
    <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
      <Eyebrow>Din Lectio-type er …</Eyebrow>
      <div className="wr-pop relative flex size-[46cqw] items-center justify-center" style={{ animationDelay: '500ms' }}>
        <div className="wr-spin absolute inset-0 rounded-full border-[3px] border-dashed border-white/40" />
        <div className="flex size-[78%] items-center justify-center rounded-full bg-white/15 backdrop-blur-sm [&_svg]:size-[45%]">
          <PersonaIcon id={data.persona.id} />
        </div>
      </div>
      <Big size={fitSize(data.persona.title, 16)} delay={900}>{data.persona.title}</Big>
      <Body delay={1400} className="max-w-[34ch]">{data.persona.text}</Body>
    </div>,
    8000,
  );

  // 12. Summary
  add('summary', THEMES.summary, <Summary data={data} {...actions} />, 0);
  return slides;
}

function PersonaIcon({ id }: { id: Persona['id'] }) {
  switch (id) {
    case 'loyal':
      return <HeartHandshake />;
    case 'early':
      return <Coffee />;
    case 'specialist':
      return <Target />;
    case 'explorer':
      return <Compass />;
    case 'unlucky':
      return <CalendarX2 />;
    case 'marathon':
      return <Footprints />;
    default:
      return <Zap />;
  }
}

export function summaryImage(data: WrappedData): ImageSummary {
  const s = data.lessons;
  return {
    year: data.year,
    period: data.period,
    persona: data.persona.title,
    topSubjects: s.topSubjects.map((t) => t.subject),
    tiles: [
      { value: fmtNumber(s.hours), label: 'timer i undervisning' },
      { value: fmtNumber(s.held), label: 'moduler' },
      { value: fmtNumber(s.cancelled), label: 'aflyste moduler' },
      data.tasks && data.tasks.total > 0
        ? { value: fmtNumber(data.tasks.delivered), label: 'afleveringer' }
        : { value: fmtNumber(s.days), label: 'skoledage' },
    ],
  };
}

function Summary({ data, onReplay, onClose }: { data: WrappedData; onReplay: () => void; onClose: () => void }) {
  const s = data.lessons;
  const image = summaryImage(data);
  const [state, setState] = useState<'idle' | 'saving' | 'error'>('idle');
  const share = canShareImage();
  const save = async () => {
    setState('saving');
    try {
      await saveSummaryImage(image, share);
      setState('idle');
    } catch {
      setState('error');
    }
  };
  return (
    <div className="-mx-2 flex flex-1 flex-col gap-3.5">
      <Rise className="relative shrink-0 overflow-hidden rounded-3xl p-4 sm:p-5" style={{ background: THEMES.persona.bg }}>
        <div aria-hidden className="absolute -top-10 -right-10 size-40 rounded-full bg-[#ffd84d] opacity-60 blur-2xl" />
        <p className="relative text-[13px] font-semibold opacity-90">Mit Lectio Wrapped</p>
        <p className="relative text-[clamp(40px,15cqw,72px)] leading-none font-black tracking-[-0.04em]">{data.year}</p>
        <p className="relative mt-1 text-[12.5px] opacity-85">{data.period}</p>
        <p className="relative mt-3 text-[12px] font-semibold opacity-85">Min Lectio-type</p>
        <p className="relative text-[clamp(22px,7.5cqw,34px)] leading-tight font-extrabold">{data.persona.title}</p>
      </Rise>
      <Rise delay={200}>
        <p className="mb-1.5 text-[12px] font-semibold text-[#b3b3b3]">Top-fag</p>
        <ol className="space-y-0.5">
          {s.topSubjects.map((t, i) => (
            <li key={t.subject} className="flex gap-2.5 text-[clamp(15px,4.6cqw,19px)] font-bold">
              <span className="w-4 tabular-nums text-[#1ed760]">{i + 1}</span>
              <span className="truncate">{t.subject}</span>
            </li>
          ))}
        </ol>
      </Rise>
      <Rise delay={350} className="grid grid-cols-2 gap-x-4 gap-y-3">
        {image.tiles.map((t) => (
          <div key={t.label}>
            <p className="text-[12px] font-semibold text-[#b3b3b3]">{t.label}</p>
            <p className="text-[clamp(24px,8cqw,36px)] leading-tight font-black tabular-nums">{t.value}</p>
          </div>
        ))}
      </Rise>
      <Rise delay={500} className="mt-auto flex shrink-0 flex-col gap-2 pt-1">
        <button
          type="button"
          onClick={save}
          disabled={state === 'saving'}
          title="Billedet viser kun dine egne tal – ingen navne på andre."
          className="flex h-12 items-center justify-center gap-2 rounded-full bg-[#1ed760] text-[15px] font-bold text-black transition hover:scale-[1.02] hover:bg-[#3be477] active:scale-[0.98] disabled:opacity-70 [&_svg]:size-[18px]"
        >
          {state === 'saving' ? <LoaderCircle className="animate-spin" /> : share ? <Share2 /> : <Download />}
          {state === 'error' ? 'Prøv igen' : share ? 'Del dit Wrapped' : 'Gem som billede'}
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onReplay} className="flex h-11 items-center justify-center gap-2 rounded-full bg-white/10 text-[14px] font-semibold transition hover:bg-white/20 [&_svg]:size-4">
            <RotateCcw /> Se igen
          </button>
          <button type="button" onClick={onClose} className="flex h-11 items-center justify-center rounded-full bg-white/10 text-[14px] font-semibold transition hover:bg-white/20">
            Luk
          </button>
        </div>
      </Rise>
    </div>
  );
}
