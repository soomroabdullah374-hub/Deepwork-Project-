/** The phone app's id in both stores (App/app.config.ts uses the same setting). */
export const APP_ID = process.env.APP_ID || 'com.deepwork.client';
/** Phones ask for these files when the app is installed. Without the setting there is nothing to tell them yet. */
export const forPhones = (body) => (body ? Response.json(body, { headers: { 'Cache-Control': 'public, max-age=3600' } }) : new Response('Not set up yet', { status: 404 }));
