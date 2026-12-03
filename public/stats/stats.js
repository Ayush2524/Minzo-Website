'use strict';
// Read-only referral stats page: fetches /api/minzo-stats, renders, and quietly refreshes every minute.
(() => {
  const $ = s => document.querySelector(s);
  const SVG = 'http://www.w3.org/2000/svg';
  const REFRESH_MS = 60000;
  const fmt = new Intl.NumberFormat('en-IN');
  const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
  const demo = new URLSearchParams(location.search).get('demo') === '1';
  let links = [];
  let shown = false;

  // All data goes through textContent / attributes, never innerHTML.
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v == null) continue;
      if (k === 'class') node.className = v; else if (k === 'text') node.textContent = v; else node.setAttribute(k, v);
    }
    for (const child of children.flat()) if (child != null) node.append(child);
    return node;
  }
  function svg(tag, attrs = {}, text) {
    const node = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text != null) node.textContent = text;
    return node;
  }
  const pct = (num, den) => (den > 0 ? `${Math.round((num / den) * 1000) / 10}%` : '—');
  function enrich(row) {
    const installs = row.installs_android + row.installs_ios, signups = row.signups_android + row.signups_ios;
    return { ...row, installs, signups, created: row.created_at ? Date.parse(row.created_at) : 0 };
  }
  // ?demo=1 previews the layout with obviously generic sample links.
  function sampleData() {
    const names = [['instagram-bio', 'Instagram bio'], ['campus-pune', 'Campus · Pune'], ['youtube-desc', 'YouTube description'], ['newsletter', 'Newsletter'], ['whatsapp-share', 'WhatsApp share'], ['linkedin-post', 'LinkedIn post'], ['college-fest', 'College fest'], ['twitter-bio', 'X / Twitter bio'], ['friends-family', 'Friends & family'], ['podcast', 'Podcast mention'], ['meetup', 'AI meetup'], ['old-flyer', 'Old flyer']];
    return names.map(([code, label], i) => {
      const ia = i > 9 ? 0 : Math.round(140 / (i + 1.3) + ((i * 7) % 5)), ii = Math.round(ia * (0.18 + (i % 3) * 0.08));
      return { code, label, active: i !== names.length - 1, installs_android: ia, installs_ios: ii, signups_android: Math.round(ia * 0.42), signups_ios: Math.round(ii * 0.5), created_at: new Date(Date.now() - (i + 2) * 259200000).toISOString() };
    });
  }

  async function load() {
    if (demo) return render({ generated_at: new Date().toISOString(), links: sampleData() });
    try {
      const res = await fetch('/api/minzo-stats', { credentials: 'omit' });
      const body = await res.json().catch(() => ({}));
      if (res.ok) return render(body);
      // Keep showing the last good numbers if a background refresh fails.
      if (shown) return;
      if (body.code === 'stats_not_installed') return showState('setup');
      return showState('error', body.error);
    } catch { if (!shown) showState('error', 'We couldn’t reach the server. This page will try again shortly.'); }
  }
  const STATES = {
    setup: ['/journey/assets/mascot/raccoon/tangled.png', 'Stats are on their way.', 'The numbers will appear here as soon as tracking is connected.'],
    error: ['/journey/assets/mascot/owl/try_again.png', 'Something got in the way.', 'Stats are temporarily unavailable. This page will try again shortly.']
  };
  function showState(kind, message) {
    const [art, title, text] = STATES[kind];
    $('#dashboard').hidden = true; $('#state').hidden = false;
    $('#state-art').src = art; $('#state-title').textContent = title; $('#state-text').textContent = message || text;
    $('#updated').textContent = '';
  }

  function render(data) {
    links = (data.links || []).map(enrich);
    shown = true;
    $('#state').hidden = true; $('#dashboard').hidden = false;
    $('#data-badge').hidden = !demo;
    $('#updated').textContent = `Updated ${timeFmt.format(new Date(data.generated_at || Date.now()))}`;
    renderKpis(); renderTop(); renderFunnel(); renderTable();
  }
  function totals() {
    const t = { ia: 0, ii: 0, sa: 0, si: 0 };
    for (const l of links) { t.ia += l.installs_android; t.ii += l.installs_ios; t.sa += l.signups_android; t.si += l.signups_ios; }
    return { ...t, installs: t.ia + t.ii, signups: t.sa + t.si };
  }
  function renderKpis() {
    const t = totals(), withActivity = links.filter(l => l.installs + l.signups > 0).length, active = links.filter(l => l.active).length;
    $('#kpi-installs').textContent = fmt.format(t.installs);
    $('#kpi-installs-split').textContent = `${fmt.format(t.ia)} Android · ${fmt.format(t.ii)} iOS`;
    $('#kpi-signups').textContent = fmt.format(t.signups);
    $('#kpi-signups-split').textContent = `${fmt.format(t.sa)} Android · ${fmt.format(t.si)} iOS`;
    $('#kpi-conversion').textContent = pct(t.signups, t.installs);
    $('#kpi-conversion-note').textContent = t.installs ? 'of installs created an account' : 'Waiting for the first install';
    $('#kpi-links').textContent = `${withActivity} / ${links.length}`;
    $('#kpi-links-note').textContent = `${active} active · ${links.length - active} paused`;
  }

  // Horizontal stacked bars: Android + iOS per row on one shared scale, with a 2px gap between segments.
  // Drawn at the container's real width so text stays 13px on every screen size.
  function stackedBars(container, rows, { labelWidth = 150 } = {}) {
    container.replaceChildren();
    const W = Math.max(280, Math.round(container.clientWidth || 640)), rowH = 34, barH = 14, valueW = 44;
    labelWidth = Math.min(labelWidth, Math.round(W * 0.34));
    const x0 = labelWidth, x1 = W - valueW, span = x1 - x0 - 8;
    const scale = span / Math.max(1, ...rows.map(r => r.a + r.b));
    const root = svg('svg', { viewBox: `0 0 ${W} ${rows.length * rowH}`, role: 'img', 'aria-label': rows.map(r => `${r.label}: ${r.a} Android, ${r.b} iOS`).join('; ') });
    rows.forEach((r, i) => {
      const y = i * rowH, by = y + (rowH - barH) / 2, wa = r.a * scale, wb = r.b * scale;
      const g = svg('g', { class: 'row' });
      g.append(svg('rect', { class: 'track', x: x0, y: by, width: span, height: barH, rx: 4 }));
      if (wa > 0) g.append(svg('rect', { class: 'seg-a', x: x0, y: by, width: Math.max(2, wa - (wb > 0 ? 1 : 0)), height: barH, rx: 4 }));
      if (wb > 0) g.append(svg('rect', { class: 'seg-b', x: x0 + wa + (wa > 0 ? 1 : 0), y: by, width: Math.max(2, wb - (wa > 0 ? 1 : 0)), height: barH, rx: 4 }));
      g.append(svg('text', { x: 0, y: y + rowH / 2 + 4.5 }, r.label.length > 20 ? `${r.label.slice(0, 19)}…` : r.label));
      g.append(svg('text', { class: 'value', x: W, y: y + rowH / 2 + 4.5, 'text-anchor': 'end' }, fmt.format(r.a + r.b)));
      g.append(svg('rect', { class: 'hit', x: 0, y, width: W, height: rowH }));
      g.addEventListener('pointermove', e => tip(e, r.label, [['android', 'Android', r.a], ['ios', 'iOS', r.b]], r.note));
      g.addEventListener('pointerleave', hideTip);
      root.append(g);
    });
    container.append(root);
  }
  function emptyChart(container, text) {
    container.replaceChildren(el('div', { class: 'empty-chart' }, el('img', { src: '/journey/assets/mascot/fox/pondering.png', alt: '', width: 84, height: 92 }), el('p', { text })));
  }
  const ranked = () => [...links].sort((a, b) => b.installs - a.installs || b.signups - a.signups || a.label.localeCompare(b.label));
  function renderTop() {
    const top = ranked().filter(l => l.installs > 0).slice(0, 8);
    if (!top.length) return emptyChart($('#top-chart'), 'No installs yet. The first win will show up here.');
    stackedBars($('#top-chart'), top.map(l => ({ label: l.label, a: l.installs_android, b: l.installs_ios, note: `${fmt.format(l.signups)} sign-ups` })));
  }
  function renderFunnel() {
    const t = totals();
    if (!t.installs && !t.signups) emptyChart($('#funnel-chart'), 'The funnel fills in once installs start arriving.');
    else stackedBars($('#funnel-chart'), [{ label: 'Installs', a: t.ia, b: t.ii }, { label: 'Sign-ups', a: t.sa, b: t.si, note: `${pct(t.signups, t.installs)} of installs` }], { labelWidth: 90 });
    $('#platform-facts').replaceChildren(
      el('div', {}, el('strong', { text: pct(t.sa, t.ia) }), el('span', { text: 'Android install → sign-up' })),
      el('div', {}, el('strong', { text: pct(t.si, t.ii) }), el('span', { text: 'iOS install → sign-up' }))
    );
  }
  function countCell(total, a, b) {
    return el('td', { class: `num${total ? '' : ' zero'}` }, el('span', { class: 'big', text: fmt.format(total) }), total ? el('span', { class: 'split', text: `${fmt.format(a)} Android · ${fmt.format(b)} iOS` }) : null);
  }
  function renderTable() {
    const rows = ranked();
    $('#rows').replaceChildren(...(rows.length ? rows.map(l => el('tr', {},
      el('td', {}, el('span', { class: 'link-name' }, el('strong', {}, l.label, l.active ? null : el('span', { class: 'status paused', text: 'PAUSED' })), el('code', { text: l.code }))),
      countCell(l.installs, l.installs_android, l.installs_ios),
      countCell(l.signups, l.signups_android, l.signups_ios),
      el('td', { class: `num${l.installs ? '' : ' zero'}` }, el('span', { class: 'big', text: pct(l.signups, l.installs) })),
      el('td', { text: l.created ? dateFmt.format(new Date(l.created)) : '—' })
    )) : [el('tr', { class: 'empty-row' }, el('td', { colspan: 5, text: 'No tracking links yet.' }))]));
    $('#table-foot').textContent = `${links.length} links · sorted by installs, then sign-ups.`;
  }

  function tip(e, title, series, note) {
    const t = $('#tooltip');
    t.replaceChildren(el('b', { text: title }), ...series.map(([cls, name, v]) => el('div', { class: 't-row' }, el('i', { class: `swatch ${cls}` }), `${name}: ${fmt.format(v)}`)), note ? el('div', { text: note }) : null);
    t.hidden = false;
    t.style.left = `${Math.min(window.innerWidth - t.offsetWidth - 8, Math.max(8, e.clientX + 14))}px`;
    t.style.top = `${Math.max(8, e.clientY - t.offsetHeight - 12)}px`;
  }
  function hideTip() { $('#tooltip').hidden = true; }
  window.addEventListener('scroll', hideTip, { passive: true });
  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (shown) { renderTop(); renderFunnel(); } }, 150); });

  load();
  if (!demo) setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !demo) load(); });
})();
