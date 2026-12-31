import { Linking } from 'react-native';
import { T, type TProps } from './text';
import { RUST } from './theme';

const ADDRESS = /(https?:\/\/\S+?)(?=[.,;!?)]?(?:\s|$))/;
/** "https://files.example.com/a/b" -> "files.example.com" */
const site = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/[/?#].*$/, '');

/** Something a person wrote; addresses in it can be opened. */
export function Linked({ t, link = RUST, ...look }: Omit<TProps, 'children'> & { t: string; /** colour of the addresses */ link?: string }) {
  return (
    <T {...look}>
      {t.split(ADDRESS).map((part, k) => (k % 2
        ? <T key={k} w={600} c={link} role="link" aria-label={`Open ${site(part)}`} onPress={() => void Linking.openURL(part).catch(() => {})} style={{ textDecorationLine: 'underline' }}>{site(part)}</T>
        : part))}
    </T>
  );
}

/** The same on one line somewhere small: the addresses are left out. */
export const unlinked = (t: string) => t.replace(/:?\s*https?:\/\/\S+?(?=[.,;!?)]?(?:\s|$))/g, '').trim();
