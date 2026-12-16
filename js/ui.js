// Tiny DOM helpers.
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'value') el.value = v;
    else if (v != null && v !== false) el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter(x => x != null && x !== false));
  return el;
}

const prev = {}; // last fraction per ring id, so rings animate from where they were
export function ring(id, frac, color, label, sub, closeMsg, S = 132) {
  const W = Math.max(5, Math.round(S * 0.1)), r = (S - W) / 2, C = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac || 0));
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${S} ${S}`);
  svg.innerHTML = `<circle class="track" cx="${S / 2}" cy="${S / 2}" r="${r}" stroke-width="${W}"/>` +
    `<circle class="arc" cx="${S / 2}" cy="${S / 2}" r="${r}" stroke-width="${W}" stroke="${color}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - (prev[id] ?? 0))}" transform="rotate(-90 ${S / 2} ${S / 2})"/>`;
  const wrap = h('div', { class: 'ring', style: `width:${S}px;height:${S}px` }, svg, h('div', { class: 'ring-label' }, h('b', null, label), h('small', null, sub)));
  requestAnimationFrame(() => requestAnimationFrame(() => (svg.querySelector('.arc').style.strokeDashoffset = C * (1 - f))));
  if (id in prev && prev[id] < 1 && f >= 1 && closeMsg) { wrap.classList.add('pulse'); toast(closeMsg); buzz([30, 60, 30]); }
  prev[id] = f;
  return wrap;
}

export function toast(msg) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = h('div', { class: 'toast' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}
export const buzz = (p = 15) => navigator.vibrate?.(p);

export function sheet(content) {
  const bg = h('div', { class: 'sheet-bg', onclick: e => e.target === bg && close() }, h('div', { class: 'sheet' }, content));
  const close = () => bg.remove();
  document.body.append(bg);
  return close;
}
