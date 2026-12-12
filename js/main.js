/* ==========================================================================
   Biotech Medical Laboratory — Shared Interactive Logic & Lab Staff Portal
   ========================================================================== */
(function () {
  const STORAGE = {
    appts: 'biotech_appointments_v1',
    msgs: 'biotech_messages_v1',
    auth: 'biotech_staff_session_v1',
    webhook: 'biotech_sync_webhook_v1'
  };

  const TESTS = [
    {
      id: 'fbc',
      name: 'Full Blood Count (FBC)',
      category: 'Hematology',
      prep: 'No fasting required. Stay hydrated.',
      sample: 'EDTA Whole Blood',
      turnaround: 'Same Day',
      pricePage: 'Hematology.html',
      desc: 'Evaluates RBC, hemoglobin, WBC, and platelet count for infection, dengue monitoring, and anemia.'
    },
    {
      id: 'fbs-lipid',
      name: 'Fasting Blood Sugar & Lipid Profile',
      category: 'Biochemistry',
      prep: '10–12 hours overnight fasting required (plain water allowed).',
      sample: 'Venous Blood',
      turnaround: 'Same Day',
      pricePage: 'Biochemistry.html',
      desc: 'Comprehensive diabetes and cardiovascular cholesterol screening (Total, HDL, LDL, Triglycerides).'
    },
    {
      id: 'hba1c',
      name: 'HbA1c (3-Month Glucose)',
      category: 'Biochemistry',
      prep: 'No fasting required.',
      sample: 'EDTA Whole Blood',
      turnaround: 'Same Day',
      pricePage: 'Biochemistry.html',
      desc: 'Gold-standard indicator of average blood glucose control over the past 2–3 months.'
    },
    {
      id: 'lft-rft',
      name: 'Liver & Renal Profile (LFT / RFT)',
      category: 'Biochemistry',
      prep: '8–10 hours fasting preferred for baseline consistency.',
      sample: 'Serum Blood',
      turnaround: 'Same Day',
      pricePage: 'Biochemistry.html',
      desc: 'Assesses SGOT/SGPT, bilirubin, serum creatinine, urea, and electrolytes for organ health.'
    },
    {
      id: 'ecg',
      name: 'High-Sensitivity 12-Lead ECG',
      category: 'ECG',
      prep: 'Avoid chest skin lotions before testing. Rest 5 minutes prior.',
      sample: 'Non-invasive Cardiac Trace',
      turnaround: 'Immediate',
      pricePage: 'ECG Price.html',
      desc: 'High-sensitivity digital electrocardiogram performed in a private, calm diagnostic room.'
    },
    {
      id: 'ufr',
      name: 'Urine Full Report (UFR)',
      category: 'Urine',
      prep: 'Collect clean mid-stream morning urine in a sterile container.',
      sample: 'Sterile Urine',
      turnaround: 'Same Day',
      pricePage: 'Urine.html',
      desc: 'Microscopic and chemical urinalysis to screen for UTIs, kidney markers, and metabolic signs.'
    },
    {
      id: 'urine-culture',
      name: 'Urine Culture & ABST',
      category: 'Culture',
      prep: 'Sterile mid-stream sample prior to starting antibiotics.',
      sample: 'Sterile Urine Container',
      turnaround: '48–72 Hours',
      pricePage: 'Urine.html',
      desc: 'Identifies bacterial pathogens and antibiotic sensitivity for targeted physician treatment.'
    },
    {
      id: 'esr-group',
      name: 'ESR & Blood Grouping (ABO/Rh)',
      category: 'Hematology',
      prep: 'No fasting required.',
      sample: 'Venous Blood',
      turnaround: 'Same Day',
      pricePage: 'Hematology.html',
      desc: 'Inflammatory marker screening and verified blood group determination.'
    },
    {
      id: 'wellness',
      name: 'Preventive Family Wellness Panel',
      category: 'Packages',
      prep: '10–12 hours overnight fasting required.',
      sample: 'Blood + Urine',
      turnaround: 'Same Day',
      pricePage: 'Biochemistry.html',
      desc: 'Includes FBC, Fasting Blood Sugar, Lipid Profile, Liver & Kidney Profile, and Urine Full Report.'
    }
  ];

  function safeRead(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function safeWrite(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {
      // Ignore restricted storage
    }
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function waPhone(phone) {
    let d = String(phone || '').replace(/\D/g, '');
    if (d.startsWith('0') && d.length === 10) d = '94' + d.slice(1);
    return d;
  }

  function showToast(title, msg, tone) {
    let wrap = document.getElementById('toastContainer');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'toastContainer';
      wrap.className = 'toast-container';
      document.body.appendChild(wrap);
    }
    const el = document.createElement('div');
    el.className = 'toast ' + (tone || '');
    el.innerHTML = `<strong>${esc(title)}</strong>${msg ? `<div style="font-size:0.76rem;opacity:0.92;margin-top:2px;">${esc(msg)}</div>` : ''}`;
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3600);
  }

  async function forwardWebhook(type, payload) {
    const url = safeRead(STORAGE.webhook, '');
    if (!url || !url.startsWith('https://')) return;
    try {
      await fetch(url, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, payload })
      });
    } catch (e) {
      // Non-blocking fallback
    }
  }

  // Initialize WOW animations from lib/wow/wow.min.js if available
  if (typeof WOW === 'function') {
    new WOW({ mobile: true }).init();
  }

  // Mobile Menu Toggle
  const menuBtn = document.getElementById('mobileMenuBtn');
  const mobileDrawer = document.getElementById('mobileDrawer');
  if (menuBtn && mobileDrawer) {
    menuBtn.addEventListener('click', () => mobileDrawer.classList.toggle('open'));
  }

  // Glassy WhatsApp Widget
  const waToggle = document.getElementById('waToggleBtn');
  const waPopup = document.getElementById('waPopup');
  const waClose = document.getElementById('waCloseBtn');
  if (waToggle && waPopup) {
    waToggle.addEventListener('click', () => waPopup.classList.toggle('open'));
  }
  if (waClose && waPopup) {
    waClose.addEventListener('click', () => waPopup.classList.remove('open'));
  }

  // Hidden Staff Portal Keyboard Shortcut (Ctrl+Shift+L)
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      window.location.href = 'lab-portal.html';
    }
  });

  // ========================================================================
  // SERVICE PAGE — Interactive Test Directory & Prep Guide
  // ========================================================================
  const testGrid = document.getElementById('testGrid');
  if (testGrid) {
    let activeCat = 'All';
    let query = '';

    function renderTests() {
      const q = query.trim().toLowerCase();
      const items = TESTS.filter((t) => {
        const catOk = activeCat === 'All' || t.category === activeCat;
        const qOk = !q || t.name.toLowerCase().includes(q) || t.category.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q);
        return catOk && qOk;
      });
      const emptyEl = document.getElementById('emptyTestState');
      if (items.length === 0) {
        testGrid.innerHTML = '';
        if (emptyEl) emptyEl.classList.remove('hidden');
        return;
      }
      if (emptyEl) emptyEl.classList.add('hidden');

      testGrid.innerHTML = items.map((t) => `
        <article class="glass-card test-card wow fadeInUp">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.75rem;">
              <span class="tag tag-blue">${esc(t.category)}</span>
              <span class="tag tag-green">${esc(t.turnaround)}</span>
            </div>
            <h3 style="font-size:1.05rem;font-weight:800;">${esc(t.name)}</h3>
            <p style="font-size:0.84rem;color:var(--brand-slate);margin-top:0.45rem;">${esc(t.desc)}</p>
            <div class="meta-box" style="margin-top:0.9rem;">
              <div><strong style="color:var(--brand-blue);">Preparation:</strong> ${esc(t.prep)}</div>
              <div><strong style="color:var(--brand-navy);">Sample:</strong> ${esc(t.sample)}</div>
            </div>
          </div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-top:0.5rem;">
            <a href="appoinment.html?test=${encodeURIComponent(t.name)}" class="btn btn-primary btn-sm" style="flex:1;">Book Test</a>
            <a href="${esc(t.pricePage)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Price List</a>
          </div>
        </article>
      `).join('');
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
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        query = e.target.value;
        renderTests();
      });
    }
    renderTests();
  }

  // ========================================================================
  // APPOINTMENT PAGE — Pre-fill from URL & Save to Portal Store
  // ========================================================================
  const apptForm = document.getElementById('appointmentForm');
  if (apptForm) {
    const params = new URLSearchParams(window.location.search);
    const dateInput = document.getElementById('apptDate');
    if (dateInput) {
      const today = new Date().toISOString().split('T')[0];
      dateInput.min = today;
      dateInput.value = today;
    }
    if (params.get('branch')) {
      const bSel = document.getElementById('apptBranch');
      if (bSel) bSel.value = params.get('branch');
    }
    if (params.get('type')) {
      const tSel = document.getElementById('apptVisitType');
      if (tSel) tSel.value = params.get('type');
    }
    if (params.get('test')) {
      const sSel = document.getElementById('apptService');
      const notesEl = document.getElementById('apptNotes');
      const reqTest = params.get('test');
      if (sSel) {
        let matched = false;
        Array.from(sSel.options).forEach((o) => {
          if (o.value.toLowerCase().includes(reqTest.toLowerCase().split(' ')[0])) {
            sSel.value = o.value;
            matched = true;
          }
        });
        if (!matched) {
          sSel.value = 'Other / Multiple Tests';
          if (notesEl) notesEl.value = 'Requested Test: ' + reqTest;
        }
      }
    }

    apptForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const list = safeRead(STORAGE.appts, []);
      const rec = {
        id: 'APT-' + Date.now().toString().slice(-6),
        name: document.getElementById('apptName').value.trim(),
        phone: document.getElementById('apptPhone').value.trim(),
        email: document.getElementById('apptEmail').value.trim(),
        visitType: document.getElementById('apptVisitType').value,
        branch: document.getElementById('apptBranch').value,
        service: document.getElementById('apptService').value,
        date: document.getElementById('apptDate').value,
        time: document.getElementById('apptTime').value,
        notes: document.getElementById('apptNotes').value.trim(),
        status: 'Pending',
        createdAt: new Date().toLocaleString()
      };
      list.unshift(rec);
      safeWrite(STORAGE.appts, list);
      forwardWebhook('appointment', rec);
      apptForm.reset();
      if (dateInput) dateInput.value = new Date().toISOString().split('T')[0];
      showToast('Appointment Submitted!', `Reference ${rec.id} received by Biotech Laboratory.`);
    });

    const waBtn = document.getElementById('apptWhatsAppBtn');
    if (waBtn) {
      waBtn.addEventListener('click', () => {
        const name = document.getElementById('apptName').value.trim() || 'Patient';
        const phone = document.getElementById('apptPhone').value.trim() || '-';
        const visitType = document.getElementById('apptVisitType').value;
        const branch = document.getElementById('apptBranch').value;
        const service = document.getElementById('apptService').value;
        const date = document.getElementById('apptDate').value;
        const time = document.getElementById('apptTime').value;
        const notes = document.getElementById('apptNotes').value.trim();
        const text = `Hello Biotech Laboratory, I would like to book an appointment:\nName: ${name}\nPhone: ${phone}\nType: ${visitType}\nBranch: ${branch}\nTest: ${service}\nDate: ${date} (${time})${notes ? '\nNotes: ' + notes : ''}`;
        window.open(`https://wa.me/94773524143?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
      });
    }
  }

  // ========================================================================
  // CONTACT PAGE — Save Messages to Portal Store
  // ========================================================================
  const contactForm = document.getElementById('contactForm');
  if (contactForm) {
    contactForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const list = safeRead(STORAGE.msgs, []);
      const rec = {
        id: 'MSG-' + Date.now().toString().slice(-6),
        name: document.getElementById('msgName').value.trim(),
        phone: document.getElementById('msgPhone').value.trim(),
        email: document.getElementById('msgEmail').value.trim(),
        subject: document.getElementById('msgSubject').value,
        message: document.getElementById('msgBody').value.trim(),
        status: 'Unread',
        createdAt: new Date().toLocaleString()
      };
      list.unshift(rec);
      safeWrite(STORAGE.msgs, list);
      forwardWebhook('message', rec);
      contactForm.reset();
      showToast('Message Sent!', 'Our laboratory team will get back to you shortly.');
    });
  }

  // ========================================================================
  // HIDDEN LAB STAFF PORTAL PAGE (lab-portal.html)
  // ========================================================================
  const portalApp = document.getElementById('portalApp');
  if (portalApp) {
    const loginScreen = document.getElementById('portalLoginScreen');
    const dashboard = document.getElementById('portalDashboard');
    const loginForm = document.getElementById('staffLoginForm');
    const loginErr = document.getElementById('loginErrorMsg');

    function syncAuthView() {
      const authed = safeRead(STORAGE.auth, false);
      if (authed) {
        loginScreen.classList.add('hidden');
        dashboard.classList.remove('hidden');
        renderPortalData();
      } else {
        dashboard.classList.add('hidden');
        loginScreen.classList.remove('hidden');
      }
    }

    loginForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const u = document.getElementById('staffUser').value.trim();
      const p = document.getElementById('staffPass').value;
      if (u === 'biotech_admin' && p === 'Biotech@2026') {
        safeWrite(STORAGE.auth, true);
        loginErr.classList.add('hidden');
        loginForm.reset();
        syncAuthView();
        showToast('Signed In', 'Welcome to Biotech Lab Staff Portal.');
      } else {
        loginErr.classList.remove('hidden');
      }
    });

    document.getElementById('staffLogoutBtn').addEventListener('click', () => {
      safeWrite(STORAGE.auth, false);
      syncAuthView();
      showToast('Signed Out', 'Staff session ended.', 'info');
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
      if (!rows || !rows.length) {
        showToast('No Data', 'No records available to export yet.', 'info');
        return;
      }
      const headers = Object.keys(rows[0]);
      const csv = [
        headers.join(','),
        ...rows.map((r) => headers.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(','))
      ].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('CSV Exported', `${filename} downloaded.`);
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

      const whInput = document.getElementById('syncWebhookUrl');
      if (whInput && !whInput.value) whInput.value = safeRead(STORAGE.webhook, '');

      // Appointments list
      const aq = (document.getElementById('adminApptSearch').value || '').trim().toLowerCase();
      const ast = document.getElementById('adminApptStatusFilter').value;
      const filteredAppts = appts.filter((a) => {
        const okSt = ast === 'All' || a.status === ast;
        const okQ = !aq || a.name.toLowerCase().includes(aq) || a.phone.toLowerCase().includes(aq) || a.service.toLowerCase().includes(aq);
        return okSt && okQ;
      });

      const apptsEl = document.getElementById('adminApptsList');
      if (!filteredAppts.length) {
        apptsEl.innerHTML = `<div class="glass-card" style="padding:2rem;text-align:center;"><p style="font-weight:700;">No appointments found.</p><p style="font-size:0.82rem;color:var(--brand-slate);margin-top:0.25rem;">Bookings submitted via appoinment.html appear here automatically.</p></div>`;
      } else {
        apptsEl.innerHTML = filteredAppts.map((a) => {
          const badge = a.status === 'Completed' ? 'tag-green' : a.status === 'Confirmed' ? 'tag-blue' : a.status === 'Cancelled' ? 'tag-rose' : 'tag-amber';
          const num = waPhone(a.phone);
          const reply = `Hello ${a.name}, this is Biotech Medical Laboratory. Your appointment (${a.id}) for ${a.service} on ${a.date} (${a.time}) at ${a.branch} is confirmed.`;
          return `
            <div class="glass-card record-card">
              <div>
                <div style="display:flex;flex-wrap:wrap;gap:0.45rem;align-items:center;margin-bottom:0.4rem;">
                  <strong style="font-size:0.78rem;color:var(--brand-blue);">${esc(a.id)}</strong>
                  <span class="tag ${badge}">${esc(a.status)}</span>
                  <span class="tag tag-blue">${esc(a.visitType)}</span>
                  <span style="font-size:0.75rem;color:var(--brand-muted);">${esc(a.createdAt)}</span>
                </div>
                <div style="font-weight:800;font-size:1rem;">${esc(a.name)} · <span style="color:var(--brand-blue);">${esc(a.phone)}</span></div>
                <div style="font-size:0.82rem;color:var(--brand-slate);margin-top:0.25rem;">
                  <strong>Test:</strong> ${esc(a.service)} | <strong>Branch:</strong> ${esc(a.branch)} | <strong>Slot:</strong> ${esc(a.date)} (${esc(a.time)})
                </div>
                ${a.notes ? `<div style="font-size:0.8rem;margin-top:0.4rem;padding:0.45rem 0.7rem;background:#fff;border-radius:8px;border:1px solid rgba(51,104,198,0.12);"><strong>Notes:</strong> ${esc(a.notes)}</div>` : ''}
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;">
                <select data-appt-id="${esc(a.id)}" class="form-control appt-status-sel" style="width:auto;padding:0.45rem 0.7rem;font-size:0.8rem;">
                  <option value="Pending" ${a.status === 'Pending' ? 'selected' : ''}>Pending</option>
                  <option value="Confirmed" ${a.status === 'Confirmed' ? 'selected' : ''}>Confirmed</option>
                  <option value="Completed" ${a.status === 'Completed' ? 'selected' : ''}>Completed</option>
                  <option value="Cancelled" ${a.status === 'Cancelled' ? 'selected' : ''}>Cancelled</option>
                </select>
                ${num ? `<a href="https://wa.me/${num}?text=${encodeURIComponent(reply)}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm">WhatsApp</a>` : ''}
                <button type="button" data-del-appt="${esc(a.id)}" class="btn btn-outline btn-sm del-appt-btn" style="color:var(--rose);border-color:rgba(225,29,72,0.3);">Delete</button>
              </div>
            </div>`;
        }).join('');

        apptsEl.querySelectorAll('.appt-status-sel').forEach((sel) => {
          sel.addEventListener('change', () => {
            const id = sel.getAttribute('data-appt-id');
            const all = safeRead(STORAGE.appts, []);
            const item = all.find((x) => x.id === id);
            if (item) {
              item.status = sel.value;
              safeWrite(STORAGE.appts, all);
              renderPortalData();
              showToast('Updated', `${id} marked as ${sel.value}.`, 'info');
            }
          });
        });

        apptsEl.querySelectorAll('.del-appt-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-del-appt');
            safeWrite(STORAGE.appts, safeRead(STORAGE.appts, []).filter((x) => x.id !== id));
            renderPortalData();
            showToast('Deleted', `${id} removed.`, 'info');
          });
        });
      }

      // Messages list
      const mq = (document.getElementById('adminMsgSearch').value || '').trim().toLowerCase();
      const mst = document.getElementById('adminMsgStatusFilter').value;
      const filteredMsgs = msgs.filter((m) => {
        const okSt = mst === 'All' || m.status === mst;
        const okQ = !mq || m.name.toLowerCase().includes(mq) || m.phone.toLowerCase().includes(mq) || m.message.toLowerCase().includes(mq);
        return okSt && okQ;
      });

      const msgsEl = document.getElementById('adminMsgsList');
      if (!filteredMsgs.length) {
        msgsEl.innerHTML = `<div class="glass-card" style="padding:2rem;text-align:center;"><p style="font-weight:700;">No messages found.</p><p style="font-size:0.82rem;color:var(--brand-slate);margin-top:0.25rem;">Inquiries submitted via contact.html appear here automatically.</p></div>`;
      } else {
        msgsEl.innerHTML = filteredMsgs.map((m) => {
          const badge = m.status === 'Resolved' ? 'tag-green' : m.status === 'Read' ? 'tag-blue' : 'tag-amber';
          const num = waPhone(m.phone);
          const reply = `Hello ${m.name}, thank you for contacting Biotech Medical Laboratory regarding "${m.subject}".`;
          return `
            <div class="glass-card record-card">
              <div>
                <div style="display:flex;flex-wrap:wrap;gap:0.45rem;align-items:center;margin-bottom:0.4rem;">
                  <strong style="font-size:0.78rem;color:var(--brand-blue);">${esc(m.id)}</strong>
                  <span class="tag ${badge}">${esc(m.status)}</span>
                  <strong style="font-size:0.82rem;">${esc(m.subject)}</strong>
                  <span style="font-size:0.75rem;color:var(--brand-muted);">${esc(m.createdAt)}</span>
                </div>
                <div style="font-weight:700;font-size:0.95rem;">${esc(m.name)} · <span style="color:var(--brand-blue);">${esc(m.phone)}</span></div>
                <p style="font-size:0.84rem;margin-top:0.45rem;padding:0.65rem 0.85rem;background:#fff;border-radius:10px;border:1px solid rgba(51,104,198,0.12);">${esc(m.message)}</p>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;">
                <select data-msg-id="${esc(m.id)}" class="form-control msg-status-sel" style="width:auto;padding:0.45rem 0.7rem;font-size:0.8rem;">
                  <option value="Unread" ${m.status === 'Unread' ? 'selected' : ''}>Unread</option>
                  <option value="Read" ${m.status === 'Read' ? 'selected' : ''}>Read</option>
                  <option value="Resolved" ${m.status === 'Resolved' ? 'selected' : ''}>Resolved</option>
                </select>
                ${num ? `<a href="https://wa.me/${num}?text=${encodeURIComponent(reply)}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm">WhatsApp</a>` : ''}
                <button type="button" data-del-msg="${esc(m.id)}" class="btn btn-outline btn-sm del-msg-btn" style="color:var(--rose);border-color:rgba(225,29,72,0.3);">Delete</button>
              </div>
            </div>`;
        }).join('');

        msgsEl.querySelectorAll('.msg-status-sel').forEach((sel) => {
          sel.addEventListener('change', () => {
            const id = sel.getAttribute('data-msg-id');
            const all = safeRead(STORAGE.msgs, []);
            const item = all.find((x) => x.id === id);
            if (item) {
              item.status = sel.value;
              safeWrite(STORAGE.msgs, all);
              renderPortalData();
              showToast('Updated', `${id} marked as ${sel.value}.`, 'info');
            }
          });
        });

        msgsEl.querySelectorAll('.del-msg-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-del-msg');
            safeWrite(STORAGE.msgs, safeRead(STORAGE.msgs, []).filter((x) => x.id !== id));
            renderPortalData();
            showToast('Deleted', `${id} removed.`, 'info');
          });
        });
      }
    }

    ['adminApptSearch', 'adminApptStatusFilter', 'adminMsgSearch', 'adminMsgStatusFilter'].forEach((id) => {
      document.getElementById(id)?.addEventListener('input', renderPortalData);
      document.getElementById(id)?.addEventListener('change', renderPortalData);
    });

    document.getElementById('exportApptsCsvBtn').addEventListener('click', () => downloadCsv('biotech-appointments.csv', safeRead(STORAGE.appts, [])));
    document.getElementById('exportMsgsCsvBtn').addEventListener('click', () => downloadCsv('biotech-messages.csv', safeRead(STORAGE.msgs, [])));

    document.getElementById('webhookSettingsForm').addEventListener('submit', (e) => {
      e.preventDefault();
      safeWrite(STORAGE.webhook, document.getElementById('syncWebhookUrl').value.trim());
      showToast('Saved', 'Cloud sync webhook URL updated.');
    });

    document.getElementById('loadDemoBtn').addEventListener('click', () => {
      const appts = safeRead(STORAGE.appts, []);
      const msgs = safeRead(STORAGE.msgs, []);
      appts.unshift({
        id: 'APT-' + Math.floor(100000 + Math.random() * 900000),
        name: 'Kasun Jayawardena (Sample)',
        phone: '077 456 7890',
        email: '',
        visitType: 'Home Sample Collection',
        branch: 'Veyangoda (Main Lab)',
        service: 'Biochemistry / Lipid & Fasting Blood Sugar',
        date: new Date().toISOString().split('T')[0],
        time: 'Morning (6:30 AM – 9:30 AM) — Fasting',
        notes: 'Sample preview entry — Near Veyangoda Railway Station',
        status: 'Pending',
        createdAt: new Date().toLocaleString()
      });
      msgs.unshift({
        id: 'MSG-' + Math.floor(100000 + Math.random() * 900000),
        name: 'Dilani Fernando (Sample)',
        phone: '071 234 5678',
        email: '',
        subject: 'Test Fee Inquiry',
        message: 'Sample preview inquiry — What is the current fee for HbA1c and Lipid Profile?',
        status: 'Unread',
        createdAt: new Date().toLocaleString()
      });
      safeWrite(STORAGE.appts, appts);
      safeWrite(STORAGE.msgs, msgs);
      renderPortalData();
      showToast('Sample Data Loaded', 'Preview appointment & message added.', 'info');
    });

    syncAuthView();
  }
})();
