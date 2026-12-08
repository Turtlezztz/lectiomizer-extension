// Lectio Wrapped on the front page in May: the story opens by itself the first
// time (once per school year), and a banner stays for the rest of the month
// until it is closed.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Play, X } from 'lucide-react';
import { useSettings } from '@/lib/settings';
import { getItem, setItem } from '@/lib/storage';
import { schoolYearOf, termLabel } from '@/lib/lectio/term';
import { PENDING_KEY } from '@/features/whatsnew/model';
import { isWrappedSeason } from './stats';

const openedKey = (year: number) => `wrapped-opened:${year}`;
const hiddenKey = (year: number) => `wrapped-banner-hidden:${year}`;

/** The student has seen this year's Wrapped – don't open it by itself any more. */
export const markWrappedSeen = (year: number) => setItem(openedKey(year), true);

export function WrappedBanner({ now }: { now: Date }) {
  const navigate = useNavigate();
  const { settings, ready } = useSettings();
  const season = isWrappedSeason(now);
  const year = schoolYearOf(now);
  const [hidden, setHidden] = useState(true);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!season) return;
    let cancelled = false;
    getItem<boolean>(hiddenKey(year), false).then((h) => !cancelled && setHidden(h));
    return () => {
      cancelled = true;
    };
  }, [season, year]);

  // First visit in May: open the story by itself. Not on top of the first-run
  // tour or the "Nyt i Lectiomizer" dialog – then it waits for the next visit.
  const tried = useRef(false);
  useEffect(() => {
    if (!season || !ready || settings.tour === 'pending' || tried.current) return;
    tried.current = true;
    (async () => {
      const [opened, whatsNew] = await Promise.all([getItem<boolean>(openedKey(year), false), getItem<string | null>(PENDING_KEY, null)]);
      if (opened || whatsNew || !mounted.current) return;
      await markWrappedSeen(year);
      if (mounted.current) navigate('/wrapped');
    })();
  }, [season, ready, settings.tour, year, navigate]);

  if (!season || hidden) return null;
  const hide = () => {
    setHidden(true);
    setItem(hiddenKey(year), true);
  };

  return (
    <div className="relative mb-5 overflow-hidden rounded-2xl p-5 text-white sm:p-6" style={{ background: 'linear-gradient(120deg, #ff4fd8 0%, #6c3bff 50%, #1438d6 100%)' }}>
      <div aria-hidden className="wr-float pointer-events-none absolute -top-16 right-[10%] size-56 rounded-full bg-[#ffd84d] opacity-60 blur-3xl" />
      <div aria-hidden className="wr-float pointer-events-none absolute -bottom-24 -left-10 size-64 rounded-full bg-[#4fc3ff] opacity-50 blur-3xl" style={{ animationDelay: '-5s' }} />
      <button type="button" onClick={hide} aria-label="Skjul" className="absolute top-3 right-3 flex size-8 items-center justify-center rounded-full text-white/80 transition hover:bg-white/15 hover:text-white">
        <X className="size-4" />
      </button>
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 pr-8 sm:pr-0">
          <p className="text-[12.5px] font-semibold tracking-[0.04em] uppercase opacity-85">Lectio Wrapped</p>
          <p className="mt-0.5 text-[24px] leading-tight font-black tracking-[-0.02em] sm:text-[28px]">Dit skoleår {termLabel(year)} er klar</p>
          <p className="mt-1 text-[13.5px] opacity-90">Dine top-fag, din travleste måned, dine aflysninger og din Lectio-type.</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/wrapped')}
          className="flex h-11 shrink-0 items-center justify-center gap-2 self-start rounded-full bg-white px-5 text-[14.5px] font-extrabold text-[#2a0f5c] transition hover:scale-[1.03] active:scale-[0.98] sm:self-auto [&_svg]:size-4 [&_svg]:fill-current"
        >
          <Play /> Se dit Wrapped
        </button>
      </div>
    </div>
  );
}
