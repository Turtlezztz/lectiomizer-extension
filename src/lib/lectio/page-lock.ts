// A reader/writer lock for one page, with the one method of the Web Locks API the
// session gate uses (client.ts). The phone app is a single page, so nothing has to
// be shared between pages – and Web Locks need a secure context, which a web view
// loaded from a dev server on the local network is not.

type Mode = 'exclusive' | 'shared';

interface Waiting {
  mode: Mode;
  start: () => void;
}

interface Held {
  queue: Waiting[];
  shared: number;
  exclusive: boolean;
}

export interface PageLocks {
  request<T>(name: string, options: { mode: Mode }, callback: () => Promise<T> | T): Promise<T>;
}

export function createPageLocks(): PageLocks {
  const byName = new Map<string, Held>();

  // In the order they asked, as Web Locks do: a shared request behind a waiting
  // exclusive one waits too, so the exclusive one is never starved.
  const grant = (held: Held) => {
    while (held.queue.length) {
      const next = held.queue[0];
      if (held.exclusive || (next.mode === 'exclusive' && held.shared > 0)) return;
      held.queue.shift();
      if (next.mode === 'exclusive') held.exclusive = true;
      else held.shared++;
      next.start();
    }
  };

  return {
    async request(name, { mode }, callback) {
      let held = byName.get(name);
      if (!held) byName.set(name, (held = { queue: [], shared: 0, exclusive: false }));
      const lock = held;
      await new Promise<void>((start) => {
        lock.queue.push({ mode, start });
        grant(lock);
      });
      try {
        return await callback();
      } finally {
        if (mode === 'exclusive') lock.exclusive = false;
        else lock.shared--;
        grant(lock);
      }
    },
  };
}
