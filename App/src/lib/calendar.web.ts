/** The preview in a browser has no calendar. */
export async function addToCalendar(_e: { title: string; notes: string; from: Date; for: number; remind: number }): Promise<'saved' | 'opened' | 'closed'> { return 'closed'; }
