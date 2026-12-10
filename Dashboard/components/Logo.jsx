'use client';
/* eslint-disable */
// Generated from the DeepWork design file Logo.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcStyle, dcStyle } from '../lib/dc';

export const DESIGN_PROPS = {"size":{"editor":"number","default":24},"variant":{"editor":"enum","options":["wordmark","row","mark"],"default":"wordmark"},"tone":{"editor":"enum","options":["light","dark"],"default":"light"},"live":{"editor":"boolean","default":false},"$preview":{"width":300,"height":80}};

// ---- logic (from the design) ----
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { n: 0 }; }
  renderVals() {
    const size = Number(this.props.size ?? 24) || 24;
    const variant = this.props.variant ?? 'wordmark';
    const dark = (this.props.tone ?? 'light') === 'dark';
    const live = this.props.live === true || this.props.live === 'true';
    const odd = this.state.n % 2 === 1;
    const color = dark ? '#D97757' : '#C96442';
    const textColor = dark ? '#FAF9F5' : '#141413';
    const ease = 'cubic-bezier(.2,.8,.2,1)';
    const small = variant === 'mark' ? size < 20 : size * 0.56 < 20;
    const dotAnim = (odd ? 'dwDotB' : 'dwDot') + ' .55s ' + ease + ' .85s both' + (live ? ',dwLive 2s ease-in-out 1.6s infinite' : '');
    const base = 'font-family:\'Source Serif 4\',Georgia,serif;font-weight:600;letter-spacing:-0.02em;color:' + textColor + ';';
    return {
      replay: () => this.setState({ n: this.state.n + 1 }),
      root: 'display:inline-flex;align-items:center;gap:' + Math.round(size * 0.4) + 'px;line-height:1;vertical-align:middle;padding:' + (variant === 'mark' ? 0 : 4) + 'px 0',
      color,
      markPx: String(variant === 'mark' ? size : Math.round(size * 1.1)),
      arc: 'animation:' + (odd ? 'dwArcB' : 'dwArc') + ' .9s ' + ease + ' both' + (small ? ';stroke-width:18' : ''),
      dot: 'transform-box:fill-box;transform-origin:center;animation:' + dotAnim,
      showRowMark: variant !== 'wordmark', showRowText: variant === 'row', showWord: variant === 'wordmark',
      word: base + 'display:inline-flex;align-items:baseline;font-size:' + size + 'px;white-space:nowrap',
      letters: 'display:inline-block;animation:dwLetters .5s ' + ease + ' .1s both',
      letters2: 'display:inline-block;animation:dwLetters .5s ' + ease + ' .3s both',
      inlineBox: 'display:inline-block;width:' + (size * 0.56).toFixed(1) + 'px;height:' + (size * 0.56).toFixed(1) + 'px;margin:0 ' + (size * 0.02).toFixed(1) + 'px;transform:translateY(' + (size * 0.02).toFixed(1) + 'px)',
      rowText: base + 'font-size:' + size + 'px;white-space:nowrap;display:inline-block;animation:dwLetters .5s ' + ease + ' .15s both'
    };
  }
}

const CSS = "body{margin:0}\n@keyframes dwArc{from{stroke-dasharray:0 238.76}to{stroke-dasharray:191.01 238.76}}\n@keyframes dwArcB{from{stroke-dasharray:0 238.76}to{stroke-dasharray:191.01 238.76}}\n@keyframes dwDot{0%{transform:scale(0)}65%{transform:scale(1.35)}82%{transform:scale(.9)}100%{transform:scale(1)}}\n@keyframes dwDotB{0%{transform:scale(0)}65%{transform:scale(1.35)}82%{transform:scale(.9)}100%{transform:scale(1)}}\n@keyframes dwLive{0%,100%{opacity:1}50%{opacity:.35}}\n@keyframes dwLetters{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}\n.dwl .spin{transition:transform .9s cubic-bezier(.2,.8,.2,1)}\n.dwl:hover .spin{transform:rotate(360deg)}\n@media (prefers-reduced-motion: reduce){.dwl *{animation:none!important;transition:none!important}}";

export default class Logo extends Component {
  render() {
    const __dc = this.renderVals() || {};
    return (<>
      <DcStyle css={CSS} />
      <span className="dwl" onMouseEnter={__dc.replay} style={dcStyle(__dc.root)}>{(__dc.showRowMark) ? (<><svg className="spin" width={__dc.markPx} height={__dc.markPx} viewBox="0 0 100 100" role="img" aria-label="DeepWork" style={{ display: "block", flex: "none", overflow: "visible" }}><circle cx="50" cy="50" r="38" fill="none" stroke={__dc.color} strokeWidth="15" strokeLinecap="round" strokeDasharray="191.01 238.76" transform="rotate(-90 50 50)" style={dcStyle(__dc.arc)} /><circle cx="27.7" cy="19.3" r="7.5" fill={__dc.color} style={dcStyle(__dc.dot)} /></svg></>) : null}{(__dc.showWord) ? (<><span aria-label="DeepWork" style={dcStyle(__dc.word)}><span aria-hidden="true" style={dcStyle(__dc.letters)}>DeepW</span><span aria-hidden="true" style={dcStyle(__dc.inlineBox)}><svg className="spin" width="100%" height="100%" viewBox="0 0 100 100" style={{ display: "block", overflow: "visible" }}><circle cx="50" cy="50" r="38" fill="none" stroke={__dc.color} strokeWidth="15" strokeLinecap="round" strokeDasharray="191.01 238.76" transform="rotate(-90 50 50)" style={dcStyle(__dc.arc)} /><circle cx="27.7" cy="19.3" r="7.5" fill={__dc.color} style={dcStyle(__dc.dot)} /></svg></span><span aria-hidden="true" style={dcStyle(__dc.letters2)}>rk</span></span></>) : null}{(__dc.showRowText) ? (<><span style={dcStyle(__dc.rowText)}>DeepWork</span></>) : null}</span>
    </>);
  }
}
Logo.displayName = "Logo";
Logo.designTitle = "DeepWork logo";
Logo.fontLinks = ["https://fonts.googleapis.com/css2?family=Source+Serif+4:opsz,wght@8..60,600&display=swap"];
