/* Pointer customisation controls, shared by TV and phone */
(function () {
const { t, el, COLORS, SHAPES, EFFECTS, cursorShape, sanitize } = TVMX;
TVMX.pointerControls = function (host, get, set) {
  const s = get();
  const redraw = patch => { set(sanitize({ ...get(), ...patch })); TVMX.pointerControls(host, get, set); };
  const row = (label, ...c) => el('div', { class: 'set-row' }, el('span', {}, t(label)), el('div', { class: 'choices' }, ...c));
  const btn = (on, content, fn, extra = {}) => el('button', { class: 'btn' + (on ? ' on' : ''), type: 'button', onclick: fn, ...extra }, content);
  const stepper = (key, step, min, max, fmt) => el('div', { class: 'step' },
    btn(false, '−', () => redraw({ [key]: Math.max(min, +(s[key] - step).toFixed(1)) })),
    el('output', {}, fmt(s[key])),
    btn(false, '+', () => redraw({ [key]: Math.min(max, +(s[key] + step).toFixed(1)) })));
  host.replaceChildren(
    row('color', ...COLORS.map(c => { const b = el('button', { class: 'swatch' + (s.color === c ? ' on' : ''), type: 'button', 'aria-label': c, onclick: () => redraw({ color: c }) }); b.style.background = c; return b; })),
    row('size', stepper('size', 8, 16, 120, v => v + 'px')),
    row('speed', stepper('speed', 0.2, 0.4, 4, v => v.toFixed(1) + '×')),
    row('shape', ...SHAPES.map(n => btn(s.shape === n, el('span', { class: 'choice-ic', html: cursorShape(n, s.color).svg }), () => redraw({ shape: n }), { 'aria-label': t('sh_' + n), title: t('sh_' + n) }))),
    row('effect', ...EFFECTS.map(n => btn(s.effect === n, t('fx_' + n), () => redraw({ effect: n }))))
  );
};
})();
