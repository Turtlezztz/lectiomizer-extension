import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Check, ExternalLink, LogIn, RotateCw, Search } from 'lucide-react';
import { fetchSchools } from '@/lib/lectio/schools';
import { loginUrl } from '@/lib/lectio/paths';
import { useSettings, type School } from '@/lib/settings';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import { extApi, isExtension } from '@/lib/storage';
import { isMobile, platformHost } from '@/lib/platform';

// In the phone app these are whole screens (the bars are hidden meanwhile), kept clear of the
// status bar and home indicator; `top` starts the content at the top rather than centring it.
const safeArea = 'pt-[calc(env(safe-area-inset-top)+1rem)] pr-[calc(env(safe-area-inset-right)+1rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)] pl-[calc(env(safe-area-inset-left)+1rem)]';

function Frame({ children, overlay, top, labelledBy }: { children: React.ReactNode; overlay?: boolean; top?: boolean; labelledBy?: string }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (overlay) dialogRef.current?.focus();
  }, [overlay]);
  if (overlay)
    return (
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={cn('fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-bg/70 backdrop-blur-sm outline-none', isMobile ? safeArea : 'p-4')}
      >
        <div className="relative my-auto w-full max-w-[440px] animate-in">{children}</div>
      </div>
    );
  if (isMobile)
    return (
      <main className={cn('flex min-h-dvh justify-center bg-bg', top ? 'items-start' : 'items-center', safeArea)}>
        <div aria-hidden className="pointer-events-none fixed inset-0 bg-[radial-gradient(40rem_22rem_at_50%_-10%,var(--color-accent-soft),transparent)]" />
        <div className="relative w-full max-w-[520px] animate-in">{children}</div>
      </main>
    );
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg p-4">
      <div aria-hidden className="pointer-events-none fixed inset-0 bg-[radial-gradient(60rem_30rem_at_50%_-10%,var(--color-accent-soft),transparent)]" />
      <div className="relative w-full max-w-[440px] animate-in">{children}</div>
    </main>
  );
}

// Set when the school was chosen in this tab, so the login prompt can tell a
// first sign-in from a returning student whose Lectio session ran out.
let pickedNow = false;

export function SchoolPicker() {
  const { settings, update } = useSettings();
  const [q, setQ] = useState('');
  const schools = useQuery({ queryKey: ['schools'], queryFn: fetchSchools, staleTime: Infinity });
  const filtered = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase('da');
    return (schools.data ?? []).filter((s) => !needle || s.name.toLocaleLowerCase('da').includes(needle)).slice(0, 60);
  }, [schools.data, q]);
  const pick = (s: School) => {
    pickedNow = true;
    // The walkthrough points at the sidebar, which the phone app doesn't have.
    update({ school: s, ...(!isMobile && settings.tour !== 'done' && { tour: 'pending' }) });
  };
  const rows = (
    <>
      {schools.isPending && (
        <div role="status" aria-busy="true" className="space-y-2 p-2">
          <span className="sr-only">Henter skoler…</span>
          {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className={isMobile ? 'h-10' : 'h-8'} />)}
        </div>
      )}
      {schools.isError && <p role="alert" className="p-4 text-sm text-danger-soft-fg">Kunne ikke hente skolelisten fra Lectio.</p>}
      {schools.isSuccess && !filtered.length && <p role="status" className={cn('p-4 text-center text-fg-muted', isMobile ? 'text-[15px]' : 'text-sm')}>Ingen skoler matcher din søgning.</p>}
      {filtered.map((s) => (
        <button key={s.id} type="button" onClick={() => pick(s)} className={cn('flex w-full items-center justify-between rounded-lg text-left hover:bg-surface-2', isMobile ? 'min-h-[48px] gap-3 px-3 text-[15px] active:bg-surface-2' : 'px-3 py-2 text-sm')}>
          <span className="truncate">{s.name}</span>
          <ArrowRight aria-hidden className="size-4 shrink-0 text-fg-subtle" />
        </button>
      ))}
    </>
  );
  if (isMobile)
    return (
      <Frame top>
        <div className="pt-6 pb-5">
          <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.03em]">Velkommen til Lectiomizer</h1>
          <p className="mt-2 text-[15px] text-fg-muted">Et hurtigere og pænere Lectio. Vælg din skole for at komme i gang.</p>
        </div>
        {/* The list is long, so the page scrolls and the search field stays in reach. No autofocus: the keyboard would cover the list. */}
        <div className="sticky top-[calc(env(safe-area-inset-top)+0.5rem)] z-10">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-fg-subtle" />
          <Input aria-label="Søg efter skole" inputMode="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder="Søg efter skole…" value={q} onChange={(e) => setQ(e.target.value)} className="h-12 rounded-xl pl-10 shadow-pop" />
        </div>
        <div className="mt-3 rounded-2xl border border-border bg-surface p-1.5 shadow-card">{rows}</div>
      </Frame>
    );
  return (
    <Frame>
      <div className="mb-6 text-center">
        <h1 className="text-[28px] font-semibold tracking-[-0.03em]">Velkommen til Lectiomizer</h1>
        <p className="mt-2 text-fg-muted">Et hurtigere og pænere Lectio. Vælg din skole for at komme i gang.</p>
      </div>
      <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-pop">
        <div className="relative border-b border-border p-3">
          <Search aria-hidden className="absolute top-1/2 left-6 size-4 -translate-y-1/2 text-fg-subtle" />
          <Input autoFocus aria-label="Søg efter skole" placeholder="Søg efter skole…" value={q} onChange={(e) => setQ(e.target.value)} className="h-10 pl-9" />
        </div>
        <div className="max-h-[360px] overflow-y-auto p-1.5">{rows}</div>
      </div>
    </Frame>
  );
}

export function LoginGate({
  school,
  checking,
  onCheck,
  overlay,
}: {
  school: School;
  checking?: boolean;
  onCheck: () => void;
  /** Shown on top of the app (which stays as it was) instead of in its place. */
  overlay?: boolean;
}) {
  const { update } = useSettings();
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const headingId = useId();
  const returning = !pickedNow;
  // The phone app shows Lectio's login on top of itself and knows when it closes.
  const host = isMobile ? platformHost() : null;
  const open = () => {
    setOpened(true);
    if (host) {
      setBusy(true);
      // Whatever the outcome (logged in, closed, failed), the session check tells what to show next.
      host
        .login(loginUrl(school.id))
        .catch(() => false)
        .then(() => {
          setBusy(false);
          onCheck();
        });
    } else if (isExtension && !isMobile) extApi.runtime.sendMessage({ type: 'open-login', url: loginUrl(school.id) });
    // A browser (the dev servers; the phone app without its shell): a new tab, then "Jeg er logget ind".
    else window.open(loginUrl(school.id), '_blank');
  };
  const otherSchool = () => {
    pickedNow = false;
    update({ school: null });
  };
  if (isMobile) {
    const working = busy || !!checking;
    return (
      <Frame overlay={overlay} labelledBy={headingId}>
        <div className={cn('text-center', overlay ? 'rounded-2xl border border-border bg-surface p-6 shadow-pop' : 'px-2')}>
          <div aria-hidden className="mx-auto mb-5 flex size-14 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-fg">
            <LogIn className="size-6" />
          </div>
          <h1 id={headingId} className="text-[24px] leading-tight font-semibold tracking-[-0.025em]">{returning ? 'Du er logget ud af Lectio' : 'Log ind på Lectio'}</h1>
          <p className="mx-auto mt-2 max-w-[22rem] text-[15px] text-fg-muted">
            {returning ? (
              <>
                Log ind på <span className="font-medium text-fg">{school.name}</span> igen, så fortsætter du, hvor du slap.
              </>
            ) : (
              <>
                Lectiomizer bruger dit eget Lectio-login hos <span className="font-medium text-fg">{school.name}</span>. Log ind, så er du i gang.
              </>
            )}
          </p>
          <div className="mt-7 flex flex-col gap-2">
            <Button variant="primary" size="lg" onClick={open} disabled={working} className="h-12 text-[16px]">
              {working ? <RotateCw className="animate-spin" /> : <LogIn />} {working ? 'Tjekker…' : returning ? 'Log ind igen' : 'Log ind med Lectio'}
            </Button>
            {/* Without the app's own login browser (in a web browser) the student has to say when they are done. */}
            {!host && opened && !working && (
              <Button variant="ghost" onClick={onCheck} className="h-11 text-[15px]">
                <Check /> Jeg er logget ind
              </Button>
            )}
            <Button variant="ghost" onClick={otherSchool} disabled={busy} className="h-11 text-[15px]">
              {returning ? 'Vælg en anden skole' : 'Skift skole'}
            </Button>
          </div>
        </div>
      </Frame>
    );
  }
  return (
    <Frame overlay={overlay} labelledBy={headingId}>
      <div className="rounded-2xl border border-border bg-surface p-8 text-center shadow-pop">
        <div aria-hidden className="mx-auto mb-5 flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-fg">
          <LogIn className="size-5" />
        </div>
        {returning ? (
          <>
            <h1 id={headingId} className="text-[22px] font-semibold tracking-[-0.02em]">Du er logget ud af Lectio</h1>
            <p className="mt-2 text-[14px] text-fg-muted">
              Vil du logge ind på <span className="font-medium text-fg">{school.name}</span> igen? Log ind i fanen der åbner – så kommer du automatisk tilbage hertil.
            </p>
          </>
        ) : (
          <>
            <h1 id={headingId} className="text-[22px] font-semibold tracking-[-0.02em]">Log ind på Lectio</h1>
            <p className="mt-2 text-[14px] text-fg-muted">
              Lectiomizer bruger dit eget Lectio-login hos <span className="font-medium text-fg">{school.name}</span>. Log ind i fanen der åbner – så kommer du automatisk tilbage hertil.
            </p>
          </>
        )}
        <div className="mt-6 flex flex-col gap-2">
          <Button variant="primary" size="lg" onClick={open}>
            {returning ? 'Ja, log ind igen' : 'Log ind med Lectio'} <ExternalLink />
          </Button>
          <Button variant="ghost" onClick={onCheck} disabled={checking} className={cn(!opened && 'hidden')}>
            {checking ? <RotateCw className="animate-spin" /> : <Check />} {checking ? 'Tjekker…' : 'Jeg er logget ind'}
          </Button>
          {returning ? (
            <Button variant="ghost" onClick={otherSchool}>
              Nej, vælg en anden skole
            </Button>
          ) : (
            <button type="button" onClick={otherSchool} className="mt-2 text-[13px] text-fg-subtle hover:text-fg">
              Skift skole
            </button>
          )}
        </div>
      </div>
    </Frame>
  );
}
