'use client';
/*
 * The signed-in user, the counts in the side navigation and the top bar's data, shared by every screen.
 * Screens refresh it by dispatching a "dw:nav" event (see shareNav in lib/client.js).
 */
import React from 'react';

export const NavContext = React.createContext(null);

export function NavProvider({ nav, children }) {
  const [value, setValue] = React.useState(nav);
  React.useEffect(() => setValue(nav), [nav]);
  React.useEffect(() => {
    const onNav = (e) => setValue(e.detail);
    window.addEventListener('dw:nav', onNav);
    return () => window.removeEventListener('dw:nav', onNav);
  }, []);
  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}
