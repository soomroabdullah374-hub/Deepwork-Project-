import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import { A } from './box';
import { run } from './motion';
import { Icon, I } from './icon';
import { Ring } from './ring';
import { Tap } from './tap';
import { T } from './text';
import { GREY, INK, LINE, NIGHT, RUST } from './theme';

export type TabName = 'home' | 'services' | 'orders' | 'account';

const TABS: [TabName | 'fin', string, Href, string][] = [
  ['home', 'Home', '/', I.home], ['services', 'Services', '/services', I.grid], ['fin', 'Fin', '/call', ''], ['orders', 'Orders', '/orders', I.box], ['account', 'Account', '/account', I.person],
];
const BREATH = {
  '0%': { boxShadow: '0 0 0 0px rgba(217,119,87,0.45)' }, '60%': { boxShadow: '0 0 0 9px rgba(217,119,87,0)' }, '100%': { boxShadow: '0 0 0 0px rgba(217,119,87,0.45)' },
};

/** The bar at the bottom; its middle is the ring that calls Fin. `over`: on a screen that lies on top of the tabs. */
export function Tabs({ active, over = false }: { active: TabName; over?: boolean }) {
  const router = useRouter();
  const below = useSafeAreaInsets().bottom;
  return (
    <View role="navigation" aria-label="Main" style={{
      flexDirection: 'row', alignItems: 'flex-end', height: 66 + Math.max(18, below), paddingTop: 8, paddingHorizontal: 8, paddingBottom: Math.max(18, below),
      backgroundColor: 'rgba(250,249,245,0.96)', borderTopWidth: 1, borderTopColor: LINE,
    }}>
      {TABS.map(([id, label, href, icon]) => {
        const on = id === active, c = on ? RUST : GREY;
        if (id === 'fin') {
          return (
            <Tap key={id} to={href} label="Call Fin" press={1} style={{ flex: 1, alignItems: 'center', gap: 4, marginTop: -26 }}>
              <A style={[{ width: 58, height: 58, borderRadius: 29, backgroundColor: NIGHT, alignItems: 'center', justifyContent: 'center' }, run(BREATH, 2600, { ease: 'ease-out', loop: true })]}>
                <Ring size={30} line={15} turn={9000} />
              </A>
              <T s={11} w={600} c={INK}>{label}</T>
            </Tap>
          );
        }
        return (
          <Tap key={id} label={label} role="tab" aria-selected={on} press={1} onPress={() => (over ? router.dismissTo(href) : router.navigate(href))}
            style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 3, minHeight: 48 }}>
            <Icon d={icon} c={c} />
            <T s={11} w={on ? 600 : 500} c={c}>{label}</T>
            <View style={{ position: 'absolute', top: -6, width: 5, height: 5, borderRadius: 3, backgroundColor: on ? RUST : 'transparent' }} />
          </Tap>
        );
      })}
    </View>
  );
}
