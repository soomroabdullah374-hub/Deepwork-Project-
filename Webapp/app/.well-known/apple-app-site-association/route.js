/** iPhones: links to /get-app open the app when it is installed. Needs APPLE_TEAM_ID, the ten characters of the Apple developer account. */
import { APP_ID, forPhones } from '@/lib/app-id';

export function GET() {
  const team = process.env.APPLE_TEAM_ID?.trim();
  return forPhones(team && { applinks: { details: [{ appIDs: [`${team}.${APP_ID}`], components: [{ '/': '/get-app*' }] }] } });
}
