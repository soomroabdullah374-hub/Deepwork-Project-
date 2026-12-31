import { createEventInCalendarAsync } from 'expo-calendar/legacy';

export type Entry = { title: string; notes: string; from: Date; /** minutes */ for: number; /** minutes before */ remind: number };

/** Opens the phone's own "new event" page with everything filled in, so the app never needs to read the calendar. Android does not say whether it was saved. */
export async function addToCalendar(e: Entry): Promise<'saved' | 'opened' | 'closed'> {
  const { action } = await createEventInCalendarAsync(
    { title: e.title, notes: e.notes, startDate: e.from, endDate: new Date(e.from.getTime() + e.for * 60_000), alarms: [{ relativeOffset: -e.remind }] },
    { startNewActivityTask: false },
  );
  return action === 'saved' ? 'saved' : action === 'done' ? 'opened' : 'closed';
}
