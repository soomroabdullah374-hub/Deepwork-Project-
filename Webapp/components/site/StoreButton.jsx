'use client';
/** A store button: the store's page in a new tab, or (while the app is not in that store) a button that says so. */
export default function StoreButton({ href, onMissing, style, children, ...rest }) {
  if (href) return <a href={href} target="_blank" rel="noopener noreferrer" style={style} {...rest}>{children}</a>;
  return <button type="button" onClick={onMissing} style={{ ...style, width: '100%', border: 0, textAlign: 'left', cursor: 'pointer' }} {...rest}>{children}</button>;
}

/** What to say after a tap on a store the app is not in yet; '' once it is. */
export function missingStore(site, store) {
  if ((store !== 'ios' && store !== 'android') || site.app[store]) return '';
  return 'The app is not in ' + (store === 'ios' ? 'the App Store' : 'Google Play') + ' yet. You can send your brief on the website, and a person replies.';
}
