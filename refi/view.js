// Pure rendering for the Refi Engine app (no Firebase here, so it can be tested with sample data).
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = v => (v == null || v === '' || isNaN(v)) ? '—' : '$' + Math.round(Number(v)).toLocaleString('en-US');
export const pct = v => (v == null || v === '' || isNaN(v)) ? '—' : Number(v).toFixed(3).replace(/0$/, '') + '%';
const KIND = { rate: 'Refi', equity: 'Equity', arm: 'ARM' };
const noOrphan = s => { const i = s.lastIndexOf(' '); return i > 0 ? s.slice(0, i) + '&nbsp;' + s.slice(i + 1) : s; };

export function headline(s) {
  const first = esc((s.borrower || '').split(' ')[0]);
  if (s.kind === 'equity') return `${first} has about ${money(s.cash_out)} in available equity`;
  if (s.kind === 'arm') return `${first}'s ARM adjusts soon. Review a fixed-rate refi.`;
  return s.monthly_savings > 0 ? `${first} can save ${money(s.monthly_savings)}/mo` : `${first} has a refi option`;
}

export function listRow(s) {
  const value = s.kind === 'equity' ? `${money(s.cash_out)} equity` : (s.monthly_savings > 0 ? `${money(s.monthly_savings)}/mo` : 'Review');
  return `<a class="row" href="?o=${encodeURIComponent(s.id)}">
    <div><div class="b">${esc(s.borrower)}</div><div class="s">${esc(s.address)}</div></div>
    <div><span class="tag ${esc(s.kind)}">${KIND[s.kind] || 'Refi'}</span><div class="s">${esc(s.proposed && s.proposed.program)}</div></div>
    <div class="s">${pct(s.current && s.current.rate)} → ${pct(s.proposed && s.proposed.rate)}<br>Alerted ${esc(s.created)}${s.lo_name ? ' · ' + esc(s.lo_name) : ''}</div>
    <div class="v">${value}</div></a>`;
}

export function detail(s) {
  const c = s.current || {}, p = s.proposed || {}, eq = s.kind === 'equity';
  const be = (!eq && s.cash_to_close > 0 && s.monthly_savings > 0) ? Math.round(s.cash_to_close / s.monthly_savings) + ' months' : '—';
  const warns = (s.warnings || []).map(w => `<div class="warn">${esc(w)}</div>`).join('');
  const est = s.calc && s.calc.estimates && s.calc.estimates.length
    ? `<p class="note">Estimated by the engine, check before quoting: ${esc(s.calc.estimates.join('; '))}.</p>` : '';
  return `<div class="wrap"><a class="back" href="./">← All alerts</a>
  <div class="hero"><span class="tag ${esc(s.kind)}">${KIND[s.kind] || 'Refi'} alert</span>
    <h1>${noOrphan(headline(s))}</h1>
    <div class="sub">${esc(p.program)} · ${esc(s.address)}</div></div>
  <div class="grid">
    <div class="card"><h2>Current vs proposed</h2><table class="cmp">
      <tr><th></th><td>Current</td><td class="new">Proposed</td></tr>
      <tr><th>Program</th><td>${esc(c.program)}</td><td class="new">${esc(p.program)}</td></tr>
      <tr><th>Rate</th><td>${pct(c.rate)}</td><td class="new">${pct(p.rate)}</td></tr>
      <tr><th>Payment</th><td>${money(c.payment)}</td><td class="new">${money(p.payment)}</td></tr>
      <tr><th>Loan amount</th><td>${money(c.balance)}</td><td class="new">${money(p.amount)}</td></tr>
      <tr><th>Lender</th><td>${esc(c.lender) || '—'}</td><td class="new">${esc(p.lender) || '—'}</td></tr>
      <tr><th>${eq ? 'Cash to client' : 'Cash to close'}</th><td></td><td class="new">${money(eq ? s.cash_out : s.cash_to_close)}</td></tr>
      ${eq ? '' : `<tr><th>Break-even</th><td></td><td class="new">${be}</td></tr>`}
      <tr><th>YSP</th><td></td><td class="new">${p.ysp == null ? '—' : Number(p.ysp).toFixed(2) + ' pts'}</td></tr>
    </table></div>
    <div class="card"><h2>Why this loan was flagged</h2><p>${esc(s.reason)}</p>${warns}
      <p class="note">Loan ${esc(s.loan_id)} · funded ${esc(s.funded || '—')} · pricing ${s.pricing && s.pricing.sample ? 'SAMPLE (simulation)' : 'effective ' + esc(s.pricing && s.pricing.effective)}${s.calc ? ' · ' + esc(s.calc.status) : ''}${s.route_reason ? ' · ' + esc(s.route_reason) : ''}</p></div>
  </div>
  ${s.calc ? `</div><section class="work" id="work">
    <div class="work-bar">
      <div class="work-title">
        <h2>Work this scenario <span class="tip" tabindex="0" data-tip="The calculator below starts with the engine's numbers. Change anything you need, then Save Version to keep a copy. The engine's original numbers never change.">i</span></h2>
        <div class="muted small" id="calcState">Prefilled with the engine's numbers</div>
      </div>
      <div class="work-actions">
        <label class="status-lbl" data-tip="Where this lead stands. Open = not worked yet, Working = in progress, Closed = done or not moving forward. Saving a version moves an Open lead to Working.">Lead status
          <select id="statusSel"><option value="open">Open</option><option value="working">Working</option><option value="closed">Closed</option></select></label>
        <button class="btn ghost" id="resetCalc" type="button" data-tip="Put the engine's original inputs back in the calculator. Your saved versions stay.">Restore Engine Numbers</button>
        <button class="btn" id="saveCalc" type="button" data-tip="Save the calculator exactly as it is now, with your note. Every save is kept and can be loaded again.">Save Version</button>
        <button class="btn ghost" id="fullBtn" type="button" data-tip="Hide everything except the calculator. Press again or Esc to come back.">Full Screen</button>
      </div>
    </div>
    <div class="work-sub">
      <input id="saveNote" class="note-in" maxlength="300" placeholder="Note for this version (optional), e.g. client wants $5k more cash out">
      <details class="vers-box" id="versBox"><summary>Saved versions <span id="versCount" class="muted small"></span></summary><div id="versions" class="versions"></div></details>
    </div>
    <iframe id="calcFrame" title="Calculator" scrolling="no"></iframe>${est}
  </section><div class="wrap-end">`
    : `<p class="note">${eq ? 'Equity alerts are priced as a cash-out refi. Run the numbers in Arive before quoting.' : ''}</p>`}</div>`;
}

export const API = { 'conventional-rt': 'MX_CONV', 'fha-streamline': 'MX_FHA', 'va-irrrl': 'MX_VA' };

export function versionsList(vs) {
  if (!vs.length) return '<p class="muted small">Nothing saved yet. Each time you press Save Version, a copy shows up here so you can load it again later.</p>';
  return '<table class="vers"><tr><th>Saved</th><th>By</th><th>Rate</th><th>Savings</th><th>Note</th><th></th></tr>' + vs.map((v, i) => {
    const r = v.results || {}, inp = v.inputs || {};
    const rate = inp.conv_nrate || inp.fha_nrate || inp.va_nrate || '';
    const sav = r.monthlySavings != null ? money(r.monthlySavings) + '/mo' : '—';
    return `<tr><td>${esc(new Date(v.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</td>
      <td>${esc((v.created_by || '').split('@')[0])}</td><td>${rate ? esc(rate) + '%' : '—'}</td><td>${sav}</td>
      <td>${esc(v.note || '')}</td><td><button class="link-btn" data-load="${i}" type="button">Load</button></td></tr>`;
  }).join('') + '</table>';
}

// Fill the calculator (same origin: ../<page>/) with inputs using the calculator's own API.
export function prefill(frame, calc) {
  const api = API[calc.page];
  return new Promise((resolve, reject) => {
    frame.onload = () => {
      let tries = 0;
      const t = setInterval(() => {
        const w = frame.contentWindow;
        if (w && w[api] && typeof w[api].run === 'function') {
          clearInterval(t);
          try { resolve(w[api].run(calc.inputs)); } catch (e) { reject(e); }
        } else if (++tries > 100) { clearInterval(t); reject(new Error('Calculator did not load')); }
      }, 100);
    };
    frame.src = `../${calc.page}/index.html`;
  });
}
