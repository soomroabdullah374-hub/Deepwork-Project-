import DashEmailSetup from '@/components/DashEmailSetup';
import Screen from '@/components/Screen';
import { getApi, getScreen } from '@/lib/server';

export const metadata = { title: 'Dashboard: Email sending setup' };
export const dynamic = 'force-dynamic';

export default async function DashEmailSetupPage() {
  const here = '/settings/email';
  const [settings, mail] = await Promise.all([getScreen('settings', {}, here), getApi('/mail/setup', here)]);
  return (
    <Screen nav={settings.nav} error={settings.error || mail.error}>
      <DashEmailSetup settings={settings} mail={mail} />
    </Screen>
  );
}
