import { createContext } from 'react';

import type { EventInput, EventItem } from '../types/event';

export interface EventsContextValue {
  events: EventItem[];
  /** True until the first load (cache or server) finishes. */
  loading: boolean;
  error: string | null;
  isOnline: boolean;
  /** Operations stored on the device and not yet confirmed by the server. */
  pendingCount: number;
  refresh: () => Promise<void>;
  /** `id` lets the caller pick the UUID up front (the photo is uploaded under it before the row exists). */
  create: (input: EventInput, id?: string) => Promise<EventItem>;
  update: (id: string, input: EventInput) => Promise<EventItem>;
  remove: (id: string) => Promise<void>;
}

export const EventsContext = createContext<EventsContextValue | undefined>(undefined);
