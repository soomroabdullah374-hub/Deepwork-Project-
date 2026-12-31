import { Tabs } from 'expo-router/js-tabs';
import { Tabs as Bar, type TabName } from '@/ui/tabs';
import { CREAM } from '@/ui/theme';

/** Which of the four is lit on each screen; "About" is reached from the account. */
const LIT: Record<string, TabName> = { index: 'home', services: 'services', orders: 'orders', account: 'account', about: 'account' };

export default function TabScreens() {
  return (
    <Tabs backBehavior="history" screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: CREAM } }}
      tabBar={({ state }) => <Bar active={LIT[state.routes[state.index]!.name] ?? 'home'} />}>
      {Object.keys(LIT).map((name) => <Tabs.Screen key={name} name={name} />)}
    </Tabs>
  );
}
