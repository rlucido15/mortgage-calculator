import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY, ALLOWED_DOMAIN, ADMINS } from './config.js';
import { listRow, detail, prefill, versionsList, API } from './view.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, detectSessionInUrl: true } });
const $ = id => document.getElementById(id);
const show = id => ['loading', 'signin', 'list', 'detail'].forEach(x => { $(x).hidden = x !== id; });
const here = () => location.origin + location.pathname + location.search;
const scenarioId = () => new URLSearchParams(location.search).get('o');

// ---- sign-in ----
// Show "Sign in with Google" only once Google is turned on in Supabase (Authentication > Providers > Google).
fetch(SUPABASE_URL + '/auth/v1/settings', { headers: { apikey: SUPABASE_KEY } })
  .then(r => r.json()).then(cfg => {
    if (!(cfg && cfg.external && cfg.external.google)) {
      $('googleBtn').hidden = true;
      document.querySelector('.or').textContent = 'Get a one-time sign-in link';
    }
  }).catch(() => {});
$('googleBtn').onclick = () => sb.auth.signInWithOAuth({
  provider: 'google', options: { redirectTo: here(), queryParams: { hd: ALLOWED_DOMAIN, prompt: 'select_account' } }
});
$('linkForm').onsubmit = async e => {
  e.preventDefault();
  const email = $('email').value.trim().toLowerCase(), msg = $('signinMsg');
  msg.hidden = false;
  if (!email.endsWith('@' + ALLOWED_DOMAIN)) { msg.textContent = 'Use your @' + ALLOWED_DOMAIN + ' email.'; return; }
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: here() } });
  msg.textContent = error ? 'Couldn’t send the link: ' + error.message : 'Check your inbox for the sign-in link.';
};
$('signOut').onclick = async () => { await sb.auth.signOut(); location.href = location.pathname; };

let started = false;
sb.auth.onAuthStateChange((_evt, session) => { if (!started) { started = true; setTimeout(() => boot(session), 0); } });
setTimeout(async () => { if (!started) { started = true; boot((await sb.auth.getSession()).data.session); } }, 1500);

async function boot(session) {
  const email = (session?.user?.email || '').toLowerCase();
  if (!session) { show('signin'); return; }
  if (!email.endsWith('@' + ALLOWED_DOMAIN)) {
    await sb.auth.signOut();
    show('signin'); $('signinMsg').hidden = false;
    $('signinMsg').textContent = 'Please sign in with your @' + ALLOWED_DOMAIN + ' account.';
    return;
  }
  $('who').hidden = false; $('whoEmail').textContent = email;
  try {
    const id = scenarioId();
    if (id) await openScenario(id, email); else await openList(email);
  } catch (e) {
    show('detail');
    $('detail').innerHTML = `<a class="back" href="./">← All alerts</a><div class="card"><p>Couldn’t load this: ${String(e.message || e)}</p></div>`;
  }
}

// ---- list ----
async function openList(email) {
  const admin = ADMINS.includes(email);
  const { data, error } = await sb.from('scenarios')
    .select('id, data, status, alerted_on, lo_name').order('alerted_on', { ascending: false }).limit(500);
  if (error) throw error;
  const items = data.map(r => ({ ...r.data, id: r.id, status: r.status, lo_name: r.lo_name }));
  $('listTitle').textContent = admin ? 'All refi alerts' : 'Your refi alerts';
  const draw = () => {
    const f = $('filter').value.trim().toLowerCase();
    const rows = items.filter(s => !f || (s.borrower || '').toLowerCase().includes(f) || (s.loan_id || '').toLowerCase().includes(f));
    $('rows').innerHTML = rows.map(listRow).join('');
    $('empty').hidden = rows.length > 0;
  };
  $('filter').oninput = draw;
  draw();
  show('list');
}

// ---- one scenario: prefilled calculator, versions, status ----
async function openScenario(id, email) {
  const { data: row, error } = await sb.from('scenarios').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!row) throw new Error('this alert isn’t assigned to you, or it hasn’t reached the app yet.');
  const s = { ...row.data, id: row.id };
  $('detail').innerHTML = detail(s);
  document.title = (s.borrower || 'Scenario') + ' · Moxie Refi Engine';
  show('detail');
  if (!s.calc) return;

  const frame = $('calcFrame'), state = $('calcState');
  // grow the calculator frame to its content so the page scrolls as one (no box-in-a-box scrolling)
  const fit = () => { try {
    const d = frame.contentDocument; if (!d || !d.body) return;
    if (document.body.classList.contains('fs')) { frame.style.height = (window.innerHeight - $('work').querySelector('.work-bar').offsetHeight) + 'px'; frame.scrolling = 'yes'; return; }
    frame.scrolling = 'no'; frame.style.height = Math.max(900, d.documentElement.scrollHeight) + 'px';
  } catch (e) {} };
  setInterval(fit, 700); window.addEventListener('resize', fit);
  const setFull = on => { document.body.classList.toggle('fs', on); $('fullBtn').textContent = on ? 'Exit Full Screen' : 'Full Screen'; fit(); };
  $('fullBtn').onclick = () => setFull(!document.body.classList.contains('fs'));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('fs')) setFull(false); });
  let versions = [];
  const load = async (inputs, label) => {
    state.textContent = 'Loading…';
    try { await prefill(frame, { page: s.calc.page, inputs }); state.textContent = label; }
    catch (e) { state.textContent = 'Calculator didn’t load: ' + e.message; }
  };
  const refreshVersions = async () => {
    const { data } = await sb.from('scenario_versions').select('*').eq('scenario_id', id).order('created_at', { ascending: false });
    versions = data || [];
    $('versions').innerHTML = versionsList(versions);
    $('versCount').textContent = versions.length ? '(' + versions.length + ')' : '(none yet)';
    $('versions').querySelectorAll('[data-load]').forEach(b => {
      b.onclick = () => { const v = versions[Number(b.dataset.load)]; load(v.inputs, 'Loaded the version saved ' + new Date(v.created_at).toLocaleString()); };
    });
  };

  $('statusSel').value = row.status || 'open';
  $('statusSel').onchange = async e => {
    const { error } = await sb.from('scenarios').update({ status: e.target.value, updated_at: new Date().toISOString() }).eq('id', id);
    state.textContent = error ? 'Status not saved: ' + error.message : 'Status set to ' + e.target.value;
  };
  $('resetCalc').onclick = () => load(s.calc.inputs, 'Engine numbers restored (not saved until you press Save Version)');
  $('saveCalc').onclick = async () => {
    const api = frame.contentWindow && frame.contentWindow[API[s.calc.page]];
    if (!api) { state.textContent = 'Calculator isn’t ready yet.'; return; }
    const inputs = api.fields();
    delete inputs.bor_fico;                                   // credit scores are never stored
    const results = api.result();
    const btn = $('saveCalc'); btn.disabled = true;
    const { error } = await sb.from('scenario_versions').insert({ scenario_id: id, inputs, results, note: $('saveNote').value.trim() || null });
    btn.disabled = false;
    if (error) { state.textContent = 'Not saved: ' + error.message; return; }
    $('saveNote').value = '';
    state.textContent = 'Saved ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if ((row.status || 'open') === 'open') { $('statusSel').value = 'working'; $('statusSel').onchange({ target: $('statusSel') }); }
    refreshVersions();
  };

  await refreshVersions();
  // open on the latest saved version if there is one, else the engine's inputs
  if (versions.length) load(versions[0].inputs, 'Latest saved version (' + (versions[0].created_by || '').split('@')[0] + ')');
  else load(s.calc.inputs, 'Prefilled with the engine’s numbers');
}
