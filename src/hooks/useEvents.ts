import { useContext } from 'react';

import { EventsContext, type EventsContextValue } from '../context/eventsContextDef';

export function useEvents(): EventsContextValue {
  const context = useContext(EventsContext);
  if (!context) throw new Error('useEvents must be used inside <EventsProvider>');
  return context;
}
