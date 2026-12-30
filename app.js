/* IDOTAL. Written in 2015-era JavaScript on purpose, so older iPhones and Androids can run it. */
{
/* Small stand-ins for features that phones older than about 2020 lack. */
if (!Element.prototype.replaceChildren) Element.prototype.replaceChildren = function () { while (this.firstChild) this.removeChild(this.firstChild); this.append.apply(this, arguments); };
if (!Array.prototype.flatMap) Array.prototype.flatMap = function (f) { return [].concat.apply([], this.map(f)); };
if (!Object.fromEntries) Object.fromEntries = (list) => list.reduce((o, p) => { o[p[0]] = p[1]; return o; }, {});

/* Loads the four data files, works out the figures and fills every [data-draw] element. */
window.dash = (() => {
  const files = ['calls', 'events', 'positions', 'sentiment'], sources = {}, calcs = {}, draws = {};
  let memo = {};
  files.forEach((id) => { sources[id] = { status: 'loading', data: [] }; });
  const parse = (text) => {
    const rows = []; let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) { if (ch !== '"') cell += ch; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else if (ch === '"') quoted = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (ch !== '\r') cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    const head = rows.shift().map((h) => h.replace(/^\ufeff/, '').trim());
    return rows.filter((r) => r.length > 1).map((r) => head.reduce((o, h, i) => { o[h] = r[i] || null; return o; }, {}));
  };
  const get = (url, done) => {
    const x = new XMLHttpRequest();
    x.open('GET', url); x.timeout = 30000;
    x.onload = () => done(x.status === 200 ? x.responseText : null);
    x.onerror = x.ontimeout = () => done(null);
    x.send();
  };
  const data = (id) => {
    if (sources[id]) return sources[id];
    if (!calcs[id]) return { status: 'missing', data: null };
    if (!memo[id]) {
      const inputs = calcs[id].inputs.map(data), bad = inputs.filter((d) => d.status !== 'ok')[0];
      if (bad) memo[id] = { status: bad.status, data: null };
      else try { memo[id] = { status: 'ok', data: calcs[id].fn.apply(null, inputs.map((d) => d.data)) }; } catch (e) { memo[id] = { status: 'error', data: null }; }
    }
    return memo[id];
  };
  const run = (name) => { const el = document.querySelector('[data-draw="' + name + '"]'); if (el && draws[name]) try { draws[name](el); } catch (e) { if (window.console) console.error(name, e); } };
  const all = () => { memo = {}; Object.keys(draws).forEach(run); };
  const load = () => {
    get('data/updated.json', (t) => {
      try { dash.updated = JSON.parse(t); } catch (e) { dash.updated = dash.updated || null; }
      run('fresh');
    });
    let left = files.length;
    files.forEach((id) => get('data/' + id + '.csv', (t) => {
      let rows = null;
      if (t) try { rows = parse(t); } catch (e) { rows = null; }
      if (rows && rows.length) sources[id] = { status: 'ok', data: rows };
      else if (sources[id].status !== 'ok') sources[id] = { status: 'error', data: [] };
      if (!--left) all();
    }));
  };
  /* Reads one data file again and redraws only the named parts. */
  const reload = (id, names) => get('data/' + id + '.csv', (t) => {
    let rows = null;
    if (t) try { rows = parse(t); } catch (e) { rows = null; }
    if (rows && rows.length) { sources[id] = { status: 'ok', data: rows }; memo = {}; names.forEach(run); }
  });
  return {
    data, load, reload, all, updated: null,
    calc: (id, c) => { calcs[id] = c; },
    draw: (name, fn) => { if (fn) draws[name] = fn; else run(name); }
  };
})();

window.FX_ORDER = ['GBP/USD', 'EUR/USD', 'USD/JPY', 'GBP/JPY', 'EUR/GBP', 'AUD/USD', 'USD/CAD', 'USD/CHF', 'NZD/USD', 'EUR/JPY', 'XAU/USD'];

dash.calc('tally', {
  title: 'Analyst direction by pair',
  description: 'Counts bearish, neutral and bullish views per pair; the lean is the view with the most votes, or Mixed on a tie. Bias is the larger of bearish (Sell) or bullish (Buy) as a share of all views, with exact halves rounded to the even number to match the Shift bias feed.',
  inputs: ['calls'],
  fn: (calls) => {
    const order = ['GBP/USD', 'EUR/USD', 'USD/JPY', 'GBP/JPY', 'EUR/GBP', 'AUD/USD', 'USD/CAD', 'USD/CHF', 'NZD/USD', 'EUR/JPY', 'XAU/USD'];
    const pairs = Array.from(new Set(calls.map((c) => c.pair))).sort((a, b) => {
      const ia = order.indexOf(a), ib = order.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || String(a).localeCompare(String(b));
    });
    return pairs.map((pair) => {
      const rows = calls.filter((c) => c.pair === pair);
      const n = (v) => rows.filter((c) => c.view === v).length;
      const bearish = n('Bearish'), neutral = n('Neutral'), bullish = n('Bullish');
      const top = Math.max(bearish, neutral, bullish);
      const winners = [['Bearish', bearish], ['Neutral', neutral], ['Bullish', bullish]].filter((p) => p[1] === top);
      const share = (100 * Math.max(bearish, bullish)) / rows.length, low = Math.floor(share);
      const pct = share - low === 0.5 ? low + (low % 2) : Math.round(share);
      const bias = bearish === bullish ? 'None' : (bearish > bullish ? 'Sell ' : 'Buy ') + pct + '%';
      const days = rows.map((c) => c.date).filter(Boolean).sort();
      return { pair, from: days[0] || '', to: days[days.length - 1] || '', lean: winners.length === 1 ? winners[0][0] : 'Mixed', bias, bias_pct: bearish === bullish ? 0 : pct, bearish, neutral, bullish, total: rows.length };
    });
  }
});

dash.calc('summary', {
  title: 'Pairs by overall lean',
  description: 'How many pairs lean bearish or bullish overall, and the oldest and newest dates of the views counted.',
  inputs: ['tally'],
  fn: (tally) => [{
    from: tally.map((r) => r.from).filter(Boolean).sort()[0] || '',
    to: tally.map((r) => r.to).filter(Boolean).sort().pop() || '',
    pairs: tally.length,
    bearish_pairs: tally.filter((r) => r.lean === 'Bearish').length,
    bullish_pairs: tally.filter((r) => r.lean === 'Bullish').length
  }]
});

window.fxRows = () => { const t = dash.data('tally'); return t.status === 'ok' && Array.isArray(t.data) ? t.data : []; };
window.fxPicked = () => { const rows = window.fxRows(); return rows.find((r) => r.pair === window.fxPick) || rows[0] || null; };
window.fxChoose = (pair) => {
  window.fxPick = pair;
  ['pair-select', 'overview-body', 'pick-name', 'pick-lean', 'pick-bias', 'pick-range', 'pick-bar', 'pick-bear', 'pick-neu', 'pick-bull', 'calls-body', 'pos-body', 'pos-name', 'pos-charts', 'legs-body', 'crowd-body', 'crowd-gauge', 'timing-body', 'trig-body', 'pick-trig', 'ret-long', 'ret-short', 'ret-asof', 'ret-bar', 'side-list', 'side-pair', 'overall-body', 'pick-overall'].forEach((n) => dash.draw(n));
};

['n-bear', 'n-pairs', 'n-bull'].forEach((name) => {
  const field = { 'n-bear': 'bearish_pairs', 'n-pairs': 'pairs', 'n-bull': 'bullish_pairs' }[name];
  dash.draw(name, (el) => {
    const s = dash.data('summary');
    if (s.status === 'loading') { el.textContent = '—'; return; }
    el.classList.remove('dash-skeleton');
    el.textContent = s.status === 'ok' && s.data && s.data[0] ? String(s.data[0][field]) : '—';
  });
});

dash.draw('overview-body', (tb) => {
  const t = dash.data('tally');
  tb.replaceChildren();
  const msg = (txt) => { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 6; td.textContent = txt; tr.append(td); tb.append(tr); };
  if (t.status === 'loading') return msg('Loading…');
  if (t.status !== 'ok') return msg(t.status === 'error' ? 'Couldn’t load the analyst list.' : '—');
  const picked = window.fxPicked();
  window.fxRows().forEach((r) => {
    const tr = document.createElement('tr');
    tr.dataset.key = r.pair;
    if (picked && r.pair === picked.pair) tr.className = 'is-picked';
    const c = (txt, cls) => { const td = document.createElement('td'); if (cls) td.className = cls; td.textContent = String(txt); return td; };
    const lean = document.createElement('td'); const s = document.createElement('span'); s.className = 'fx-lean ' + r.lean; s.textContent = r.lean; lean.append(s);
    const bias = document.createElement('td'), bs = document.createElement('span'); bias.className = 'nowrap'; bs.className = 'fx-lean ' + (r.bias_pct < 50 ? 'Neutral' : r.bias.startsWith('Sell') ? 'Bearish' : 'Bullish'); bs.textContent = r.bias; bias.append(bs);
    tr.append(c(r.pair, 'nowrap'), lean, bias, c(r.bearish, 'num'), c(r.neutral, 'num'), c(r.bullish, 'num'));
    tr.addEventListener('click', () => {
      window.fxChoose(r.pair);
      const card = document.getElementById('pair-detail');
      if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    tb.append(tr);
  });
});

dash.draw('pair-select', (sel) => {
  const rows = window.fxRows();
  const picked = window.fxPicked();
  sel.replaceChildren(...rows.map((r) => new Option(r.pair, r.pair)));
  if (picked) sel.value = picked.pair;
  sel.onchange = () => window.fxChoose(sel.value);
});

function fxPickText(name, key) {
  dash.draw(name, (el) => {
    const t = dash.data('tally');
    if (t.status === 'loading') { el.textContent = '—'; return; }
    el.classList.remove('dash-skeleton');
    const r = window.fxPicked();
    if (!r) { el.textContent = t.status === 'error' ? 'Couldn’t load' : '—'; return; }
    el.setAttribute('data-where', 'pair=' + r.pair);
    el.textContent = String(r[key]);
    if (key === 'lean') { ['Bearish', 'Bullish', 'Mixed', 'Neutral'].forEach((k) => el.classList.toggle(k, r.lean === k)); }
  });
}
fxPickText('pick-name', 'pair');
fxPickText('pick-lean', 'lean');
fxPickText('pick-bias', 'bias');
fxPickText('pick-bear', 'bearish');
fxPickText('pick-neu', 'neutral');
fxPickText('pick-bull', 'bullish');

window.fxRange = (a, b) => {
  if (!a || !b) return '—';
  const f = (p, d) => d3.utcFormat(p)(new Date(d + 'T00:00:00Z'));
  const end = f('%-d %b %Y', b);
  if (a === b) return end;
  if (a.slice(0, 7) === b.slice(0, 7)) return f('%-d', a) + '–' + end;
  return f(a.slice(0, 4) === b.slice(0, 4) ? '%-d %b' : '%-d %b %Y', a) + ' – ' + end;
};
dash.draw('views-range', (el) => { const s = dash.data('summary'), r = s.status === 'ok' && s.data ? s.data[0] : null; el.textContent = r ? window.fxRange(r.from, r.to) : '—'; });
dash.draw('pick-range', (el) => { const r = window.fxPicked(); el.textContent = r ? window.fxRange(r.from, r.to) : '—'; });

dash.draw('pick-bar', (el) => {
  el.replaceChildren();
  const r = window.fxPicked();
  if (!r || !r.total) return;
  const w = Math.max(120, el.clientWidth || 280), h = 22;
  const parts = [
    { k: 'Bearish', v: r.bearish, c: 'var(--red)' },
    { k: 'Neutral', v: r.neutral, c: 'var(--mute)' },
    { k: 'Bullish', v: r.bullish, c: 'var(--green)' }
  ].filter((p) => p.v > 0);
  const x = d3.scaleLinear().domain([0, r.total]).range([0, w]);
  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${w} ${h}`).attr('height', h)
    .attr('role', 'img').attr('aria-label', `${r.pair}: ${r.bearish} bearish, ${r.neutral} neutral, ${r.bullish} bullish`);
  const tip = d3.select(el).append('div').attr('class', 'fx-tip').attr('hidden', true);
  let acc = 0;
  parts.forEach((p) => {
    const x0 = x(acc); acc += p.v; const x1 = x(acc);
    svg.append('rect').attr('x', x0).attr('y', 0).attr('width', Math.max(0, x1 - x0 - 2)).attr('height', h).attr('rx', 3).style('fill', p.c)
      .on('mouseenter touchstart', () => { tip.attr('hidden', null).style('left', `${((x0 + x1) / 2 / w) * 100}%`).text(`${p.k}: ${p.v} of ${r.total}`); })
      .on('mouseleave', () => tip.attr('hidden', true));
  });
});

dash.draw('calls-body', (tb) => {
  const d = dash.data('calls');
  tb.replaceChildren();
  const msg = (t) => { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 5; td.textContent = t; tr.append(td); tb.append(tr); };
  if (d.status === 'loading') return msg('Loading…');
  if (d.status !== 'ok') return msg(d.status === 'error' ? 'Couldn’t load the analyst list.' : '—');
  const picked = window.fxPicked();
  const rows = d.data.filter((r) => picked && r.pair === picked.pair).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  rows.forEach((r) => {
    const tr = document.createElement('tr');
    tr.dataset.key = r.id;
    const td = (txt, cls) => { const c = document.createElement('td'); if (cls) c.className = cls; c.textContent = txt == null ? '' : txt; return c; };
    const src = document.createElement('td');
    if (r.url && /^https:\/\//.test(r.url)) { const a = document.createElement('a'); a.href = r.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = r.source; src.append(a); }
    else src.textContent = r.source;
    const date = r.date ? d3.utcFormat('%-d %b')(new Date(r.date + 'T00:00:00Z')) : '';
    const view = document.createElement('td'); const tag = document.createElement('span'); tag.className = 'fx-tag ' + r.view; tag.textContent = r.view; view.append(tag);
    tr.append(src, td(date, 'nowrap'), view, td(r.key_level || '—', r.key_level ? 'num' : 'num is-empty'), td(r.summary));
    tb.append(tr);
  });
});

dash.calc('flows', {
  title: 'Fund moves by pair',
  description: 'Change in net futures position (longs minus shorts) between the latest report and the newest one at least 7 days older, turned to each pair’s direction. Under 1% of open contracts counts as Steady.',
  inputs: ['positions', 'tally'],
  fn: (positions, tally) => {
    const dates = Array.from(new Set(positions.map((r) => r.date))).sort();
    if (dates.length < 2) return [];
    const to = dates[dates.length - 1];
    const older = dates.filter((d) => Date.parse(to) - Date.parse(d) >= 7 * 86400000);
    const from = older.length ? older[older.length - 1] : dates[0];
    const at = (d, m) => positions.find((r) => r.date === d && r.market === m);
    const net = (r, g) => (r && r[g + '_long'] !== '' && r[g + '_long'] != null ? Number(r[g + '_long']) - Number(r[g + '_short']) : null);
    const step = (m, g) => {
      const b = at(to, m), n = net(b, g), o = net(at(from, m), g);
      if (n == null || o == null) return null;
      return Math.abs(n - o) < 0.01 * Number(b.open_interest) ? 0 : Math.sign(n - o);
    };
    const act = (s) => (s > 0 ? 'buying' : s < 0 ? 'selling' : 'steady');
    const view = (pair, g) => {
      const [base, quote] = pair.split('/');
      if (base === 'USD' || quote === 'USD') {
        const m = base === 'USD' ? quote : base, dir = base === 'USD' ? -1 : 1, s = step(m, g), n = net(at(to, m), g);
        if (s == null) return ['Not reported', '', 0];
        return [s === 0 ? 'Steady' : s * dir > 0 ? 'Buying' : 'Selling', n * dir > 0 ? 'net long' : 'net short', s * dir];
      }
      const a = step(base, g), b = step(quote, g);
      if (a == null || b == null) return ['Not reported', '', 0];
      const s = Math.sign(a - b);
      return [s > 0 ? 'Buying' : s < 0 ? 'Selling' : a === 0 ? 'Steady' : 'Split', `${base} ${act(a)}, ${quote} ${act(b)}`, s];
    };
    return tally.map((t) => {
      const h = view(t.pair, 'hf'), a = view(t.pair, 'am');
      const funds = Math.sign(h[2] + a[2]);
      const lean = t.lean === 'Bullish' ? 1 : t.lean === 'Bearish' ? -1 : 0;
      const check = h[2] * a[2] < 0 ? 'Funds disagree' : funds === 0 ? 'No clear move' : lean === 0 ? 'No analyst lean' : funds === lean ? 'Same way' : 'Opposite';
      return { pair: t.pair, analysts: t.lean, hedge_funds: h[0], hedge_note: h[1], asset_managers: a[0], asset_note: a[1], check, from, to };
    });
  }
});

dash.calc('legs', {
  title: 'Net fund positions by market',
  description: 'Longs minus shorts in each futures market, with the change since the previous report and since the newest report at least 7 days older.',
  inputs: ['positions'],
  fn: (positions) => {
    const names = { GBP: 'Pound', EUR: 'Euro', JPY: 'Yen', AUD: 'Australian dollar', CAD: 'Canadian dollar', CHF: 'Swiss franc', NZD: 'New Zealand dollar', XAU: 'Gold' };
    const dates = Array.from(new Set(positions.map((r) => r.date))).sort();
    if (dates.length < 2) return [];
    const to = dates[dates.length - 1], last = dates[dates.length - 2];
    const older = dates.filter((d) => Date.parse(to) - Date.parse(d) >= 7 * 86400000);
    const week = older.length ? older[older.length - 1] : dates[0];
    const net = (d, m, g) => { const r = positions.find((x) => x.date === d && x.market === m); return r && r[g + '_long'] ? Number(r[g + '_long']) - Number(r[g + '_short']) : null; };
    const out = [];
    Object.keys(names).forEach((m) => [['hf', 'hedge funds'], ['am', 'asset managers']].forEach(([g, who]) => {
      const n = net(to, m, g), l = net(last, m, g), w = net(week, m, g);
      if (n != null) out.push({ id: m + '-' + g, market: m, label: names[m] + ', ' + who, net: n, since_last: l == null ? null : n - l, since_week: w == null ? null : n - w });
    }));
    return out;
  }
});

window.fxDay = (d) => d3.utcFormat('%-d %b')(new Date(d + 'T00:00:00Z'));
window.fxLegs = () => { const p = window.fxPicked(); return p ? p.pair.split('/').filter((c) => c !== 'USD') : []; };
[['pos-from', 'from'], ['pos-to', 'to']].forEach(([name, k]) => dash.draw(name, (el) => {
  const f = dash.data('flows');
  el.textContent = f.status === 'ok' && f.data && f.data[0] ? window.fxDay(f.data[0][k]) : '—';
}));
dash.draw('pos-name', (el) => { const p = window.fxPicked(); el.textContent = p ? p.pair : '—'; if (p) el.setAttribute('data-where', 'pair=' + p.pair); });

function fxMsgRow(tb, n, st) {
  const tr = document.createElement('tr'), td = document.createElement('td');
  td.colSpan = n; td.textContent = st === 'loading' ? 'Loading…' : st === 'error' ? 'Couldn’t load the fund positions.' : '—';
  tr.append(td); tb.append(tr);
}
dash.draw('pos-body', (tb) => {
  const f = dash.data('flows');
  tb.replaceChildren();
  if (f.status !== 'ok' || !f.data) return fxMsgRow(tb, 5, f.status);
  const picked = window.fxPicked();
  f.data.forEach((r) => {
    const tr = document.createElement('tr'); tr.dataset.key = r.pair;
    if (picked && picked.pair === r.pair) tr.className = 'is-picked';
    const cell = (txt, cls, sub) => { const td = document.createElement('td'), s = document.createElement('span'); s.className = cls; s.textContent = txt; td.append(s); if (sub) { const u = document.createElement('span'); u.className = 'fx-sub'; u.textContent = sub; td.append(u); } return td; };
    const pair = cell(r.pair, ''); pair.className = 'nowrap';
    tr.append(pair, cell(r.analysts, 'fx-lean ' + r.analysts), cell(r.hedge_funds, 'fx-move ' + r.hedge_funds.split(' ')[0].replace('Not', 'No'), r.hedge_note), cell(r.asset_managers, 'fx-move ' + r.asset_managers.split(' ')[0].replace('Not', 'No'), r.asset_note), cell(r.check, 'fx-check' + (r.check === 'Opposite' ? ' is-against' : '')));
    tr.addEventListener('click', () => {
      window.fxChoose(r.pair);
      document.querySelectorAll('#pos-card').forEach((c) => c.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    });
    tb.append(tr);
  });
});
dash.draw('legs-body', (tb) => {
  const l = dash.data('legs');
  tb.replaceChildren();
  if (l.status !== 'ok' || !l.data) return fxMsgRow(tb, 4, l.status);
  const legs = window.fxLegs(), num = d3.format(',d'), chg = d3.format('+,d');
  l.data.filter((r) => legs.includes(r.market)).forEach((r) => {
    const tr = document.createElement('tr'); tr.dataset.key = r.id;
    [[r.label, ''], [num(r.net), 'num'], [r.since_last == null ? '—' : chg(r.since_last), 'num'], [r.since_week == null ? '—' : chg(r.since_week), 'num']].forEach(([t, c]) => { const td = document.createElement('td'); td.className = c; td.textContent = t; tr.append(td); });
    tb.append(tr);
  });
});
dash.draw('pos-charts', (el) => {
  el.replaceChildren();
  const d = dash.data('positions');
  if (d.status !== 'ok') { el.textContent = d.status === 'loading' ? 'Loading…' : d.status === 'error' ? 'Couldn’t load the fund positions.' : '—'; return; }
  const names = { GBP: 'Pound', EUR: 'Euro', JPY: 'Yen', AUD: 'Australian dollar', CAD: 'Canadian dollar', CHF: 'Swiss franc', NZD: 'New Zealand dollar', XAU: 'Gold' };
  const groups = [['hf', 'Hedge funds', 'var(--fx-c1)'], ['am', 'Asset managers', 'var(--fx-c2)']];
  const legs = window.fxLegs(), boxes = legs.map(() => d3.select(el).append('div').attr('class', 'fx-chart'));
  legs.forEach((m, i) => {
    const rows = d.data.filter((r) => r.market === m).sort((a, b) => a.date.localeCompare(b.date)).slice(-26);
    if (!rows.length) return;
    const box = boxes[i];
    box.append('div').attr('class', 'fx-cap').text(names[m] + ' futures');
    const w = Math.max(220, box.node().clientWidth || 300), h = 160, L = 48, R = 14, T = 10, B = 24;
    const pts = rows.map((r) => ({ t: new Date(r.date + 'T00:00:00Z'), date: r.date, hf: r.hf_long ? r.hf_long - r.hf_short : null, am: r.am_long ? r.am_long - r.am_short : null }));
    const vals = pts.flatMap((p) => [p.hf, p.am]).filter((v) => v != null).concat(0);
    const x = d3.scaleUtc().domain(d3.extent(pts, (p) => p.t)).range([L, w - R]);
    const y = d3.scaleLinear().domain(d3.extent(vals)).nice(4).range([h - B, T]);
    const svg = box.append('svg').attr('viewBox', `0 0 ${w} ${h}`).attr('width', '100%').attr('role', 'img')
      .attr('aria-label', names[m] + ' futures net contracts on ' + window.fxDay(pts[pts.length - 1].date) + ': ' + groups.filter((g) => pts[pts.length - 1][g[0]] != null).map((g) => g[1] + ' ' + d3.format(',d')(pts[pts.length - 1][g[0]])).join(', '));
    y.ticks(4).forEach((v) => {
      svg.append('line').attr('x1', L).attr('x2', w - R).attr('y1', y(v)).attr('y2', y(v)).style('stroke', v === 0 ? 'var(--ref)' : 'var(--grid)');
      svg.append('text').attr('x', L - 6).attr('y', y(v)).attr('dy', '0.32em').attr('text-anchor', 'end').text(v === 0 ? '0' : d3.format('~s')(v));
    });
    [pts[0], pts[pts.length - 1]].forEach((p, i) => svg.append('text').attr('x', x(p.t)).attr('y', h - 6).attr('text-anchor', i ? 'end' : 'start').text(window.fxDay(p.date)));
    groups.forEach(([k, , c]) => {
      const q = pts.filter((p) => p[k] != null);
      svg.append('path').attr('d', d3.line((p) => x(p.t), (p) => y(p[k]))(q)).style('fill', 'none').style('stroke', c).style('stroke-width', 2);
      svg.selectAll(null).data(q).join('circle').attr('cx', (p) => x(p.t)).attr('cy', (p) => y(p[k])).attr('r', 3).style('fill', c);
    });
    if (y(0) - T > 20) svg.append('text').attr('class', 'fx-zone up').attr('x', L + 4).attr('y', T + 10).text('BUY side');
    if (h - B - y(0) > 20) svg.append('text').attr('class', 'fx-zone down').attr('x', L + 4).attr('y', h - B - 5).text('SELL side');
    const tip = box.append('div').attr('class', 'fx-tip').attr('hidden', true);
    svg.on('mousemove touchstart touchmove', (e) => {
      const px = d3.pointer(e.touches ? e.touches[0] : e, svg.node())[0], p = d3.least(pts, (q) => Math.abs(x(q.t) - px));
      tip.attr('hidden', null).text(window.fxDay(p.date) + ': ' + groups.filter((g) => p[g[0]] != null).map((g) => (g[0] === 'hf' ? 'funds ' : 'managers ') + d3.format('+,d')(p[g[0]])).join(', ')).style('left', '50%');
    }, { passive: true }).on('mouseleave', () => tip.attr('hidden', true));
  });
});

dash.calc('crowding', {
  title: 'Hedge fund crowding by market',
  description: 'Where the latest net hedge fund position sits between its lowest (0) and highest (100) of the past year. Crowded long: 90 or more and net long. Crowded short: 10 or less and net short.',
  inputs: ['positions'],
  fn: (positions) => {
    const names = { GBP: 'Pound', EUR: 'Euro', JPY: 'Yen', AUD: 'Australian dollar', CAD: 'Canadian dollar', CHF: 'Swiss franc', NZD: 'New Zealand dollar', XAU: 'Gold' };
    const to = positions.map((r) => r.date).sort().pop();
    return Object.keys(names).map((market) => {
      const rows = positions.filter((r) => r.market === market && Date.parse(to) - Date.parse(r.date) <= 366 * 86400000).sort((a, b) => a.date.localeCompare(b.date));
      if (rows.length < 40) return null;
      const nets = rows.map((r) => Number(r.hf_long) - Number(r.hf_short));
      const net = nets[nets.length - 1], low = Math.min(...nets), high = Math.max(...nets);
      const place = high === low ? 50 : Math.round(((net - low) / (high - low)) * 100);
      return { market, name: names[market], net, low, high, place, state: place >= 90 && net > 0 ? 'Crowded long' : place <= 10 && net < 0 ? 'Crowded short' : 'Not crowded' };
    }).filter(Boolean);
  }
});
dash.calc('crowded', {
  title: 'Pairs with a crowding warning',
  description: 'Market crowding turned to each pair’s direction. A pair without the dollar is flagged when one of its currencies is crowded and the other does not cancel it out.',
  inputs: ['crowding', 'tally'],
  fn: (crowding, tally) => tally.map((t) => {
    const [base, quote] = t.pair.split('/');
    const side = (m) => { const c = crowding.find((r) => r.market === m); return !c ? 0 : c.state === 'Crowded long' ? 1 : c.state === 'Crowded short' ? -1 : 0; };
    const s = Math.sign(side(base) - side(quote));
    if (!s) return null;
    const why = [base, quote].filter((m) => side(m)).map((m) => crowding.find((r) => r.market === m)).map((c) => c.name + ' ' + c.state.toLowerCase()).join(', ');
    return { pair: t.pair, warning: s > 0 ? 'Crowded long' : 'Crowded short', why, risk: s > 0 ? 'If funds rush out, it could drop fast' : 'If funds rush to close, it could jump' };
  }).filter(Boolean)
});
dash.draw('crowd-body', (tb) => {
  const c = dash.data('crowded');
  tb.replaceChildren();
  if (c.status !== 'ok' || !c.data) return fxMsgRow(tb, 3, c.status);
  const td = (t, cls, sub) => { const d = document.createElement('td'), s = document.createElement('span'); if (cls) s.className = cls; s.textContent = t; d.append(s); if (sub) { const u = document.createElement('span'); u.className = 'fx-sub'; u.textContent = sub; d.append(u); } return d; };
  if (!c.data.length) { const tr = document.createElement('tr'), d = td('No pair is crowded right now.'); d.colSpan = 3; tr.append(d); tb.append(tr); return; }
  c.data.forEach((r) => {
    const tr = document.createElement('tr'); tr.dataset.key = r.pair;
    const p = td(r.pair); p.className = 'nowrap';
    tr.append(p, td(r.warning, 'fx-crowd', r.why), td(r.risk));
    tr.addEventListener('click', () => { window.fxChoose(r.pair); document.querySelectorAll('#pos-card').forEach((k) => k.scrollIntoView({ behavior: 'smooth', block: 'start' })); });
    tb.append(tr);
  });
});
dash.calc('trigger', {
  title: 'Turnaround trigger by pair',
  description: 'Three checks. 1: hedge funds were within 10% of their one-year extreme, and net on that side, in a report from the last 14 days, and are still net on that side. 2: the latest report moved back from that side by at least 3% of the one-year range since the report before. 3: the analyst bias points the other way. Without the dollar, every crowded currency behind the pair must be cutting.',
  inputs: ['positions', 'tally'],
  fn: (positions, tally) => {
    const names = { GBP: 'Pound', EUR: 'Euro', JPY: 'Yen', AUD: 'Australian dollar', CAD: 'Canadian dollar', CHF: 'Swiss franc', NZD: 'New Zealand dollar', XAU: 'Gold' };
    const day = 86400000, asof = positions.map((r) => r.date).sort().pop();
    const market = (m) => {
      const rows = positions.filter((r) => r.market === m && r.hf_long && r.hf_short && Date.parse(asof) - Date.parse(r.date) <= 366 * day).sort((a, b) => a.date.localeCompare(b.date));
      if (rows.length < 40 || rows[rows.length - 1].date !== asof) return { side: 0 };
      const nets = rows.map((r) => Number(r.hf_long) - Number(r.hf_short));
      const low = Math.min(...nets), range = Math.max(...nets) - low, now = nets[nets.length - 1], before = nets[nets.length - 2];
      if (!range) return { side: 0 };
      const recent = nets.filter((n, i) => Date.parse(asof) - Date.parse(rows[i].date) <= 14 * day);
      const side = now > 0 && recent.some((n) => n > 0 && (n - low) / range >= 0.9) ? 1 : now < 0 && recent.some((n) => n < 0 && (n - low) / range <= 0.1) ? -1 : 0;
      const back = (-side * (now - before)) / range;
      return { side, move: back >= 0.03 ? 'cutting' : back <= -0.03 ? 'still adding' : 'little change' };
    };
    return tally.map((t) => {
      const [base, quote] = t.pair.split('/');
      const b = market(base), q = market(quote), s = Math.sign(b.side - q.side);
      const legs = [[base, b, s], [quote, q, -s]].filter((l) => s && l[1].side === l[2]);
      const bias = t.bias.startsWith('Buy') ? 1 : t.bias.startsWith('Sell') ? -1 : 0;
      const cut = legs.length > 0 && legs.every((l) => l[1].move === 'cutting'), opposite = s !== 0 && bias === -s;
      const met = s ? 1 + (cut ? 1 : 0) + (opposite ? 1 : 0) : 0;
      return {
        pair: t.pair,
        flag: met === 3 ? (s > 0 ? 'Look for a sell' : 'Look for a buy') : met ? met + ' of 3' : 'Off',
        met,
        crowd: s > 0 ? 'Long' : s < 0 ? 'Short' : 'No',
        crowd_note: legs.map((l) => names[l[0]] + (l[1].side > 0 ? ' long' : ' short')).join(', '),
        cutting: !s ? '—' : cut ? 'Yes' : 'Not yet',
        cut_note: legs.map((l) => (legs.length > 1 ? names[l[0]] + ' ' : '') + l[1].move).join(', '),
        against: t.bias,
        against_note: !s ? '' : opposite ? 'other way' : bias ? 'same side' : 'no side',
        asof
      };
    });
  }
});
window.fxFlagClass = (r) => 'fx-flag' + (r.met === 3 ? ' is-on' : r.met === 2 ? ' is-near' : '');
dash.draw('trig-asof', (el) => { const t = dash.data('trigger'); el.textContent = t.status === 'ok' && t.data && t.data[0] ? window.fxDay(t.data[0].asof) : '—'; });
dash.draw('pick-trig', (el) => {
  const t = dash.data('trigger'), p = window.fxPicked(), r = t.status === 'ok' && t.data && p ? t.data.find((x) => x.pair === p.pair) : null;
  el.className = r ? window.fxFlagClass(r) : ''; el.textContent = r ? window.fxFlag(r) : '—';
  if (p) el.setAttribute('data-where', 'pair=' + p.pair);
});
dash.draw('trig-body', (tb) => {
  const t = dash.data('trigger');
  tb.replaceChildren();
  if (t.status !== 'ok' || !t.data) return fxMsgRow(tb, 5, t.status);
  const picked = window.fxPicked();
  const cell = (x, cls, sub) => { const d = document.createElement('td'), s = document.createElement('span'); s.className = cls; s.textContent = x; d.append(s); if (sub) { const u = document.createElement('span'); u.className = 'fx-sub'; u.textContent = sub; d.append(u); } return d; };
  t.data.forEach((r) => {
    const tr = document.createElement('tr'); tr.dataset.key = r.pair;
    if (picked && picked.pair === r.pair) tr.className = 'is-picked';
    const pair = cell(r.pair, ''); pair.className = 'nowrap';
    tr.append(pair, cell(window.fxFlag(r), window.fxFlagClass(r)), cell(r.crowd, r.met ? 'fx-crowd' : 'fx-flag', r.crowd_note), cell(r.cutting, r.cutting === 'Yes' ? 'fx-crowd' : 'fx-flag', r.cut_note), cell(r.against, r.against_note === 'other way' ? 'fx-crowd' : 'fx-flag', r.against_note));
    tr.addEventListener('click', () => { window.fxChoose(r.pair); document.querySelectorAll('#pair-detail').forEach((k) => k.scrollIntoView({ behavior: 'smooth', block: 'start' })); });
    tb.append(tr);
  });
});
dash.calc('retail', {
  title: 'Latest retail positioning by pair',
  description: 'The newest saved reading for each pair: the share of retail traders buying and selling.',
  inputs: ['sentiment'],
  fn: (sentiment) => {
    const latest = {};
    sentiment.forEach((r) => { const at = r.date + 'T' + r.time_utc + ':00Z'; if (!latest[r.pair] || at > latest[r.pair].at) latest[r.pair] = { pair: r.pair, long_pct: Number(r.long_pct), short_pct: Number(r.short_pct), at }; });
    return Object.values(latest);
  }
});
window.fxRetail = () => { const s = dash.data('retail'), p = window.fxPicked(); return s.status === 'ok' && s.data && p ? s.data.find((r) => r.pair === p.pair) || null : null; };
[['ret-long', 'long_pct'], ['ret-short', 'short_pct']].forEach(([name, k]) => dash.draw(name, (el) => { const r = window.fxRetail(); el.textContent = r ? String(r[k]) : '—'; if (r) el.setAttribute('data-where', 'pair=' + r.pair); }));
dash.draw('ret-asof', (el) => {
  const r = window.fxRetail(), st = dash.data('retail').status;
  if (!r) { el.className = ''; el.textContent = st === 'loading' ? 'Loading…' : st === 'error' ? 'Couldn’t load this reading.' : 'No reading yet.'; return; }
  const old = Date.now() - Date.parse(r.at) > 50 * 3600000;
  el.className = old ? 'fx-crowd' : '';
  el.textContent = (old ? 'Out of date, last read ' : 'Read ') + new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(r.at)) + '.';
});
dash.draw('ret-bar', (el) => {
  el.replaceChildren();
  const r = window.fxRetail();
  if (!r) return;
  el.setAttribute('role', 'img'); el.setAttribute('aria-label', r.long_pct + '% buying, ' + r.short_pct + '% selling');
  [[r.long_pct, 'var(--green)'], [r.short_pct, 'var(--red)']].forEach(([n, c]) => { const i = document.createElement('i'); i.style.flex = n + ' 1 0'; i.style.background = c; el.append(i); });
});
dash.calc('sides', {
  title: 'Which side each fund group is on',
  description: 'BUY when net futures contracts are above zero, SELL when below. The note compares with about a week earlier; under 2% of the position counts as little change.',
  inputs: ['legs'],
  fn: (legs) => legs.map((r) => {
    const names = { GBP: 'the pound', EUR: 'the euro', JPY: 'the yen', AUD: 'the Australian dollar', CAD: 'the Canadian dollar', CHF: 'the Swiss franc', NZD: 'the New Zealand dollar', XAU: 'gold' };
    const side = r.net > 0 ? 'BUY' : r.net < 0 ? 'SELL' : 'LEVEL', was = r.since_week == null ? null : r.net - r.since_week;
    const grew = was == null ? 0 : Math.abs(r.net) - Math.abs(was);
    const note = was == null ? '' : was * r.net < 0 ? 'They were on the other side a week earlier.' : Math.abs(grew) < 0.02 * Math.abs(r.net) ? 'About the same as a week earlier.' : grew > 0 ? 'That bet is bigger than a week earlier.' : 'That bet is smaller than a week earlier.';
    return { id: r.id, market: r.market, group: r.id.slice(-2), side, bet: side === 'LEVEL' ? 'no bet either way on ' + names[r.market] : 'betting ' + names[r.market] + (side === 'BUY' ? ' goes up' : ' goes down'), note };
  })
});
dash.calc('pairsides', {
  title: 'Fund side turned to each pair',
  description: 'For a pair with the dollar second, the same side as the currency; with the dollar first, the opposite side. Without the dollar, BUY needs the first currency on BUY and the second on SELL, SELL the reverse, and anything else is MIXED.',
  inputs: ['sides', 'tally'],
  fn: (sides, tally) => tally.map((t) => {
    const [base, quote] = t.pair.split('/');
    const of = (m, g) => { const r = sides.find((x) => x.market === m && x.group === g); return !r ? null : r.side === 'BUY' ? 1 : r.side === 'SELL' ? -1 : 0; };
    const turn = (g) => {
      const b = base === 'USD' ? null : of(base, g), q = quote === 'USD' ? null : of(quote, g);
      if ((base !== 'USD' && b == null) || (quote !== 'USD' && q == null)) return '';
      const s = quote === 'USD' ? b : base === 'USD' ? -q : b === -q ? b : 0;
      return s > 0 ? 'BUY' : s < 0 ? 'SELL' : 'MIXED';
    };
    return { pair: t.pair, hedge_funds: turn('hf'), asset_managers: turn('am') };
  })
});
window.fxTag = (s) => { const b = document.createElement('span'); b.className = 'fx-bs ' + s; b.textContent = s; return b; };
dash.draw('side-list', (el) => {
  const s = dash.data('sides'), legs = window.fxLegs();
  el.replaceChildren();
  if (s.status !== 'ok' || !s.data) { el.textContent = s.status === 'loading' ? 'Loading…' : s.status === 'error' ? 'Couldn’t load the fund positions.' : '—'; return; }
  s.data.filter((r) => legs.includes(r.market)).forEach((r) => {
    const p = document.createElement('p'), dot = document.createElement('i');
    dot.className = 'fx-dot ' + r.group;
    p.append(dot, (r.group === 'hf' ? 'Hedge funds ' : 'Asset managers '), window.fxTag(r.side), ' ' + r.bet + '. ' + r.note);
    el.append(p);
  });
});
dash.draw('side-pair', (el) => {
  const s = dash.data('pairsides'), k = window.fxPicked(), r = s.status === 'ok' && s.data && k ? s.data.find((x) => x.pair === k.pair) : null;
  el.replaceChildren();
  if (!r) return;
  const p = document.createElement('p'), b = document.createElement('b');
  b.textContent = 'What that means for ' + r.pair + ': ';
  p.append(b, 'hedge funds ', window.fxTag(r.hedge_funds || 'LEVEL'));
  if (r.asset_managers) p.append(', asset managers ', window.fxTag(r.asset_managers));
  el.append(p);
  const note = k.pair.startsWith('USD/') ? 'The chart shows the second currency. When that goes up, ' + k.pair + ' goes down, so the side flips.' : (r.hedge_funds === 'MIXED' || r.asset_managers === 'MIXED') ? 'Mixed means they are on the same side of both currencies, so it does not point one way for the pair.' : '';
  if (note) { const n = document.createElement('p'); n.className = 'fx-cap'; n.textContent = note; el.append(n); }
});
dash.calc('overall', {
  title: 'Overall lean by pair',
  description: 'Points for buy or sell: analyst bias 2 (1 if under 50%), asset managers 2, hedge funds 1, retail traders 1 the opposite way when at least 60% are on one side, turnaround trigger 1 when green. Leans when at least two signals agree and the lead is at least half of the points on offer. No lean is given when the fund report is over 14 days old; a retail reading over 50 hours old is left out.',
  inputs: ['tally', 'pairsides', 'trigger', 'retail'],
  fn: (tally, pairsides, trigger, retail) => tally.map((t) => {
    const f = pairsides.find((r) => r.pair === t.pair) || {}, g = trigger.find((r) => r.pair === t.pair) || {}, c = retail.find((r) => r.pair === t.pair);
    const dir = (x) => (/^buy/i.test(x || '') ? 1 : /^sell/i.test(x || '') ? -1 : 0), word = (d) => (d > 0 ? 'buy' : 'sell');
    if (!g.asof || Date.now() - Date.parse(g.asof) > 14 * 86400000) return { pair: t.pair, lean: 'Not enough data', side: 0, points: 0, on_offer: 0, agree: 'The fund report is out of date', against: '' };
    const s = [{ d: dir(t.bias), w: t.bias_pct >= 50 ? 2 : 1, of: 2, n: 'analysts' }];
    if (f.asset_managers) s.push({ d: dir(f.asset_managers), w: 2, of: 2, n: 'asset managers' });
    if (f.hedge_funds) s.push({ d: dir(f.hedge_funds), w: 1, of: 1, n: 'hedge funds' });
    if (c && Date.now() - Date.parse(c.at) <= 50 * 3600000) s.push({ d: c.long_pct >= 60 ? -1 : c.short_pct >= 60 ? 1 : 0, w: 1, of: 1, n: 'opposite of retail traders' });
    if (g.met === 3) s.push({ d: g.flag === 'Look for a buy' ? 1 : -1, w: 1, of: 1, n: 'turnaround trigger' });
    const points = s.reduce((a, x) => a + x.d * x.w, 0), on_offer = s.reduce((a, x) => a + x.of, 0), side = Math.sign(points);
    const list = (d) => s.filter((x) => x.d === d).map((x) => x.n).join(', ');
    const leans = side !== 0 && Math.abs(points) >= on_offer / 2 && s.filter((x) => x.d === side).length >= 2;
    return {
      pair: t.pair, lean: leans ? 'Leaning ' + word(side) : 'No clear lean', side: leans ? side : 0, points, on_offer,
      agree: leans ? 'For: ' + list(side) : 'Bullish: ' + (list(1) || 'none'),
      against: leans ? 'Against: ' + (list(-side) || 'none') : 'Bearish: ' + (list(-1) || 'none')
    };
  })
});
window.fxOvClass = (r) => 'fx-ov ' + (r.side > 0 ? 'buy' : r.side < 0 ? 'sell' : 'none');
dash.draw('pick-overall', (el) => {
  const o = dash.data('overall'), p = window.fxPicked(), r = o.status === 'ok' && o.data && p ? o.data.find((x) => x.pair === p.pair) : null;
  el.className = r ? window.fxOvClass(r) : ''; el.textContent = r ? window.fxLabel(r) : '—';
  if (p) el.setAttribute('data-where', 'pair=' + p.pair);
});
dash.draw('overall-body', (tb) => {
  const o = dash.data('overall');
  tb.replaceChildren();
  if (o.status !== 'ok' || !o.data) return fxMsgRow(tb, 3, o.status);
  const picked = window.fxPicked();
  o.data.forEach((r) => {
    const tr = document.createElement('tr'); tr.dataset.key = r.pair;
    if (picked && picked.pair === r.pair) tr.className = 'is-picked';
    const a = document.createElement('td'), b = document.createElement('td'), c = document.createElement('td'), s = document.createElement('span'), w = document.createElement('span'), u = document.createElement('span');
    a.className = 'nowrap'; a.textContent = r.pair;
    s.className = window.fxOvClass(r); s.textContent = window.fxLabel(r); b.append(s);
    w.className = u.className = 'fx-sub'; w.textContent = r.agree; u.textContent = r.against; c.append(w, u);
    tr.append(a, b, c);
    tr.addEventListener('click', () => { window.fxChoose(r.pair); document.querySelectorAll('#pair-detail').forEach((k) => k.scrollIntoView({ behavior: 'smooth', block: 'start' })); });
    tb.append(tr);
  });
});
dash.draw('crowd-gauge', (el) => {
  el.replaceChildren();
  const c = dash.data('crowding');
  if (c.status !== 'ok' || !c.data) return;
  const f = d3.format(',d'), legs = window.fxLegs();
  legs.map((m) => c.data.find((r) => r.market === m)).filter(Boolean).forEach((r) => {
    const g = d3.select(el).append('div').attr('class', 'fx-gauge');
    const h = g.append('div'); h.append('span').text(r.name + ' hedge fund position, past year: ');
    h.append('span').attr('class', r.state === 'Not crowded' ? null : 'fx-crowd').text(r.state.toLowerCase());
    g.append('div').attr('class', 'fx-track').attr('role', 'img').attr('aria-label', `${r.place} on a scale from 0, the year’s lowest, to 100, the year’s highest`).append('i').style('left', r.place + '%');
    const e = g.append('div').attr('class', 'fx-ends'); e.append('span').text('Low ' + f(r.low)); e.append('span').text('High ' + f(r.high));
  });
});

/* Session hours are fixed local office hours, so daylight saving is handled by the time zone. */
window.fxSessions = [
  { n: 'Tokyo', z: 'Asia/Tokyo', a: 9, b: 18, c: ['JPY', 'AUD', 'NZD'] },
  { n: 'London', z: 'Europe/London', a: 8, b: 17, c: null },
  { n: 'New York', z: 'America/New_York', a: 8, b: 17, c: null }
];
window.fxLocal = (z, t) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: z, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(t).map((x) => [x.type, x.value]));
  return { day: p.weekday, m: (Number(p.hour) % 24) * 60 + Number(p.minute) };
};
window.fxClosed = (t) => { const n = window.fxLocal('America/New_York', t); return n.day === 'Sat' || (n.day === 'Fri' && n.m >= 1020) || (n.day === 'Sun' && n.m < 1020); };
window.fxOpen = (s, t) => { const l = window.fxLocal(s.z, t); return !window.fxClosed(t) && !['Sat', 'Sun'].includes(l.day) && l.m >= s.a * 60 && l.m < s.b * 60; };
window.fxSpan = (ms) => { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? m + ' min' : m < 2880 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : Math.round(m / 1440) + ' days'; };
window.fxEvents = () => { const e = dash.data('events'); return e.status === 'ok' ? e.data.map((r) => Object.assign({}, r, { timed: r.when_utc.includes('T'), t: Date.parse(r.when_utc.includes('T') ? r.when_utc : r.when_utc + 'T00:00:00Z') })).sort((a, b) => a.t - b.t) : []; };
window.fxHoliday = (now) => window.fxEvents().find((e) => e.impact === 'Holiday' && now >= e.t && now < e.t + 86400000);

dash.draw('now-line', (el) => {
  const t = new Date(), h = window.fxHoliday(+t), open = window.fxSessions.filter((s) => window.fxOpen(s, t)).map((s) => s.n);
  const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(t);
  el.textContent = clock + ': ' + (window.fxClosed(t) ? 'the forex market is closed for the weekend.' : h ? h.event + '.' : open.includes('London') && open.includes('New York') ? 'London and New York are both open, the busiest part of the day.' : open.length ? open.join(' and ') + (open.length > 1 ? ' are' : ' is') + ' open.' : 'between the main sessions, usually the quietest hours.');
});
dash.draw('sessions', (el) => {
  const t = new Date();
  el.replaceChildren(...window.fxSessions.map((s) => {
    const open = window.fxOpen(s, t);
    let u = +t; do { u += 60000; } while (window.fxOpen(s, new Date(u)) === open && u - t < 5 * 86400000);
    const d = document.createElement('div'); d.className = 'fx-ses' + (open ? ' is-open' : '');
    const b = document.createElement('b'), x = document.createElement('span'); b.textContent = s.n;
    x.textContent = open ? 'Open, closes in ' + window.fxSpan(u - t) : 'Closed, opens in ' + window.fxSpan(u - t);
    d.append(b, x); return d;
  }));
});
dash.draw('timing-body', (tb) => {
  const e = dash.data('events');
  tb.replaceChildren();
  if (e.status !== 'ok') { const tr = document.createElement('tr'), td = document.createElement('td'); td.colSpan = 3; td.textContent = e.status === 'loading' ? 'Loading…' : 'Couldn’t load the calendar, so check for news elsewhere.'; tr.append(td); tb.append(tr); return; }
  const t = new Date(), now = +t, all = window.fxEvents(), closed = window.fxClosed(t), hol = window.fxHoliday(now), picked = window.fxPicked();
  const open = window.fxSessions.filter((s) => window.fxOpen(s, t));
  window.FX_ORDER.forEach((pair) => {
    const cur = pair.split('/'), mine = all.filter((x) => x.impact === 'High' && cur.includes(x.currency));
    const recent = mine.some((x) => x.timed && now >= x.t && now - x.t < 1800000);
    const next = mine.find((x) => (x.timed ? x.t : x.t + 86400000) > now), gap = next && next.timed ? next.t - now : Infinity;
    const today = next && !next.timed && now >= next.t;
    const live = open.filter((s) => !s.c || s.c.some((c) => cur.includes(c)));
    const both = ['London', 'New York'].every((n) => open.some((s) => s.n === n));
    const v = closed ? ['Market closed', 'quiet'] : recent || gap < 3600000 ? ['Hold off', 'hold'] : gap < 14400000 || today ? ['News soon', 'soon'] : hol && (hol.currency === 'ALL' || cur.includes(hol.currency)) ? ['Holiday, thin', 'soon'] : both ? ['Busiest hours', 'busy'] : live.length ? ['Busy hours', 'busy'] : ['Quiet hours', 'quiet'];
    const tr = document.createElement('tr'); if (picked && picked.pair === pair) tr.className = 'is-picked';
    const a = document.createElement('td'), b = document.createElement('td'), c = document.createElement('td'), s = document.createElement('span'), u = document.createElement('span');
    a.className = 'nowrap'; a.textContent = pair; s.className = 'fx-now ' + v[1]; s.textContent = v[0]; b.append(s);
    c.textContent = next ? next.event : 'Nothing listed'; u.className = 'fx-sub';
    if (next) { u.textContent = today ? 'today, no fixed time' : 'in ' + window.fxSpan(next.t - now); c.append(u); }
    tr.append(a, b, c);
    tr.addEventListener('click', () => { window.fxChoose(pair); document.querySelectorAll('#pair-detail').forEach((k) => k.scrollIntoView({ behavior: 'smooth', block: 'start' })); });
    tb.append(tr);
  });
});
/* Counts down to the second: 2d 04:10:09, then 04:10:09. */
window.fxClock = (ms) => {
  const n = Math.max(0, Math.ceil(ms / 1000)), two = (x) => (x < 10 ? '0' : '') + x, d = Math.floor(n / 86400);
  return (d ? d + 'd ' : '') + two(Math.floor(n / 3600) % 24) + ':' + two(Math.floor(n / 60) % 60) + ':' + two(n % 60);
};
/* A release has figures if any are listed. Speeches, minutes and holidays have none. */
window.fxHasFigures = (r) => !!(r.actual || r.forecast || r.previous);
window.fxAwaiting = (r, now) => r.timed && now >= r.t && !r.actual && window.fxHasFigures(r);
/* Compares two figures only when both are single numbers in the same unit. */
window.fxVersus = (r) => {
  const read = (x) => { const m = /^([-+]?[\d.,]+)\s*([a-z%]*)$/i.exec((x || '').replace('−', '-').trim()); return m ? { n: Number(m[1].replace(/,/g, '')), u: m[2] } : null; };
  const a = read(r.actual), f = read(r.forecast);
  if (!a || !f || a.u !== f.u || isNaN(a.n) || isNaN(f.n)) return '';
  return a.n > f.n ? 'above forecast' : a.n < f.n ? 'below forecast' : 'as forecast';
};
window.fxWhen = (r) => new Intl.DateTimeFormat('en-GB', Object.assign({ weekday: 'short', day: 'numeric', month: 'short' }, r.timed ? { hour: '2-digit', minute: '2-digit' } : { timeZone: 'UTC' })).format(new Date(r.t));
window.fxTick = () => { const now = Date.now(); Array.prototype.forEach.call(document.querySelectorAll('[data-until]'), (el) => { el.textContent = window.fxClock(Number(el.getAttribute('data-until')) - now); }); };

dash.draw('events-next', (el) => {
  el.replaceChildren();
  const now = Date.now(), next = window.fxEvents().filter((x) => x.timed && x.t > now), first = next[0];
  el.hidden = !first;
  if (!first) return;
  const add = (tag, cls, text) => { const x = document.createElement(tag); x.className = cls; x.textContent = text; el.append(x); return x; };
  add('span', 'fx-sub', 'Next release');
  add('div', 'fx-count', '').setAttribute('data-until', first.t);
  next.filter((x) => x.t === first.t).forEach((r) => {
    add('b', 'fx-nextname', r.currency + ': ' + r.event);
    add('span', 'fx-sub', [window.fxWhen(r), r.impact + ' impact', r.forecast && 'forecast ' + r.forecast, r.previous && 'previous ' + r.previous].filter(Boolean).join(', '));
  });
  window.fxTick();
});
dash.draw('events-body', (tb) => {
  const e = dash.data('events');
  tb.replaceChildren();
  const msg = (x) => { const tr = document.createElement('tr'), td = document.createElement('td'); td.colSpan = 6; td.textContent = x; tr.append(td); tb.append(tr); };
  if (e.status !== 'ok') return msg(e.status === 'loading' ? 'Loading…' : 'Couldn’t load the calendar.');
  /* Releases stay for three days with their result, then drop off. */
  const now = Date.now(), all = window.fxEvents(), over = (x) => (x.timed ? x.t : x.t + 86400000) <= now;
  const past = all.filter((x) => x.timed && over(x) && now - x.t < 3 * 86400000).slice(-10), rows = past.concat(all.filter((x) => !over(x)).slice(0, 20));
  if (!rows.length) return msg('No upcoming events are listed, so the calendar needs updating.');
  rows.forEach((r) => {
    const tr = document.createElement('tr'), done = over(r), figures = window.fxHasFigures(r); tr.dataset.key = r.id;
    tr.className = (done ? 'is-done' : '') + (figures ? '' : ' no-figures');
    const cell = (text, cls, label) => { const td = document.createElement('td'); td.className = cls || ''; td.textContent = text; if (label) td.setAttribute('data-label', label); tr.append(td); return td; };
    const sub = (td, text) => { const s = document.createElement('span'); s.className = 'fx-sub'; s.textContent = text; td.append(s); return s; };
    const when = cell(window.fxWhen(r), 'nowrap');
    if (done) sub(when, 'Released');
    else if (r.timed) { const c = sub(when, ''); c.className = 'fx-sub fx-left'; c.setAttribute('data-until', r.t); }
    else sub(when, now >= r.t ? 'Today' : 'No fixed time');
    cell(r.currency === 'ALL' ? 'All' : r.currency);
    const ev = cell('');
    if (/^https:\/\//.test(r.url || '')) { const a = document.createElement('a'); a.href = r.url; a.target = '_blank'; a.rel = 'noopener'; a.style.color = 'inherit'; a.textContent = r.event; ev.append(a); } else ev.textContent = r.event;
    sub(ev, r.impact === 'Holiday' ? 'Holiday' : r.impact + ' impact');
    const act = cell(r.actual || (window.fxAwaiting(r, now) ? 'Awaiting' : '—'), 'num' + (r.actual ? ' fx-actual' : ''), 'Actual'), vs = window.fxVersus(r);
    if (vs) sub(act, vs);
    cell(r.forecast || '—', 'num', 'Forecast'); cell(r.previous || '—', 'num', 'Previous');
    tb.append(tr);
  });
  window.fxTick();
});
/* Ticks every second. When a release time passes it redraws, then looks for the result every five minutes for three hours. */
{
  const parts = ['timing-body', 'events-next', 'events-body', 'hero-next']; let last = Date.now(), asked = Date.now();
  clearInterval(window.fxSecond);
  window.fxSecond = setInterval(() => {
    if (document.hidden) return;
    const now = Date.now(), all = window.fxEvents();
    if (all.some((x) => x.t > last && x.t <= now)) parts.forEach((n) => dash.draw(n)); else window.fxTick();
    last = now;
    if (now - asked > 300000 && all.some((x) => window.fxAwaiting(x, now) && now - x.t < 3 * 3600000)) { asked = now; dash.reload('events', parts); }
  }, 1000);
}
clearInterval(window.fxTimer);
window.fxTimer = setInterval(() => ['now-line', 'sessions', 'timing-body', 'events-next', 'events-body', 'hero-next'].forEach((n) => dash.draw(n)), 60000);

/* Bias labels as the brand guide words them. */
window.fxLabel = (r) => (r.side > 0 ? 'Bullish' : r.side < 0 ? 'Bearish' : !r.on_offer ? 'Not enough data' : /none$/.test(r.agree) || /none$/.test(r.against) ? 'Neutral' : 'Mixed');
window.fxFlag = (r) => (r.met === 3 ? (r.flag === 'Look for a buy' ? 'Points bullish' : 'Points bearish') : r.flag);

/* First screen: the chosen pair, its bias, what each source says and the next big event. */
dash.draw('hero-select', (sel) => {
  const picked = window.fxPicked();
  sel.replaceChildren(...window.fxRows().map((r) => new Option(r.pair, r.pair)));
  if (picked) sel.value = picked.pair;
  sel.onchange = () => window.fxChoose(sel.value);
});
dash.draw('hero-bias', (el) => {
  const o = dash.data('overall'), p = window.fxPicked(), r = o.status === 'ok' && p ? o.data.find((x) => x.pair === p.pair) : null;
  const t = r ? window.fxLabel(r) : o.status === 'error' ? 'Couldn’t load' : '—';
  el.className = 'fx-biasword ' + ({ Bullish: 'up', Bearish: 'down', Mixed: 'mix' }[t] || 'flat');
  el.textContent = ({ Bullish: '▲ ', Bearish: '▼ ' }[t] || '') + t;
});
dash.draw('hero-why', (el) => {
  const o = dash.data('overall'), p = window.fxPicked(), r = o.status === 'ok' && p ? o.data.find((x) => x.pair === p.pair) : null;
  el.textContent = !r || !r.on_offer ? '' : r.side ? 'Ahead by ' + Math.abs(r.points) + ' of ' + r.on_offer + ' points across the sources.' : 'The sources do not agree strongly enough to lean either way.';
});
dash.draw('hero-sources', (el) => {
  const p = window.fxPicked(); el.replaceChildren();
  if (!p) return;
  const at = (id) => { const d = dash.data(id); return d.status === 'ok' ? d.data.find((x) => x.pair === p.pair) || {} : {}; };
  const f = at('pairsides'), g = at('trigger'), c = at('retail'), asof = g.asof ? 'futures report, ' + window.fxDay(g.asof) : 'futures report';
  const side = (x) => (x === 'BUY' ? 'Bullish' : x === 'SELL' ? 'Bearish' : x === 'MIXED' ? 'Mixed' : 'Not reported');
  [
    ['Analysts', p.total + ' published views, ' + window.fxRange(p.from, p.to), p.lean],
    ['Asset managers', asof, side(f.asset_managers)],
    ['Hedge funds', asof, side(f.hedge_funds)],
    ['Retail traders', c.at ? 'read ' + window.fxDay(c.at.slice(0, 10)) + (Math.max(c.long_pct, c.short_pct) >= 60 ? ', counted the opposite way' : ', under 60% so not counted') : '', c.pair ? (c.long_pct >= c.short_pct ? c.long_pct + '% buying' : c.short_pct + '% selling') : 'No reading']
  ].forEach(([name, note, v]) => {
    const row = document.createElement('div'), l = document.createElement('span'), b = document.createElement('b'), s = document.createElement('small'), r = document.createElement('strong');
    row.className = 'fx-src'; b.textContent = name; s.textContent = note; l.append(b, s);
    r.className = { Bullish: 'up', Bearish: 'down', Mixed: 'mix' }[v] || 'flat'; r.textContent = ({ Bullish: '▲ ', Bearish: '▼ ' }[v] || '') + v;
    row.append(l, r); el.append(row);
  });
});
dash.draw('hero-next', (el) => {
  const p = window.fxPicked(), now = Date.now(); el.replaceChildren();
  const e = p && window.fxEvents().find((x) => x.impact === 'High' && p.pair.split('/').includes(x.currency) && (x.timed ? x.t : x.t + 86400000) > now);
  if (!e) { el.textContent = 'No major event is listed for this pair.'; return; }
  const b = document.createElement('b'); b.textContent = 'Next: ';
  el.append(b, e.event + (e.timed ? ', in ' : now >= e.t ? ', today' : ', in ' + window.fxSpan(e.t - now)));
  if (e.timed) { const c = document.createElement('span'); c.className = 'fx-left'; c.setAttribute('data-until', e.t); el.append(c); window.fxTick(); }
});

/* How fresh the figures are. Each date is written when that file is replaced. */
dash.draw('fresh', (el) => {
  const u = dash.updated;
  if (!u) { el.textContent = ''; return; }
  const at = (t) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(t));
  const old = Date.now() - Date.parse(u.calls) > 80 * 3600000;
  el.className = 'fx-cap' + (old ? ' fx-crowd' : '');
  el.textContent = (old ? 'Out of date. ' : '') + 'Analyst views updated ' + at(u.calls) + ', fund positions ' + at(u.positions) + ', your time.';
});

window.fxPick = (() => { try { return sessionStorage.getItem('fx-pair'); } catch (e) { return null; } })();
const fxChooseBase = window.fxChoose;
window.fxChoose = (pair) => { try { sessionStorage.setItem('fx-pair', pair); } catch (e) { /* private browsing */ } fxChooseBase(pair); ['hero-select', 'hero-bias', 'hero-why', 'hero-sources', 'hero-next'].forEach((n) => dash.draw(n)); };

let fxWide = window.innerWidth, fxLoaded = Date.now(), fxWait;
window.addEventListener('resize', () => {
  if (window.innerWidth === fxWide) return;
  fxWide = window.innerWidth; clearTimeout(fxWait);
  fxWait = setTimeout(() => ['pick-bar', 'pos-charts'].forEach((n) => dash.draw(n)), 150);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden || Date.now() - fxLoaded < 600000) return;
  fxLoaded = Date.now(); dash.load();
});
dash.all();
dash.load();
}
