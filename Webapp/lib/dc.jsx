'use client';
/*
 * Small runtime for the DeepWork design components.
 *
 * Every screen in components/ was generated from the original design files. Each one keeps the
 * design's own logic class (state, handlers, renderVals) and renders the design's template in
 * render(). This file supplies the pieces those templates rely on, with the same behaviour as the
 * design runtime: style strings, loops, text holes and links between screens.
 */
import React from 'react';
import Link from 'next/link';
import { resolveHref } from './routes';

/** Base class of every design component: a React class component with renderVals(). */
export class DCLogic extends React.Component {
  constructor(props) {
    super(props);
    this.state = {};
  }

  renderVals() {
    return {};
  }
}

/** Parse "a: b; c: d" the way the design runtime does (split on ';', then the first ':'). */
function parseStyle(css) {
  const out = {};
  for (const part of css.split(';')) {
    const i = part.indexOf(':');
    if (i < 0) continue;
    const prop = part.slice(0, i).trim();
    const key = prop.startsWith('--') ? prop : prop.replace(/-([a-z])/g, (m, c) => c.toUpperCase());
    out[key] = part.slice(i + 1).trim();
  }
  return out;
}

const styleCache = new Map();

/** A style value from renderVals(): a CSS string (parsed and cached) or a style object. */
export function dcStyle(value) {
  if (value == null || value === false) return undefined;
  if (typeof value === 'string') {
    let parsed = styleCache.get(value);
    if (!parsed) {
      parsed = parseStyle(value);
      if (styleCache.size > 4000) styleCache.clear();
      styleCache.set(value, parsed);
    }
    return parsed;
  }
  if (typeof value === 'object') return value;
  return undefined;
}

/** <sc-for list="{{x}}">: anything that is not an array renders nothing. */
export function dcList(value) {
  return Array.isArray(value) ? value : [];
}

/** "rtl" for a text in Urdu, also when it starts with a service's English name; nothing for any other text, and nothing for
    an English note that quotes Urdu ("Asked for a person: ..."). */
export function dcDir(value) {
  return typeof value === 'string' && /[\u0600-\u06FF]/.test(value) && !/^[^\u0600-\u06FF]*[a-z][.:!?]\s/i.test(value) ? 'rtl' : undefined;
}

/** Between words that run from the right, a browser would put a price's dollar sign behind it. The two invisible characters
    around it keep "$900" together. */
const prices = (text) => text.replace(/\$\d(?:[\d,.]*\d)?/g, '\u2066$&\u2069');

/** A {{hole}} inside text: rendered in <span class="sc-interp">, like the design runtime. */
export function dcInterp(value) {
  if (value === undefined || value === null || typeof value === 'boolean') return null;
  if (React.isValidElement(value) || Array.isArray(value)) return value;
  const text = String(value), dir = dcDir(text);
  return <span className="sc-interp" dir={dir}>{dir ? prices(text) : text}</span>;
}

/** One word of a line that is laid out word by word. The direction (dcDir) is the line's: set on each word, it would mix up
    their order. */
export function dcWord(value, dir) {
  return value === null || value === undefined ? null : <span className="sc-interp">{dir ? prices(String(value)) : String(value)}</span>;
}

/** A {{hole}} inside SVG text. */
export function dcInterpSvg(value) {
  if (value === undefined || value === null || typeof value === 'boolean') return null;
  if (React.isValidElement(value) || Array.isArray(value)) return value;
  return <tspan className="sc-interp">{String(value)}</tspan>;
}

/** A {{hole}} where only plain text is allowed (option, title). */
export function dcText(value) {
  if (value === undefined || value === null || typeof value === 'boolean') return '';
  return String(value);
}

/** The design's <helmet><style> block, mounted with the component. */
export function DcStyle({ css }) {
  if (!css) return null;
  return <style dangerouslySetInnerHTML={{ __html: css }} />;
}

/** An <a> from the design. Links to other screens ("Pricing.dc.html") become app routes. */
export function DcLink({ href, children, ...rest }) {
  const target = resolveHref(href);
  if (target && target.internal) {
    // the get-the-app dialog opens over the page, which stays where it is
    const dialog = /^\/(get-app|callback)(?=$|[?#])/.test(target.href);
    return (
      <Link href={target.href} {...(dialog ? { scroll: false } : null)} {...rest}>
        {children}
      </Link>
    );
  }
  return (
    <a href={target ? target.href : href} {...rest}>
      {children}
    </a>
  );
}
