/* ==========================================================================
   Biotech Medical Laboratory — Hardened Interactive & Staff Portal Logic (v2)
   Security: Salted SHA-256 Auth, Brute-Force Lockout, 15m Idle Timeout,
             Anti-Spam Honeypot, Submission Rate Limit, Strict XSS Escaping
   ========================================================================== */
(function () {
  const STORAGE = {
    appts: 'biotech_appointments_v2',
    msgs: 'biotech_messages_v2',
    authCfg: 'biotech_staff_auth_v2',
    lockout: 'biotech_staff_lockout_v2',
    webhook: 'biotech_sync_webhook_v2',
    lastSubmit: 'biotech_last_submit_v2'
  };

  const SESSION_KEY = 'biotech_portal_active_v2';
  const IDLE_LIMIT_MS = 15 * 60 * 1000; // 15 minutes auto-lock
  const RATE_LIMIT_MS = 30 * 1000;      // 30 seconds between form submissions
  const MAX_ATTEMPTS = 5;
  const LOCKOUT_MS = 5 * 60 * 1000;     // 5 minutes brute-force cooldown

  const TESTS = [
    { id: 'fbc', name: 'Full Blood Count (FBC)', category: 'Hematology', prep: 'No fasting required. Stay hydrated.', sample: 'EDTA Whole Blood', turnaround: 'Same Day', pricePage: 'Hematology.html', desc: 'Evaluates RBC, hemoglobin, WBC, and platelet count for infection, dengue monitoring, and anemia.' },
    { id: 'fbs-lipid', name: 'Fasting Blood Sugar & Lipid Profile', category: 'Biochemistry', prep: '10–12 hours overnight fasting required (plain water allowed).', sample: 'Venous Blood', turnaround: 'Same Day', pricePage: 'Biochemistry.html', desc: 'Comprehensive diabetes and cardiovascular cholesterol screening (Total, HDL, LDL, Triglycerides).' },
    { id: 'hba1c', name: 'HbA1c (3-Month Glucose)', category: 'Biochemistry', prep: 'No fasting required.', sample: 'EDTA Whole Blood', turnaround: 'Same Day', pricePage: 'Biochemistry.html', desc: 'Gold-standard indicator of average blood glucose control over the past 2–3 months.' },
    { id: 'lft-rft', name: 'Liver & Renal Profile (LFT / RFT)', category: 'Biochemistry', prep: '8–10 hours fasting preferred for baseline consistency.', sample: 'Serum Blood', turnaround: 'Same Day', pricePage: 'Biochemistry.html', desc: 'Assesses SGOT/SGPT, bilirubin, serum creatinine, urea, and electrolytes for organ health.' },
    { id: 'ecg', name: 'High-Sensitivity 12-Lead ECG', category: 'ECG', prep: 'Avoid chest skin lotions before testing. Rest 5 minutes prior.', sample: 'Non-invasive Cardiac Trace', turnaround: 'Immediate', pricePage: 'ECG Price.html', desc: 'High-sensitivity digital electrocardiogram performed in a private, calm diagnostic room.' },
    { id: 'ufr', name: 'Urine Full Report (UFR)', category: 'Urine', prep: 'Collect clean mid-stream morning urine in a sterile container.', sample: 'Sterile Urine', turnaround: 'Same Day', pricePage: 'Urine.html', desc: 'Microscopic and chemical urinalysis to screen for UTIs, kidney markers, and metabolic signs.' },
    { id: 'urine-culture', name: 'Urine Culture & ABST', category: 'Culture', prep: 'Sterile mid-stream sample prior to starting antibiotics.', sample: 'Sterile Urine Container', turnaround: '48–72 Hours', pricePage: 'Urine.html', desc: 'Identifies bacterial pathogens and antibiotic sensitivity for targeted physician treatment.' },
    { id: 'esr-group', name: 'ESR & Blood Grouping (ABO/Rh)', category: 'Hematology', prep: 'No fasting required.', sample: 'Venous Blood', turnaround: 'Same Day', pricePage: 'Hematology.html', desc: 'Inflammatory marker screening and verified blood group determination.' },
    { id: 'wellness', name: 'Preventive Family Wellness Panel', category: 'Packages', prep: '10–12 hours overnight fasting required.', sample: 'Blood + Urine', turnaround: 'Same Day', pricePage: 'Biochemistry.html', desc: 'Includes FBC, Fasting Blood Sugar, Lipid Profile, Liver & Kidney Profile, and Urine Full Report.' }
  ];

  function safeRead(key, fallback) {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; }
  }
  function safeWrite(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }
  function randomSalt() {
    const arr = new Uint8Array(16);
    crypto.getRandomValues(arr);
    return Array.from(arr).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  async function hashSalted(salt, secret) {
    const data = new TextEncoder().encode(salt + ':' + secret);
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  function esc(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function cleanText(str, maxLen) {
    return String(str || '').replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen || 300);
  }
  function validSLPhone(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    return (digits.length === 10 && digits.startsWith('0')) || (digits.length === 11 && digits.startsWith('94'));
  }
  function waPhone(phone) {
    let d = String(phone || '').replace(/\D/g, '');
    if (d.startsWith('0') && d.length === 10) d = '94' + d.slice(1);
    return d;
  }
  function checkRateLimit() {
    const last = safeRead(STORAGE.lastSubmit, 0);
    const diff = Date.now() - last;
    if (diff < RATE_LIMIT_MS) {
      return Math.ceil((RATE_LIMIT_MS - diff) / 1000);
    }
    return 0;
  }
  function markSubmitted() {
    safeWrite(STORAGE.lastSubmit, Date.now());
  }
  function showToast(title, msg, tone) {
    let wrap = document.getElementById('toastContainer');
    if (!wrap) { wrap = document.createElement('div'); wrap.id = 'toastContainer'; wrap.className = 'toast-container'; document.body.appendChild(wrap); }
    const el = document.createElement('div');
    el.className = 'toast ' + (tone || '');
    el.innerHTML = '<strong>' + esc(title) + '</strong>' + (msg ? '<div style="font-size:0.76rem;opacity:0.92;margin-top:2px;">' + esc(msg) + '</div>' : '');
    wrap.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity 0.25s ease'; setTimeout(() => el.remove(), 260); }, 3800);
  }
  async function forwardWebhook(type, payload) {
    const cfg = safeRead(STORAGE.webhook, { url: '', secret: '' });
    if (!cfg || !cfg.url || !cfg.url.startsWith('https://')) return;
    try {
      await fetch(cfg.url, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, secret: cfg.secret || '', timestamp: new Date().toISOString(), payload })
      });
    } catch (e) {}
  }

  if (typeof WOW === 'function') { new WOW({ mobile: true }).init(); }

  const menuBtn = document.getElementById('mobileMenuBtn');
  const mobileDrawer = document.getElementById('mobileDrawer');
  if (menuBtn && mobileDrawer) { menuBtn.addEventListener('click', () => mobileDrawer.classList.toggle('open')); }

  const waToggle = document.getElementById('waToggleBtn');
  const waPopup = document.getElementById('waPopup');
  const waClose = document.getElementById('waCloseBtn');
  if (waToggle && waPopup) { waToggle.addEventListener('click', () => waPopup.classList.toggle('open')); }
  if (waClose && waPopup) { waClose.addEventListener('click', () => waPopup.classList.remove('open')); }

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'l') { e.preventDefault(); window.location.href = 'lab-portal.html'; }
  });

  // Service Directory
  const testGrid = document.getElementById('testGrid');
  if (testGrid) {
    let activeCat = 'All';
    let query = '';
    function renderTests() {
      const q = query.trim().toLowerCase();
      const items = TESTS.filter((t) => (activeCat === 'All' || t.category === activeCat) && (!q || t.name.toLowerCase().includes(q) || t.category.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q)));
      const emptyEl = document.getElementById('emptyTestState');
      if (!items.length) { testGrid.innerHTML = ''; if (emptyEl) emptyEl.classList.remove('hidden'); return; }
      if (emptyEl) emptyEl.classList.add('hidden');
      testGrid.innerHTML = items.map((t) =>
        '<article class="glass-card test-card wow fadeInUp"><div>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.75rem;"><span class="tag tag-blue">' + esc(t.category) + '</span><span class="tag tag-green">' + esc(t.turnaround) + '</span></div>' +
        '<h3 style="font-size:1.05rem;font-weight:800;">' + esc(t.name) + '</h3>' +
        '<p style="font-size:0.84rem;color:var(--brand-slate);margin-top:0.45rem;">' + esc(t.desc) + '</p>' +
        '<div class="meta-box" style="margin-top:0.9rem;"><div><strong style="color:var(--brand-blue);">Preparation:</strong> ' + esc(t.prep) + '</div><div><strong style="color:var(--brand-navy);">Sample:</strong> ' + esc(t.sample) + '</div></div>' +
        '</div><div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-top:0.5rem;">' +
        '<a href="appoinment.html?test=' + encodeURIComponent(t.name) + '" class="btn btn-primary btn-sm" style="flex:1;">Book Test</a>' +
        '<a href="' + esc(t.pricePage) + '" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Price List</a>' +
        '</div></article>'
      ).join('');
    }
    document.querySelectorAll('.filter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCat = btn.getAttribute('data-cat');
        document.querySelectorAll('.filter-pill').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        renderTests();
      });
    });
    const searchInput = document.getElementById('testSearchInput');
    if (searchInput) searchInput.addEventListener('input', (e) => { query = e.target.value; renderTests(); });
    renderTests();
  }

  // Appointment Form with Honeypot, Rate-Limit & Validation
  const apptForm = document.getElementById('appointmentForm');
  if (apptForm) {
    const params = new URLSearchParams(window.location.search);
    const dateInput = document.getElementById('apptDate');
    if (dateInput) { const today = new Date().toISOString().split('T')[0]; dateInput.min = today; dateInput.value = today; }
    if (params.get('branch') && document.getElementById('apptBranch')) document.getElementById('apptBranch').value = params.get('branch');
    if (params.get('type') && document.getElementById('apptVisitType')) document.getElementById('apptVisitType').value = params.get('type');
    if (params.get('test')) {
      const sSel = document.getElementById('apptService');
      const notesEl = document.getElementById('apptNotes');
      const reqTest = cleanText(params.get('test'), 100);
      if (sSel) {
        let matched = false;
        Array.from(sSel.options).forEach((o) => { if (o.value.toLowerCase().includes(reqTest.toLowerCase().split(' ')[0])) { sSel.value = o.value; matched = true; } });
        if (!matched) { sSel.value = 'Other / Multiple Tests'; if (notesEl) notesEl.value = 'Requested Test: ' + reqTest; }
      }
    }
    apptForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const hp = document.getElementById('apptWebsiteHp');
      if (hp && hp.value) return; // Silently drop bot submissions
      const waitSec = checkRateLimit();
      if (waitSec > 0) { showToast('Please Wait', 'You can submit another request in ' + waitSec + 's.', 'info'); return; }
      const phone = cleanText(document.getElementById('apptPhone').value, 20);
      if (!validSLPhone(phone)) { showToast('Invalid Phone Number', 'Enter a valid Sri Lankan number (e.g. 077 123 4567).', 'error'); return; }

      const list = safeRead(STORAGE.appts, []);
      const rec = {
        id: 'APT-' + Date.now().toString().slice(-6),
        name: cleanText(document.getElementById('apptName').value, 80),
        phone: phone,
        email: cleanText(document.getElementById('apptEmail').value, 100),
        visitType: cleanText(document.getElementById('apptVisitType').value, 40),
        branch: cleanText(document.getElementById('apptBranch').value, 60),
        service: cleanText(document.getElementById('apptService').value, 100),
        date: cleanText(document.getElementById('apptDate').value, 20),
        time: cleanText(document.getElementById('apptTime').value, 60),
        notes: cleanText(document.getElementById('apptNotes').value, 400),
        status: 'Pending',
        createdAt: new Date().toLocaleString()
      };
      list.unshift(rec);
      safeWrite(STORAGE.appts, list);
      markSubmitted();
      forwardWebhook('appointment', rec);
      apptForm.reset();
      if (dateInput) dateInput.value = new Date().toISOString().split('T')[0];
      showToast('Appointment Confirmed', 'Reference ' + rec.id + ' received securely.');
    });

    const waBtn = document.getElementById('apptWhatsAppBtn');
    if (waBtn) {
      waBtn.addEventListener('click', () => {
        const name = cleanText(document.getElementById('apptName').value, 80) || 'Patient';
        const phone = cleanText(document.getElementById('apptPhone').value, 20) || '-';
        const visitType = document.getElementById('apptVisitType').value;
        const branch = document.getElementById('apptBranch').value;
        const service = document.getElementById('apptService').value;
        const date = document.getElementById('apptDate').value;
        const time = document.getElementById('apptTime').value;
        const notes = cleanText(document.getElementById('apptNotes').value, 300);
        const text = 'Hello Biotech Laboratory, I would like to book an appointment:\nName: ' + name + '\nPhone: ' + phone + '\nType: ' + visitType + '\nBranch: ' + branch + '\nTest: ' + service + '\nDate: ' + date + ' (' + time + ')' + (notes ? '\nNotes: ' + notes : '');
        window.open('https://wa.me/94773524143?text=' + encodeURIComponent(text), '_blank', 'noopener,noreferrer');
      });
    }
  }

  // Contact Form with Honeypot, Rate-Limit & Validation
  const contactForm = document.getElementById('contactForm');
  if (contactForm) {
    contactForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const hp = document.getElementById('msgWebsiteHp');
      if (hp && hp.value) return;
      const waitSec = checkRateLimit();
      if (waitSec > 0) { showToast('Please Wait', 'You can send another message in ' + waitSec + 's.', 'info'); return; }
      const phone = cleanText(document.getElementById('msgPhone').value, 20);
      if (!validSLPhone(phone)) { showToast('Invalid Phone Number', 'Enter a valid Sri Lankan number (e.g. 077 123 4567).', 'error'); return; }

      const list = safeRead(STORAGE.msgs, []);
      const rec = {
        id: 'MSG-' + Date.now().toString().slice(-6),
        name: cleanText(document.getElementById('msgName').value, 80),
        phone: phone,
        email: cleanText(document.getElementById('msgEmail').value, 100),
        subject: cleanText(document.getElementById('msgSubject').value, 80),
        message: cleanText(document.getElementById('msgBody').value, 600),
        status: 'Unread',
        createdAt: new Date().toLocaleString()
      };
      list.unshift(rec);
      safeWrite(STORAGE.msgs, list);
      markSubmitted();
      forwardWebhook('message', rec);
      contactForm.reset();
      showToast('Message Sent', 'Our laboratory team will respond shortly.');
    });
  }

  // Hardened Hidden Lab Staff Portal
  const portalApp = document.getElementById('portalApp');
  if (portalApp) {
    const loginScreen = document.getElementById('portalLoginScreen');
    const dashboard = document.getElementById('portalDashboard');
    const loginForm = document.getElementById('staffLoginForm');
    const loginErr = document.getElementById('loginErrorMsg');
    const gateHeading = document.getElementById('portalGateHeading');
    const gateSub = document.getElementById('portalGateSub');
    const gateBtn = document.getElementById('portalGateBtn');
    let idleTimer = null;

    function isAuthed() {
      try { return sessionStorage.getItem(SESSION_KEY) === '1'; } catch (e) { return false; }
    }
    function setAuthed(flag) {
      try { if (flag) sessionStorage.setItem(SESSION_KEY, '1'); else sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
    }
    function resetIdleTimer() {
      if (idleTimer) clearTimeout(idleTimer);
      if (isAuthed()) {
        idleTimer = setTimeout(() => {
          setAuthed(false);
          syncAuthView();
          showToast('Session Locked', 'Auto-locked after 15 minutes of inactivity.', 'info');
        }, IDLE_LIMIT_MS);
      }
    }
    ['mousemove', 'keydown', 'click', 'touchstart'].forEach((ev) => document.addEventListener(ev, resetIdleTimer, { passive: true }));

    function syncAuthView() {
      const cfg = safeRead(STORAGE.authCfg, null);
      if (isAuthed() && cfg && cfg.hash) {
        loginScreen.classList.add('hidden');
        dashboard.classList.remove('hidden');
        resetIdleTimer();
        renderPortalData();
      } else {
        dashboard.classList.add('hidden');
        loginScreen.classList.remove('hidden');
        if (!cfg || !cfg.hash) {
          gateHeading.textContent = 'First-Time Staff Portal Setup';
          gateSub.textContent = 'Create a strong staff passcode (min 8 characters with letters & numbers). Stored locally as a salted SHA-256 hash.';
          gateBtn.textContent = 'Set Passcode & Enter Portal';
        } else {
          gateHeading.textContent = 'Biotech Lab Staff Portal';
          gateSub.textContent = 'Authorized laboratory personnel only · 15-min auto-lock active';
          gateBtn.textContent = 'Unlock Staff Portal';
        }
      }
    }

    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const lock = safeRead(STORAGE.lockout, { fails: 0, until: 0 });
      if (lock.until && Date.now() < lock.until) {
        const mins = Math.ceil((lock.until - Date.now()) / 60000);
        loginErr.textContent = 'Too many failed attempts. Portal locked for ' + mins + ' minute(s).';
        loginErr.classList.remove('hidden');
        return;
      }

      const code = document.getElementById('staffCode').value.trim();
      const cfg = safeRead(STORAGE.authCfg, null);

      if (!cfg || !cfg.hash) {
        if (code.length < 8 || !/[A-Za-z]/.test(code) || !/[0-9]/.test(code)) {
          loginErr.textContent = 'Passcode must be at least 8 characters and include both letters and numbers.';
          loginErr.classList.remove('hidden');
          return;
        }
        const salt = randomSalt();
        const hash = await hashSalted(salt, code);
        safeWrite(STORAGE.authCfg, { salt, hash });
        safeWrite(STORAGE.lockout, { fails: 0, until: 0 });
        setAuthed(true);
        loginErr.classList.add('hidden');
        loginForm.reset();
        syncAuthView();
        showToast('Security Configured', 'Salted SHA-256 staff passcode saved.');
        return;
      }

      const digest = await hashSalted(cfg.salt, code);
      if (digest === cfg.hash) {
        safeWrite(STORAGE.lockout, { fails: 0, until: 0 });
        setAuthed(true);
        loginErr.classList.add('hidden');
        loginForm.reset();
        syncAuthView();
        showToast('Portal Unlocked', 'Session active (auto-locks after 15 min idle).');
      } else {
        const fails = (lock.fails || 0) + 1;
        if (fails >= MAX_ATTEMPTS) {
          safeWrite(STORAGE.lockout, { fails: 0, until: Date.now() + LOCKOUT_MS });
          loginErr.textContent = '5 failed attempts. Locked for 5 minutes for security.';
        } else {
          safeWrite(STORAGE.lockout, { fails, until: 0 });
          loginErr.textContent = 'Incorrect passcode (' + (MAX_ATTEMPTS - fails) + ' attempts remaining).';
        }
        loginErr.classList.remove('hidden');
      }
    });

    document.getElementById('staffLogoutBtn').addEventListener('click', () => {
      setAuthed(false);
      syncAuthView();
      showToast('Locked', 'You have signed out safely.', 'info');
    });

    document.querySelectorAll('.portal-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.getAttribute('data-tab');
        document.querySelectorAll('.portal-tab').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById('panelAppts').classList.toggle('hidden', tab !== 'appointments');
        document.getElementById('panelMsgs').classList.toggle('hidden', tab !== 'messages');
        document.getElementById('panelSettings').classList.toggle('hidden', tab !== 'settings');
      });
    });

    function downloadCsv(filename, rows) {
      if (!rows || !rows.length) { showToast('No Data', 'No records available to export yet.', 'info'); return; }
      const headers = Object.keys(rows[0]);
      const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => '"' + String(r[h] ?? '').replace(/"/g, '""') + '"').join(','))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
      showToast('CSV Exported', filename + ' downloaded.');
    }

    function renderPortalData() {
      const appts = safeRead(STORAGE.appts, []);
      const msgs = safeRead(STORAGE.msgs, []);
      document.getElementById('kpiTotalAppts').textContent = appts.length;
      document.getElementById('kpiPendingAppts').textContent = appts.filter((a) => a.status === 'Pending').length;
      document.getElementById('kpiDoneAppts').textContent = appts.filter((a) => a.status === 'Confirmed' || a.status === 'Completed').length;
      document.getElementById('kpiTotalMsgs').textContent = msgs.length;
      document.getElementById('tabApptCount').textContent = appts.length;
      document.getElementById('tabMsgCount').textContent = msgs.length;
      const whCfg = safeRead(STORAGE.webhook, { url: '', secret: '' });
      if (document.getElementById('syncWebhookUrl') && !document.getElementById('syncWebhookUrl').value) document.getElementById('syncWebhookUrl').value = whCfg.url || '';
      if (document.getElementById('syncWebhookSecret') && !document.getElementById('syncWebhookSecret').value) document.getElementById('syncWebhookSecret').value = whCfg.secret || '';

      const aq = (document.getElementById('adminApptSearch').value || '').trim().toLowerCase();
      const ast = document.getElementById('adminApptStatusFilter').value;
      const fAppts = appts.filter((a) => (ast === 'All' || a.status === ast) && (!aq || a.name.toLowerCase().includes(aq) || a.phone.toLowerCase().includes(aq) || a.service.toLowerCase().includes(aq)));
      const apptsEl = document.getElementById('adminApptsList');
      apptsEl.innerHTML = !fAppts.length
        ? '<div class="glass-card" style="padding:2rem;text-align:center;"><p style="font-weight:700;">No appointments found.</p></div>'
        : fAppts.map((a) => {
            const badge = a.status === 'Completed' ? 'tag-green' : a.status === 'Confirmed' ? 'tag-blue' : a.status === 'Cancelled' ? 'tag-rose' : 'tag-amber';
            const num = waPhone(a.phone);
            const reply = 'Hello ' + a.name + ', this is Biotech Medical Laboratory. Your appointment (' + a.id + ') for ' + a.service + ' on ' + a.date + ' (' + a.time + ') at ' + a.branch + ' is confirmed.';
            return '<div class="glass-card record-card"><div>' +
              '<div style="display:flex;flex-wrap:wrap;gap:0.45rem;align-items:center;margin-bottom:0.4rem;"><strong style="font-size:0.78rem;color:var(--brand-blue);">' + esc(a.id) + '</strong><span class="tag ' + badge + '">' + esc(a.status) + '</span><span class="tag tag-blue">' + esc(a.visitType) + '</span><span style="font-size:0.75rem;color:var(--brand-muted);">' + esc(a.createdAt) + '</span></div>' +
              '<div style="font-weight:800;font-size:1rem;">' + esc(a.name) + ' · <span style="color:var(--brand-blue);">' + esc(a.phone) + '</span></div>' +
              '<div style="font-size:0.82rem;color:var(--brand-slate);margin-top:0.25rem;"><strong>Test:</strong> ' + esc(a.service) + ' | <strong>Branch:</strong> ' + esc(a.branch) + ' | <strong>Slot:</strong> ' + esc(a.date) + ' (' + esc(a.time) + ')</div>' +
              (a.notes ? '<div style="font-size:0.8rem;margin-top:0.4rem;padding:0.45rem 0.7rem;background:#fff;border-radius:8px;border:1px solid rgba(51,104,198,0.12);"><strong>Notes:</strong> ' + esc(a.notes) + '</div>' : '') +
              '</div><div style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;">' +
              '<select data-appt-id="' + esc(a.id) + '" class="form-control appt-status-sel" style="width:auto;padding:0.45rem 0.7rem;font-size:0.8rem;">' +
              ['Pending', 'Confirmed', 'Completed', 'Cancelled'].map((s) => '<option value="' + s + '"' + (a.status === s ? ' selected' : '') + '>' + s + '</option>').join('') + '</select>' +
              (num ? '<a href="https://wa.me/' + num + '?text=' + encodeURIComponent(reply) + '" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm">WhatsApp</a>' : '') +
              '<button type="button" data-del-appt="' + esc(a.id) + '" class="btn btn-outline btn-sm del-appt-btn" style="color:var(--rose);">Delete</button></div></div>';
          }).join('');
      apptsEl.querySelectorAll('.appt-status-sel').forEach((sel) => sel.addEventListener('change', () => {
        const all = safeRead(STORAGE.appts, []); const item = all.find((x) => x.id === sel.getAttribute('data-appt-id'));
        if (item) { item.status = sel.value; safeWrite(STORAGE.appts, all); renderPortalData(); }
      }));
      apptsEl.querySelectorAll('.del-appt-btn').forEach((btn) => btn.addEventListener('click', () => {
        safeWrite(STORAGE.appts, safeRead(STORAGE.appts, []).filter((x) => x.id !== btn.getAttribute('data-del-appt'))); renderPortalData();
      }));

      const mq = (document.getElementById('adminMsgSearch').value || '').trim().toLowerCase();
      const mst = document.getElementById('adminMsgStatusFilter').value;
      const fMsgs = msgs.filter((m) => (mst === 'All' || m.status === mst) && (!mq || m.name.toLowerCase().includes(mq) || m.phone.toLowerCase().includes(mq) || m.message.toLowerCase().includes(mq)));
      const msgsEl = document.getElementById('adminMsgsList');
      msgsEl.innerHTML = !fMsgs.length
        ? '<div class="glass-card" style="padding:2rem;text-align:center;"><p style="font-weight:700;">No messages found.</p></div>'
        : fMsgs.map((m) => {
            const badge = m.status === 'Resolved' ? 'tag-green' : m.status === 'Read' ? 'tag-blue' : 'tag-amber';
            const num = waPhone(m.phone);
            const reply = 'Hello ' + m.name + ', thank you for contacting Biotech Medical Laboratory regarding "' + m.subject + '".';
            return '<div class="glass-card record-card"><div>' +
              '<div style="display:flex;flex-wrap:wrap;gap:0.45rem;align-items:center;margin-bottom:0.4rem;"><strong style="font-size:0.78rem;color:var(--brand-blue);">' + esc(m.id) + '</strong><span class="tag ' + badge + '">' + esc(m.status) + '</span><strong style="font-size:0.82rem;">' + esc(m.subject) + '</strong><span style="font-size:0.75rem;color:var(--brand-muted);">' + esc(m.createdAt) + '</span></div>' +
              '<div style="font-weight:700;font-size:0.95rem;">' + esc(m.name) + ' · <span style="color:var(--brand-blue);">' + esc(m.phone) + '</span></div>' +
              '<p style="font-size:0.84rem;margin-top:0.45rem;padding:0.65rem 0.85rem;background:#fff;border-radius:10px;border:1px solid rgba(51,104,198,0.12);">' + esc(m.message) + '</p>' +
              '</div><div style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;">' +
              '<select data-msg-id="' + esc(m.id) + '" class="form-control msg-status-sel" style="width:auto;padding:0.45rem 0.7rem;font-size:0.8rem;">' +
              ['Unread', 'Read', 'Resolved'].map((s) => '<option value="' + s + '"' + (m.status === s ? ' selected' : '') + '>' + s + '</option>').join('') + '</select>' +
              (num ? '<a href="https://wa.me/' + num + '?text=' + encodeURIComponent(reply) + '" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm">WhatsApp</a>' : '') +
              '<button type="button" data-del-msg="' + esc(m.id) + '" class="btn btn-outline btn-sm del-msg-btn" style="color:var(--rose);">Delete</button></div></div>';
          }).join('');
      msgsEl.querySelectorAll('.msg-status-sel').forEach((sel) => sel.addEventListener('change', () => {
        const all = safeRead(STORAGE.msgs, []); const item = all.find((x) => x.id === sel.getAttribute('data-msg-id'));
        if (item) { item.status = sel.value; safeWrite(STORAGE.msgs, all); renderPortalData(); }
      }));
      msgsEl.querySelectorAll('.del-msg-btn').forEach((btn) => btn.addEventListener('click', () => {
        safeWrite(STORAGE.msgs, safeRead(STORAGE.msgs, []).filter((x) => x.id !== btn.getAttribute('data-del-msg'))); renderPortalData();
      }));
    }

    ['adminApptSearch', 'adminApptStatusFilter', 'adminMsgSearch', 'adminMsgStatusFilter'].forEach((id) => {
      document.getElementById(id)?.addEventListener('input', renderPortalData);
      document.getElementById(id)?.addEventListener('change', renderPortalData);
    });
    document.getElementById('exportApptsCsvBtn').addEventListener('click', () => downloadCsv('biotech-appointments.csv', safeRead(STORAGE.appts, [])));
    document.getElementById('exportMsgsCsvBtn').addEventListener('click', () => downloadCsv('biotech-messages.csv', safeRead(STORAGE.msgs, [])));

    document.getElementById('webhookSettingsForm').addEventListener('submit', (e) => {
      e.preventDefault();
      safeWrite(STORAGE.webhook, {
        url: document.getElementById('syncWebhookUrl').value.trim(),
        secret: document.getElementById('syncWebhookSecret').value.trim()
      });
      showToast('Saved', 'Signed Cloud Sync endpoint updated.');
    });

    document.getElementById('changePassForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const cur = document.getElementById('curPassInput').value.trim();
      const nw = document.getElementById('newPassInput').value.trim();
      const cfg = safeRead(STORAGE.authCfg, null);
      if (!cfg) return;
      if ((await hashSalted(cfg.salt, cur)) !== cfg.hash) { showToast('Error', 'Current passcode is incorrect.', 'error'); return; }
      if (nw.length < 8 || !/[A-Za-z]/.test(nw) || !/[0-9]/.test(nw)) { showToast('Weak Passcode', 'Use at least 8 characters with letters & numbers.', 'error'); return; }
      const salt = randomSalt();
      safeWrite(STORAGE.authCfg, { salt, hash: await hashSalted(salt, nw) });
      e.target.reset();
      showToast('Passcode Updated', 'New salted SHA-256 passcode saved.');
    });

    document.getElementById('loadDemoBtn').addEventListener('click', () => {
      const appts = safeRead(STORAGE.appts, []); const msgs = safeRead(STORAGE.msgs, []);
      appts.unshift({ id: 'APT-' + Math.floor(100000 + Math.random() * 900000), name: 'Kasun Jayawardena (Sample)', phone: '077 456 7890', email: '', visitType: 'Home Sample Collection', branch: 'Veyangoda (Main Lab)', service: 'Biochemistry / Lipid & Fasting Blood Sugar', date: new Date().toISOString().split('T')[0], time: 'Morning (6:30 AM – 9:30 AM) — Fasting', notes: 'Sample preview — Near Veyangoda Station', status: 'Pending', createdAt: new Date().toLocaleString() });
      msgs.unshift({ id: 'MSG-' + Math.floor(100000 + Math.random() * 900000), name: 'Dilani Fernando (Sample)', phone: '071 234 5678', email: '', subject: 'Test Fee Inquiry', message: 'Sample preview — What is the current fee for HbA1c and Lipid Profile?', status: 'Unread', createdAt: new Date().toLocaleString() });
      safeWrite(STORAGE.appts, appts); safeWrite(STORAGE.msgs, msgs); renderPortalData(); showToast('Sample Loaded', 'Preview appointment & message added.', 'info');
    });

    syncAuthView();
  }
})();

/* === Biotech v5: Test Prices Manager (Lab Portal) & Dynamic Service Catalog === */
(function () {
  const PRICES_KEY = 'biotech_v5_test_prices';
  const WA_NUM = '94773524143';
  const DEFAULT_TESTS = [
    { id: 'TST-101', name: 'Full Blood Count (FBC)', category: 'Hematology', prep: 'No fasting needed', desc: 'Evaluates red blood cells, white blood cells, hemoglobin, and platelets for general health and infection screening.', price: '' },
    { id: 'TST-102', name: 'Fasting Blood Sugar (FBS)', category: 'Biochemistry', prep: '8–10 hrs fasting', desc: 'Measures blood glucose levels after fasting to screen and monitor diabetes.', price: '' },
    { id: 'TST-103', name: 'Lipid Profile', category: 'Biochemistry', prep: '10–12 hrs fasting', desc: 'Complete cholesterol panel (Total, HDL, LDL, Triglycerides) to assess cardiovascular health.', price: '' },
    { id: 'TST-104', name: 'HbA1c (3-Month Sugar)', category: 'Biochemistry', prep: 'No fasting needed', desc: 'Reflects average blood sugar control over the past 2 to 3 months without requiring fasting.', price: '' },
    { id: 'TST-105', name: 'Liver Function Test (LFT)', category: 'Biochemistry', prep: 'Same-day report', desc: 'Checks liver enzymes (SGOT/AST, SGPT/ALT), bilirubin, and proteins to evaluate liver health.', price: '' },
    { id: 'TST-106', name: 'Serum Creatinine & Renal', category: 'Biochemistry', prep: 'Same-day report', desc: 'Measures kidney filtration function and key electrolytes for early renal care.', price: '' },
    { id: 'TST-107', name: 'Urine Full Report (UFR)', category: 'Urine', prep: 'Morning sample ideal', desc: 'Microscopic and chemical urine analysis to check urinary tract health, sugar, and protein.', price: '' },
    { id: 'TST-108', name: 'Resting 12-Lead ECG', category: 'Cardiology', prep: 'Immediate trace', desc: 'Quick, painless recording of heart electrical activity performed at our main Veyangoda facility.', price: '' },
    { id: 'TST-109', name: 'Family Wellness Checkup', category: 'Packages', prep: 'Home visit available', desc: 'Combines FBC, FBS, Lipid Profile, Liver & Kidney screening, and UFR for complete annual health monitoring.', price: '' }
  ];

  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function loadTests() {
    try {
      const raw = localStorage.getItem(PRICES_KEY);
      if (!raw) return DEFAULT_TESTS.slice();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.length ? parsed : DEFAULT_TESTS.slice();
    } catch (e) {
      return DEFAULT_TESTS.slice();
    }
  }

  function saveTests(list) {
    try { localStorage.setItem(PRICES_KEY, JSON.stringify(list)); } catch (e) {}
  }

  // Dynamic Service Page Renderer (service.html)
  const dynGrid = document.getElementById('dynamicTestGrid');
  if (dynGrid) {
    let activeCat = 'all';
    const searchEl = document.getElementById('testSearchInput');
    const emptyEl = document.getElementById('emptyTestState');

    function renderPublicTests() {
      const q = (searchEl ? searchEl.value : '').trim().toLowerCase();
      const tests = loadTests().filter((t) => {
        const catOk = activeCat === 'all' || t.category === activeCat;
        const txt = (t.name + ' ' + t.category + ' ' + (t.desc || '')).toLowerCase();
        return catOk && (!q || txt.indexOf(q) !== -1);
      });

      if (!tests.length) {
        dynGrid.innerHTML = '';
        if (emptyEl) emptyEl.classList.remove('hidden');
        return;
      }
      if (emptyEl) emptyEl.classList.add('hidden');

      dynGrid.innerHTML = tests.map((t) => {
        const priceVal = String(t.price || '').trim();
        const waMsg = encodeURIComponent('Hello Biotech Medical Laboratory, please let me know the current price for: ' + t.name);
        const waUrl = 'https://wa.me/' + WA_NUM + '?text=' + waMsg;
        const priceBadge = priceVal
          ? '<div style="font-weight:700;color:#0056B3;font-size:15px;">LKR ' + escHtml(priceVal) + '</div>'
          : '<a href="' + waUrl + '" target="_blank" rel="noopener noreferrer" style="font-weight:600;color:#15803D;font-size:13.5px;"><i class="fa-brands fa-whatsapp"></i> Request Price</a>';
        return (
          '<div class="test-card">' +
            '<span class="test-tag">' + escHtml(t.category) + '</span>' +
            '<h3>' + escHtml(t.name) + '</h3>' +
            '<p>' + escHtml(t.desc || 'Verified clinical diagnostic testing with fast online & WhatsApp reporting.') + '</p>' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:6px;">' +
              '<span style="font-size:13px;color:#5A6A7E;">' + escHtml(t.prep || 'Same-day report') + '</span>' +
              priceBadge +
            '</div>' +
            '<div class="test-meta">' +
              '<a href="' + waUrl + '" target="_blank" rel="noopener noreferrer" style="color:#15803D;font-weight:600;"><i class="fa-brands fa-whatsapp"></i> WhatsApp Price</a>' +
              '<a href="appoinment.html?service=' + encodeURIComponent(t.name) + '" class="card-link" style="margin:0;">Book Test <i class="fa-solid fa-arrow-right"></i></a>' +
            '</div>' +
          '</div>'
        );
      }).join('');
    }

    document.querySelectorAll('.filter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-pill').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        activeCat = btn.getAttribute('data-category') || 'all';
        renderPublicTests();
      });
    });
    if (searchEl) searchEl.addEventListener('input', renderPublicTests);
    renderPublicTests();
  }

  // Staff Portal Test Prices Manager (lab-portal.html)
  const priceListEl = document.getElementById('adminPriceList');
  const addPriceForm = document.getElementById('addTestPriceForm');
  const tabPriceBtn = document.querySelector('.portal-tab[data-tab="prices"]');
  const panelPrices = document.getElementById('panelPrices');

  if (tabPriceBtn && panelPrices) {
    document.querySelectorAll('.portal-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const isPrices = btn.getAttribute('data-tab') === 'prices';
        panelPrices.classList.toggle('hidden', !isPrices);
        if (isPrices) {
          document.getElementById('panelAppts')?.classList.add('hidden');
          document.getElementById('panelMsgs')?.classList.add('hidden');
          document.getElementById('panelSettings')?.classList.add('hidden');
          renderAdminPrices();
        }
      });
    });
  }

  function renderAdminPrices() {
    if (!priceListEl) return;
    const tests = loadTests();
    const countEl = document.getElementById('tabPriceCount');
    if (countEl) countEl.textContent = String(tests.length);

    priceListEl.innerHTML = tests.map((t) => (
      '<tr>' +
        '<td><strong>' + escHtml(t.name) + '</strong><br/><small style="color:#5A6A7E;">' + escHtml(t.prep || '') + '</small></td>' +
        '<td>' + escHtml(t.category) + '</td>' +
        '<td><input type="text" class="form-control price-edit-input" data-id="' + escHtml(t.id) + '" value="' + escHtml(t.price || '') + '" placeholder="Leave blank for WhatsApp" style="min-height:38px;padding:6px 10px;max-width:170px;" /></td>' +
        '<td style="white-space:nowrap;">' +
          '<button type="button" class="btn btn-primary btn-sm save-price-btn" data-id="' + escHtml(t.id) + '">Save</button> ' +
          '<button type="button" class="btn btn-outline btn-sm del-price-btn" data-id="' + escHtml(t.id) + '" style="color:#B91C1C;">Delete</button>' +
        '</td>' +
      '</tr>'
    )).join('');

    priceListEl.querySelectorAll('.save-price-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        const input = priceListEl.querySelector('.price-edit-input[data-id="' + id + '"]');
        const list = loadTests();
        const item = list.find((x) => x.id === id);
        if (item && input) {
          item.price = input.value.trim();
          saveTests(list);
          btn.textContent = 'Saved ✓';
          setTimeout(() => { btn.textContent = 'Save'; }, 1400);
        }
      });
    });

    priceListEl.querySelectorAll('.del-price-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        saveTests(loadTests().filter((x) => x.id !== id));
        renderAdminPrices();
      });
    });
  }

  if (addPriceForm) {
    addPriceForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('newTestName').value.trim();
      const category = document.getElementById('newTestCat').value;
      const prep = document.getElementById('newTestPrep').value.trim() || 'Same-day report';
      const price = document.getElementById('newTestPrice').value.trim();
      const desc = document.getElementById('newTestDesc').value.trim() || 'Clinical diagnostic test performed on automated analyzers.';
      if (!name) return;
      const list = loadTests();
      list.unshift({ id: 'TST-' + Date.now().toString().slice(-6), name, category, prep, desc, price });
      saveTests(list);
      addPriceForm.reset();
      renderAdminPrices();
    });
    renderAdminPrices();
  }
})();
