/* VCare — Healthcare Admin Dashboard */

(function () {
  'use strict';

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];

  let charts = {};
  let selectedCalDate = new Date();
  let modalContext = {};
  let vitalsTickInterval;

  let state = {
    patients: [],
    appointments: [],
    staff: [],
    invoices: [],
    activities: [],
    notifications: [],
    auditLogs: [],
    dashboardRange: 'week',
    analyticsDays: 30,
  };

  const SESSION_KEY = 'vcare_session';
  let currentUser = null;
  let appInitialized = false;
  let viewingPatientId = null;

  const ACTIVITY_ICON_LABEL = {
    admit: 'AD',
    appt: 'AP',
    discharge: 'DC',
    update: 'UP',
    staff: 'ST',
    invoice: 'IN',
    cancel: 'CX',
  };

  function portraitUrl(record) {
    return typeof VCareAvatars !== 'undefined' ? VCareAvatars.getPortraitUrl(record) : '';
  }

  function formatRelativeTime(iso) {
    if (!iso) return 'Just now';
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return mins + 'm ago';
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return hrs + 'h ago';
    const days = Math.floor(hrs / 24);
    if (days < 7) return days + 'd ago';
    return new Date(iso).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' });
  }

  /* ─── Init ─── */
  document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    setupAuth();
    vcareDB.init().then(updateDbStatusUI);
    const session = getSession();
    if (session) {
      currentUser = session;
      vcareDB.setActor(session);
      showMainApp();
      bootApp();
    }
    if (typeof VCareAvatars !== 'undefined') {
      VCareAvatars.bindPhotoPreview('regPhoto');
      const regPrev = $('#regPhoto-preview');
      if (regPrev) regPrev.src = portraitUrl({ name: 'new-user' });
    }
  });

  function getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function setSession(user) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(user));
    currentUser = user;
    vcareDB.setActor(user);
  }

  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
    currentUser = null;
    vcareDB.setActor(null);
  }

  function showLogin() {
    $('#loginScreen')?.classList.remove('hidden');
    $('#mainApp')?.classList.add('hidden');
    $('#appLoader')?.classList.add('hidden');
  }

  function showMainApp() {
    $('#loginScreen')?.classList.add('hidden');
    $('#mainApp')?.classList.remove('hidden');
    updateUserDisplay();
  }

  function updateUserDisplay() {
    const avatarImg = $('.user-avatar');
    if (avatarImg && currentUser) {
      avatarImg.src = portraitUrl(currentUser);
      avatarImg.alt = currentUser.displayName || currentUser.username;
    }
    const userInfo = $('.user-info');
    if (userInfo && currentUser) {
      userInfo.innerHTML = `<strong>${escapeHtml(currentUser.displayName || currentUser.username)}</strong><span>${capitalize(currentUser.role || 'staff')}</span>`;
    }
    const greet = $('#welcomeGreeting');
    if (greet && currentUser) {
      const h = new Date().getHours();
      let t = 'Good evening';
      if (h < 12) t = 'Good morning';
      else if (h < 17) t = 'Good afternoon';
      greet.textContent = t + ', ' + (currentUser.displayName || currentUser.username).split(' ')[0];
    }
  }

  function updateDbStatusUI(result) {
    const mode = result?.mode || vcareDB.getMode();
    const err = result?.error || vcareDB.getLastError();
    const root = result?.root || vcareDB.getRtdbRoot?.();
    const modeLabel = $('#dbModeLabel');
    const dbStatus = $('#dbStatusText');
    const loginDb = $('#loginDbStatus');
    const statusDot = document.querySelector('.system-status .status-dot');

    let modeText =
      mode === 'rtdb'
        ? 'Firebase Realtime DB — live' + (root ? ` (${root})` : '')
        : 'Local storage mode (offline)';

    if (modeLabel) modeLabel.textContent = modeText;
    if (dbStatus) dbStatus.textContent = modeText;

    if (loginDb) {
      if (mode === 'rtdb') {
        loginDb.textContent = '✓ Connected to Firebase (' + (root || 'vcare') + ')';
        loginDb.className = 'login-db-status login-db-status--ok';
      } else if (err) {
        loginDb.textContent = '⚠ ' + err;
        loginDb.className = 'login-db-status login-db-status--warn';
      } else {
        loginDb.textContent = 'Using local storage (no cloud sync)';
        loginDb.className = 'login-db-status';
      }
    }

    if (statusDot) {
      statusDot.classList.toggle('online', mode === 'rtdb');
      statusDot.classList.toggle('offline', mode !== 'rtdb');
    }

    if (mode !== 'rtdb' && err) {
      const mainVisible = !$('#mainApp')?.classList.contains('hidden');
      if (mainVisible) toast(err, 'warning');
      if (modeLabel) modeLabel.textContent = 'Could not connect to Firebase';
      if (dbStatus) dbStatus.textContent = err;
    }
  }

  async function ensureDbForAuth() {
    const result = await vcareDB.init();
    updateDbStatusUI(result);
    return result;
  }

  function setupAuth() {
    $('#loginForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = $('#loginError');
      errEl?.classList.add('hidden');
      try {
        await ensureDbForAuth();
        const user = await vcareDB.loginUser(
          $('#loginUsername')?.value,
          $('#loginPassword')?.value
        );
        setSession(user);
        showMainApp();
        await bootApp();
      } catch (err) {
        if (errEl) {
          errEl.textContent = err.message;
          errEl.classList.remove('hidden');
        }
      }
    });

    $('#toggleRegister')?.addEventListener('click', () => {
      $('#registerForm')?.classList.remove('hidden');
      $('#loginForm')?.classList.add('hidden');
      $('#toggleRegister')?.classList.add('hidden');
    });

    $('#cancelRegister')?.addEventListener('click', () => {
      $('#registerForm')?.classList.add('hidden');
      $('#loginForm')?.classList.remove('hidden');
      $('#toggleRegister')?.classList.remove('hidden');
    });

    $('#registerForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = $('#registerError');
      errEl?.classList.add('hidden');
      try {
        await ensureDbForAuth();
        await vcareDB.registerUser({
          secretCode: $('#regSecret')?.value,
          username: $('#regUsername')?.value,
          password: $('#regPassword')?.value,
          displayName: $('#regDisplayName')?.value,
          role: $('#regRole')?.value,
          photoUrl: VCareAvatars.readPhotoInput('regPhoto') || undefined,
        });
        const user = await vcareDB.loginUser($('#regUsername')?.value, $('#regPassword')?.value);
        setSession(user);
        showMainApp();
        toast('Account created successfully', 'success');
        await bootApp();
      } catch (err) {
        if (errEl) {
          errEl.textContent = err.message;
          errEl.classList.remove('hidden');
        }
      }
    });

    $('#logoutBtn')?.addEventListener('click', () => {
      clearSession();
      appInitialized = false;
      showLogin();
      toast('Logged out', 'info');
    });
  }

  async function bootApp() {
    if (appInitialized) return;
    appInitialized = true;

    setupNavigation();
    setupSidebar();
    setupSearch();
    setupModal();
    setupNotifications();
    setupQuickActions();
    setupKeyboard();
    setupDashLinks();
    setupTableActions();
    setupPatientFilters();
    setupAuditLog();
    setupProfileBack();

    const loader = $('#appLoader');
    loader?.classList.remove('hidden');
    const modeLabel = $('#dbModeLabel');
    const dbStatus = $('#dbStatusText');

   vcareDB.onChange((data) => {
      state.patients = data.patients || [];
      state.appointments = data.appointments || [];
      state.staff = data.staff || [];
      state.invoices = data.invoices || [];
      state.activities = data.activities || [];
      state.notifications = data.notifications || [];
      state.auditLogs = data.auditLogs || [];
      refreshAllUI();
    });

    try {
      const result = await vcareDB.init();
      updateDbStatusUI(result);
    } catch (err) {
      console.error(err);
      toast('Database connection failed', 'warning');
    } finally {
      loader?.classList.add('hidden');
    }

    setupPeriodTabs();
    initDashboardCharts();
    updateLiveClock();
    updateWelcomeBanner();
    setInterval(updateLiveClock, 1000);
    setInterval(updateWelcomeBanner, 60000);
    startVitalsTick();

    navigateTo(getPageFromHash() || 'dashboard');
  }

  function refreshAllUI() {
    renderPatients(getPatientFilter());
    renderAppointments();
    renderStaff();
    renderBilling();
    renderActivityFeed();
    renderVitals();
    renderCalendar();
    renderDashboardWidgets();
    applyDashboardRange(state.dashboardRange || 'week');
    renderNotifications();
    const page = getPageFromHash() || 'dashboard';
    if (page === 'analytics') {
      initAnalyticsCharts();
      renderHeatmap();
      renderDeptLegend();
      renderAnalyticsInsights();
    }
    if (page === 'audit') renderAuditLog();
    if (page === 'patient-profile' && viewingPatientId) renderPatientProfile(viewingPatientId);
  }

  function getPatientFilter() {
    return {
      q: $('#patientSearch')?.value,
      status: $('#patientStatusFilter')?.value,
      dept: $('#patientDeptFilter')?.value,
    };
  }

  function getDateRange(range) {
    const end = new Date();
    const start = new Date();
    end.setHours(23, 59, 59, 999);
    if (range === 'today') {
      start.setHours(0, 0, 0, 0);
    } else if (range === 'week') {
      start.setDate(start.getDate() - 6);
      start.setHours(0, 0, 0, 0);
    } else {
      start.setDate(start.getDate() - 29);
      start.setHours(0, 0, 0, 0);
    }
    return {
      start,
      end,
      startISO: formatDateISO(start),
      endISO: formatDateISO(end),
    };
  }

  function inDateRange(dateStr, range) {
    if (!dateStr) return false;
    const { startISO, endISO } = getDateRange(range);
    return dateStr >= startISO && dateStr <= endISO;
  }

  function filterByRange(items, dateKey, range) {
    return items.filter((item) => inDateRange(item[dateKey], range));
  }

  function applyDashboardRange(range) {
    state.dashboardRange = range;
    updateDashboardKPIs();
    updateDashboardChartsData();
  }

  function updateDashboardKPIs() {
    const range = state.dashboardRange;
    const apptsInRange = filterByRange(state.appointments, 'date', range);
    const invoicesInRange = filterByRange(state.invoices, 'date', range);
    const todayISO = formatDateISO(new Date());
    const todayAppts = state.appointments.filter((a) => a.date === todayISO);

    const patientsEl = $('#kpiPatients');
    if (patientsEl) {
      const active = state.patients.filter((p) => p.status !== 'discharged').length;
      patientsEl.textContent = active.toLocaleString('en-IN');
    }

    const apptsEl = $('#kpiAppointments');
    if (apptsEl) {
      const count = range === 'today' ? todayAppts.length : apptsInRange.length;
      apptsEl.textContent = count;
      $('#appt-count') && ($('#appt-count').textContent = todayAppts.length);
      const badge = $('#kpiApptBadge');
      if (badge) badge.textContent = todayAppts.length + ' today';
    }

    const revEl = $('#kpiRevenue');
    if (revEl) {
      const total = invoicesInRange.reduce((s, i) => s + (Number(i.amount) || 0), 0);
      revEl.textContent = formatMoneyCompact(total || 0);
    }

    const critical = state.patients.filter((p) => p.status === 'critical').length;
    const occupancy = Math.min(98, 70 + critical * 8 + Math.floor(apptsInRange.length / 2));
    const bedsEl = $('#kpiBeds');
    const bedFill = $('#bedFill');
    if (bedsEl) bedsEl.textContent = occupancy + '%';
    if (bedFill) bedFill.style.width = occupancy + '%';
    const bedsSub = $('#kpiBedsSub');
    if (bedsSub) bedsSub.textContent = Math.max(1, Math.round((100 - occupancy) * 1.2)) + ' free';

    updateDashboardSummary();
    renderDashboardUpcoming();
    renderDashboardPriority();
  }

  function getAdmissionsChartData(range) {
    const { start, end } = getDateRange(range);
    const labels = [];
    const admissions = [];
    const discharges = [];
    const days = range === 'today' ? 1 : range === 'week' ? 7 : 30;
    const step = range === 'month' ? 5 : 1;

    for (let i = 0; i < days; i += step) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      if (d > end) break;
      const iso = formatDateISO(d);
      labels.push(
        range === 'month'
          ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
          : d.toLocaleDateString('en-IN', { weekday: 'short' })
      );
      const dayAppts = state.appointments.filter((a) => a.date === iso);
      admissions.push(dayAppts.length);
      discharges.push(Math.max(0, Math.floor(dayAppts.length * 0.6)));
    }
    return { labels, admissions, discharges };
  }

  function updateDashboardChartsData() {
    if (typeof Chart === 'undefined') return;
    const range = state.dashboardRange;
    const { labels, admissions, discharges } = getAdmissionsChartData(range);

    if (charts.admissions) {
      charts.admissions.data.labels = labels;
      charts.admissions.data.datasets[0].data = admissions;
      charts.admissions.data.datasets[1].data = discharges;
      charts.admissions.update();
    }

    if (charts.opdHours) {
      const hours = [8, 10, 12, 14, 16, 18];
      const today = formatDateISO(new Date());
      const data = hours.map((h) => {
        const prefix = String(h).padStart(2, '0');
        return state.appointments.filter((a) => a.date === today && a.time && a.time.startsWith(prefix)).length;
      });
      charts.opdHours.data.datasets[0].data = data.map((n) => n || Math.floor(Math.random() * 5) + 2);
      charts.opdHours.update();
    }

    if (charts.wardLoad) {
      const deptCounts = {};
      state.patients.forEach((p) => {
        if (p.status === 'discharged') return;
        const d = capitalize(p.dept);
        deptCounts[d] = (deptCounts[d] || 0) + 1;
      });
      const max = Math.max(...Object.values(deptCounts), 1);
      charts.wardLoad.data.labels = Object.keys(deptCounts);
      charts.wardLoad.data.datasets[0].data = Object.values(deptCounts).map((c) => Math.round((c / max) * 100));
      charts.wardLoad.update();
    }
  }

  /* ─── Theme ─── */
  let themeToggleBound = false;

  function initTheme() {
    const saved = localStorage.getItem('vcare-theme') || 'light';
    applyTheme(saved, false);
    bindThemeToggle();
  }

  function applyTheme(theme, showToast = true) {
    const t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    localStorage.setItem('vcare-theme', t);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#0f172a' : '#0f766e');
    updateThemeToggleLabels();
    if (appInitialized) {
      try {
        refreshChartsTheme();
      } catch (e) {
        console.warn('Chart theme refresh', e);
      }
    }
    if (showToast && appInitialized) toast(t === 'dark' ? 'Dark mode on' : 'Light mode on', 'info');
  }

  function updateThemeToggleLabels() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const label = isDark ? '☀️ Light mode' : '🌙 Dark mode';
    const loginBtn = $('#loginThemeToggle');
    if (loginBtn) loginBtn.textContent = label;
    const sidebarBtn = $('#themeToggle');
    if (sidebarBtn) {
      sidebarBtn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
      sidebarBtn.setAttribute('title', isDark ? 'Light mode' : 'Dark mode');
    }
  }

  function bindThemeToggle() {
    if (themeToggleBound) return;
    themeToggleBound = true;
    const toggle = () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
    };
    $('#themeToggle')?.addEventListener('click', toggle);
    $('#loginThemeToggle')?.addEventListener('click', toggle);
  }

  /* ─── Navigation ─── */
  function getPageFromHash() {
    const h = location.hash.replace('#', '');
    if (h.startsWith('patient/')) {
      viewingPatientId = h.split('/')[1] || viewingPatientId;
      return 'patient-profile';
    }
    const pages = ['dashboard', 'patients', 'patient-profile', 'appointments', 'staff', 'billing', 'analytics', 'audit'];
    return pages.includes(h) ? h : null;
  }

  function setupNavigation() {
    $$('.nav-link').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        navigateTo(link.dataset.page);
        closeSidebar();
      });
    });
    window.addEventListener('hashchange', () => navigateTo(getPageFromHash() || 'dashboard'));
  }

  function navigateTo(page) {
    $$('.page').forEach((p) => p.classList.toggle('active', p.dataset.page === page));
    $$('.nav-link').forEach((l) => l.classList.toggle('active', l.dataset.page === page));
    if (page === 'patient-profile' && viewingPatientId) {
      location.hash = 'patient/' + viewingPatientId;
      renderPatientProfile(viewingPatientId);
    } else {
      location.hash = page;
    }
    if (page === 'patient-profile' && viewingPatientId) {
      renderPatientProfile(viewingPatientId);
    }
    if (page === 'audit') renderAuditLog();
    if (page === 'dashboard') {
      setTimeout(() => {
        initDashboardCharts(true);
        applyDashboardRange(state.dashboardRange);
      }, 120);
    }
    if (page === 'analytics') {
      setTimeout(() => {
        initAnalyticsCharts();
        renderHeatmap();
        renderDeptLegend();
        renderAnalyticsInsights();
      }, 120);
    }
  }

  /* ─── Sidebar mobile ─── */
  function setupSidebar() {
    $('#menuToggle')?.addEventListener('click', () => {
      $('#sidebar')?.classList.toggle('open');
      $('#sidebarOverlay')?.classList.toggle('active');
    });
    $('#sidebarOverlay')?.addEventListener('click', closeSidebar);
  }

  function closeSidebar() {
    $('#sidebar')?.classList.remove('open');
    $('#sidebarOverlay')?.classList.remove('active');
  }

  /* ─── Live clock ─── */
  function updateLiveClock() {
    const el = $('#liveClock');
    if (!el) return;
    const now = new Date();
    el.textContent = now.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }) + ' IST';
  }

  function updateWelcomeBanner() {
    const greet = $('#welcomeGreeting');
    const dateEl = $('#welcomeDate');
    const now = new Date();
    const hour = parseInt(
      now.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: false }),
      10
    );
    if (greet) {
      let text = 'Good evening';
      if (hour < 12) text = 'Good morning';
      else if (hour < 17) text = 'Good afternoon';
      greet.textContent = text + ', ' + ((currentUser?.displayName || currentUser?.username || 'Doctor').split(' ')[0]);
    }
    if (dateEl) {
      dateEl.textContent = now.toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    }
  }

  function setupPeriodTabs() {
    $$('#dashboardRangeTabs .period-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        $$('#dashboardRangeTabs .period-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        applyDashboardRange(tab.dataset.range);
        toast(`Dashboard: ${tab.textContent}`, 'info');
      });
    });
    $$('#analyticsPeriodTabs .period-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        $$('#analyticsPeriodTabs .period-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        state.analyticsDays = parseInt(tab.dataset.days, 10);
        initAnalyticsCharts();
        renderAnalyticsInsights();
        renderHeatmap();
      });
    });
  }

  function startVitalsTick() {
    vitalsTickInterval = setInterval(updateVitalsRandom, 5000);
  }

  /* ─── Dashboard widgets ─── */
  function renderDashboardWidgets() {
    renderDashboardUpcoming();
    renderDashboardPriority();
    updateDashboardSummary();
    const todayCount = state.appointments.filter((a) => a.date === getDashboardApptDate()).length;
    const appts = $('#kpiAppointments');
    if (appts) appts.textContent = todayCount;
    const badge = $('#appt-count');
    if (badge) badge.textContent = todayCount;
  }

  function renderDashboardUpcoming() {
    const list = $('#dashboardUpcoming');
    if (!list) return;
    const today = getDashboardApptDate();
    const items = state.appointments.filter((a) => a.date === today).sort((a, b) => a.time.localeCompare(b.time));
    if (!items.length) {
      list.innerHTML = '<li style="padding:16px;color:var(--text-muted);text-align:center">No appointments today</li>';
      return;
    }
    list.innerHTML = items
      .map(
        (a) => `
      <li class="schedule-item">
        <span class="schedule-time">${a.time}</span>
        <span class="schedule-line"></span>
        <div class="schedule-body">
          <strong>${a.patient}</strong>
          <span>${a.doctor.split(' ').slice(1).join(' ') || a.doctor}</span>
          <span class="schedule-tag ${a.type}">${capitalize(a.type)}</span>
        </div>
      </li>`
      )
      .join('');
  }

  function renderDashboardPriority() {
    const list = $('#dashboardPriority');
    if (!list) return;
    const critical = state.patients.filter((p) => p.status === 'critical');
    list.innerHTML = critical
      .map(
        (p) => `
      <li class="critical-item">
        <img src="${portraitUrl(p)}" alt="" width="40" height="40" />
        <div>
          <strong>${p.name}</strong>
          <span>${p.condition} · ${capitalize(p.dept)}</span>
        </div>
        <span class="critical-tag">ICU</span>
      </li>`
      )
      .join('');
  }

  function updateDashboardSummary() {
    const emergency = state.appointments.filter((a) => a.type === 'emergency' && a.date === getDashboardApptDate()).length;
    const elEmergency = $('#dashEmergency');
    if (elEmergency) elEmergency.textContent = Math.max(emergency, 1 + Math.floor(Math.random() * 2));
    const elOpd = $('#dashOpd');
    if (elOpd) elOpd.textContent = 20 + Math.floor(Math.random() * 8);
    const elCritical = $('#dashCritical');
    if (elCritical) elCritical.textContent = state.patients.filter((p) => p.status === 'critical').length;
    const elStaff = $('#dashStaffOn');
    if (elStaff) elStaff.textContent = state.staff.filter((s) => s.onDuty).length;
  }

  /* ─── Vitals ─── */
  function renderVitals() {
    const grid = $('#vitalsGrid');
    if (!grid) return;
    const critical = state.patients.filter((p) => p.status === 'critical');
    const source =
      critical.length > 0
        ? critical.map((p, i) => ({
            room: 201 + i * 3,
            patient: p.name,
            metrics: {
              hr: 75 + i * 8,
              bp: '130/85',
              spo2: 94 - i,
              temp: 37.1,
            },
          }))
        : typeof ICU_VITALS !== 'undefined'
          ? ICU_VITALS
          : [];
    grid.innerHTML = source.map((v, i) => {
      const m = v.metrics;
      const status = m.hr > 95 || m.spo2 < 93 ? 'critical' : m.hr > 85 ? 'warning' : '';
      return `
        <article class="icu-card ${status}" data-vital="${i}">
          <div class="icu-card__head">
            <span class="icu-room">Ward ${v.room}</span>
            <span class="icu-live">● Live</span>
          </div>
          <h4>${v.patient}</h4>
          <div class="icu-stats">
            <div><small>HR</small><strong class="vital-hr">${m.hr}</strong><em>bpm</em></div>
            <div><small>BP</small><strong>${m.bp}</strong></div>
            <div><small>SpO₂</small><strong class="vital-spo2">${m.spo2}%</strong></div>
            <div><small>Temp</small><strong>${m.temp}°C</strong></div>
          </div>
        </article>`;
    }).join('');
  }

  function updateVitalsRandom() {
    $$('.icu-card').forEach((card, i) => {
      const base = ICU_VITALS[i];
      if (!base) return;
      const hr = base.metrics.hr + Math.floor(Math.random() * 11) - 5;
      const spo2 = Math.min(100, base.metrics.spo2 + Math.floor(Math.random() * 5) - 2);
      const hrEl = card.querySelector('.vital-hr');
      const spo2El = card.querySelector('.vital-spo2');
      if (hrEl) hrEl.textContent = hr;
      if (spo2El) spo2El.textContent = spo2 + '%';
      card.classList.remove('critical', 'warning');
      if (hr > 95 || spo2 < 93) card.classList.add('critical');
      else if (hr > 85) card.classList.add('warning');
    });
  }

  /* ─── Activity feed ─── */
  function renderActivityFeed() {
    const feed = $('#activityFeed');
    if (!feed) return;
    const items = state.activities.slice(0, 8);
    if (!items.length) {
      feed.innerHTML = '<li style="padding:16px;color:var(--text-muted)">No activity yet</li>';
      return;
    }
    feed.innerHTML = items
      .map(
        (a) => `
      <li>
        <span class="activity-icon ${a.type || 'appt'}">${ACTIVITY_ICON_LABEL[a.type] || ACTIVITY_ICON_LABEL[a.icon] || 'LG'}</span>
        <span>${a.text}</span>
        <span class="activity-time">${a.time || ''}</span>
      </li>`
      )
      .join('');
  }

  $('#refreshActivity')?.addEventListener('click', () => {
    renderActivityFeed();
    toast('Activity feed refreshed', 'success');
  });

  /* ─── Department bars ─── */
  function renderDeptBars() {
    const container = $('#deptBars');
    if (!container) return;
    container.innerHTML = DEPARTMENTS.map(
      (d) => `
      <div class="dept-bar-row">
        <div class="row-head"><span>${d.name}</span><span>${d.load}%</span></div>
        <div class="dept-bar"><div class="dept-bar-fill" style="width:${d.load}%;background:${d.color}"></div></div>
      </div>`
    ).join('');
  }

  /* ─── Patient profile ─── */
  function openPatientProfile(docId) {
    viewingPatientId = docId;
    navigateTo('patient-profile');
  }

  function setupProfileBack() {
    $('#backToPatients')?.addEventListener('click', () => navigateTo('patients'));
  }

  function renderPatientProfile(docId) {
    const root = $('#patientProfileRoot');
    if (!root) return;
    const p = state.patients.find((x) => x.docId === docId);
    if (!p) {
      root.innerHTML = '<p class="text-muted">Patient not found.</p>';
      return;
    }

    const appts = state.appointments
      .filter((a) => a.patient === p.name || a.patientDocId === docId)
      .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
    const bills = state.invoices
      .filter((i) => i.patient === p.name || i.patientDocId === docId)
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const history = state.auditLogs.filter(
      (log) =>
        log.entityId === docId ||
        (log.entity === 'patient' && (log.details || '').includes(p.name)) ||
        (log.details || '').includes(p.name)
    );

    root.innerHTML = `
      <div class="patient-profile-hero">
        <img src="${portraitUrl(p)}" alt="${escapeHtml(p.name)}" width="120" height="120" />
        <div>
          <h1>${escapeHtml(p.name)}</h1>
          <div class="patient-profile-meta">
            <span>${escapeHtml(p.id)}</span>
            <span>${capitalize(p.dept)}</span>
            <span class="status-badge ${p.status}">${capitalize(p.status)}</span>
          </div>
          <p style="margin-top:10px;color:var(--text-muted)">${escapeHtml(p.condition || '')}</p>
        </div>
        <div class="profile-actions">
          <button type="button" class="btn btn-primary" data-action="edit-patient" data-doc-id="${p.docId}">Edit record</button>
          <button type="button" class="btn btn-secondary" data-action="book-patient-appt" data-doc-id="${p.docId}">Book appointment</button>
        </div>
      </div>
      <div class="profile-grid">
        <div class="profile-card">
          <h3>Contact &amp; details</h3>
          <div class="profile-info-row"><span>Mobile</span><strong>${escapeHtml(p.mobile || '—')}</strong></div>
          <div class="profile-info-row"><span>Age</span><strong>${p.age}</strong></div>
          <div class="profile-info-row"><span>Last visit</span><strong>${formatDate(p.lastVisit)}</strong></div>
          <div class="profile-info-row"><span>Address</span><strong>${escapeHtml(p.address || '—')}</strong></div>
        </div>
        <div class="profile-card">
          <h3>Appointments (${appts.length})</h3>
          <ul class="profile-list">${appts.length ? appts.map((a) => `<li><strong>${formatDate(a.date)} ${a.time}</strong> — ${escapeHtml(a.doctor)} · ${capitalize(a.type)}</li>`).join('') : '<li>No appointments</li>'}</ul>
        </div>
        <div class="profile-card">
          <h3>Billing (${bills.length})</h3>
          <ul class="profile-list">${bills.length ? bills.map((i) => `<li><strong>${escapeHtml(i.id)}</strong> — ${escapeHtml(i.service)} · ₹${Number(i.amount).toLocaleString('en-IN')} · <span class="status-badge ${i.status}">${capitalize(i.status)}</span></li>`).join('') : '<li>No invoices</li>'}</ul>
        </div>
        <div class="profile-card">
          <h3>Audit history</h3>
          <ul class="profile-list">${history.length ? history.slice(0, 8).map((log) => `<li><span class="audit-action-badge ${log.action}">${log.action}</span> ${escapeHtml(log.details || '')} <em style="color:var(--text-muted)">— ${escapeHtml(log.displayName || log.username)} · ${formatRelativeTime(log.createdAt)}</em></li>`).join('') : '<li>No audit entries yet</li>'}</ul>
        </div>
      </div>`;
  }

  /* ─── Audit log ─── */
  function getAuditFilter() {
    return {
      q: ($('#auditSearch')?.value || '').toLowerCase(),
      role: $('#auditRoleFilter')?.value || 'all',
      entity: $('#auditEntityFilter')?.value || 'all',
    };
  }

  function renderAuditLog() {
    const tbody = $('#auditLogBody');
    if (!tbody) return;
    const f = getAuditFilter();
    let list = [...(state.auditLogs || [])];
    if (f.role !== 'all') list = list.filter((l) => l.role === f.role);
    if (f.entity !== 'all') list = list.filter((l) => l.entity === f.entity);
    if (f.q) {
      list = list.filter(
        (l) =>
          (l.details || '').toLowerCase().includes(f.q) ||
          (l.displayName || '').toLowerCase().includes(f.q) ||
          (l.username || '').toLowerCase().includes(f.q) ||
          (l.action || '').toLowerCase().includes(f.q)
      );
    }
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--text-muted)">No audit entries match your filters</td></tr>';
      return;
    }
    tbody.innerHTML = list
      .map(
        (log) => `
      <tr>
        <td>${formatRelativeTime(log.createdAt)}</td>
        <td>
          <div class="audit-user-cell">
            <img src="${log.actorPhotoUrl || portraitUrl({ name: log.username })}" alt="" width="36" height="36" />
            <span>${escapeHtml(log.displayName || log.username || 'System')}</span>
          </div>
        </td>
        <td><span class="role-badge ${log.role || 'staff'}">${escapeHtml(log.role || '—')}</span></td>
        <td><span class="audit-action-badge ${log.action}">${escapeHtml(log.action)}</span></td>
        <td>${escapeHtml(log.entity || '—')}</td>
        <td>${escapeHtml(log.details || '')}</td>
      </tr>`
      )
      .join('');
  }

  function setupAuditLog() {
    const apply = () => renderAuditLog();
    $('#auditSearch')?.addEventListener('input', apply);
    $('#auditRoleFilter')?.addEventListener('change', apply);
    $('#auditEntityFilter')?.addEventListener('change', apply);
  }

  /* ─── Patients ─── */
  function renderPatients(filter = {}) {
    let list = [...state.patients].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    const q = (filter.q || '').toLowerCase();
    if (q) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.id.toLowerCase().includes(q) ||
          (p.mobile || '').includes(q) ||
          (p.address || '').toLowerCase().includes(q) ||
          p.condition.toLowerCase().includes(q)
      );
    }
    if (filter.status && filter.status !== 'all') list = list.filter((p) => p.status === filter.status);
    if (filter.dept && filter.dept !== 'all') list = list.filter((p) => p.dept === filter.dept);

    const tbody = $('#patientsBody');
    if (tbody) {
      tbody.innerHTML = list
        .map(
          (p) => `
        <tr>
          <td>
            <div class="patient-cell">
              <img src="${portraitUrl(p)}" alt="" width="36" height="36" />
              <strong>${p.name}</strong>
            </div>
          </td>
          <td>${p.id}</td>
          <td class="cell-mobile">${escapeHtml(p.mobile || '—')}</td>
          <td class="cell-address">${escapeHtml(p.address || '—')}</td>
          <td>${p.age}</td>
          <td>${capitalize(p.dept)}</td>
          <td><span class="status-badge ${p.status}">${capitalize(p.status)}</span></td>
          <td>
            <div class="action-btns">
              <button type="button" data-action="view-patient" data-doc-id="${p.docId}">View</button>
              <button type="button" data-action="edit-patient" data-doc-id="${p.docId}">Edit</button>
              <button type="button" class="btn-danger" data-action="delete-patient" data-doc-id="${p.docId}">Delete</button>
            </div>
          </td>
        </tr>`
        )
        .join('');
    }

    const mobile = $('#patientsMobile');
    if (mobile) {
      mobile.innerHTML = list
        .map(
          (p) => `
        <div class="patient-card-mobile">
          <div class="head">
            <img src="${portraitUrl(p)}" alt="" width="40" height="40" />
            <div>
              <strong>${p.name}</strong>
              <div style="font-size:0.8rem;color:var(--text-muted)">${p.id}</div>
            </div>
            <span class="status-badge ${p.status}">${capitalize(p.status)}</span>
          </div>
          <p>${p.condition} · ${capitalize(p.dept)} · Age ${p.age}</p>
          <p style="font-size:0.8rem;margin-top:6px">${escapeHtml(p.mobile || '')}<br>${escapeHtml(p.address || '')}</p>
        </div>`
        )
        .join('');
    }
  }

  function setupPatientFilters() {
    const apply = () => renderPatients(getPatientFilter());
    $('#patientSearch')?.addEventListener('input', apply);
    $('#patientStatusFilter')?.addEventListener('change', apply);
    $('#patientDeptFilter')?.addEventListener('change', apply);
  }

  $('#addPatientBtn')?.addEventListener('click', () => {
    modalContext = {};
    showFormModal('Add Patient', patientFormFields(), () => savePatient());
    setTimeout(() => {
      bindAddressPreset();
      if (typeof VCareAvatars !== 'undefined') VCareAvatars.bindPhotoPreview('f-patientPhoto');
    }, 0);
  });

  /* ─── Appointments ─── */
  function renderAppointments(dateStr) {
    const d = dateStr || formatDateISO(selectedCalDate);
    const list = state.appointments.filter((a) => a.date === d);
    const label = $('#selectedDateLabel');
    if (label) {
      const today = formatDateISO(new Date());
      label.textContent = d === today ? "Today's Schedule" : `Schedule — ${formatDate(d)}`;
    }

    const apptList = $('#apptList');
    if (apptList) {
      if (!list.length) {
        apptList.innerHTML = '<p class="text-muted" style="padding:24px;text-align:center">No appointments for this date</p>';
      } else {
        apptList.innerHTML = list
          .map(
            (a) => `
          <div class="appt-item">
            <span class="appt-time">${a.time}</span>
            <div class="details">
              <h4>${a.patient}</h4>
              <p>${a.doctor} · ${a.dept}</p>
              ${a.patientMobile ? `<p style="font-size:0.75rem;color:var(--text-muted)">${escapeHtml(a.patientMobile)}</p>` : ''}
            </div>
            <span class="appt-type ${a.type}">${capitalize(a.type)}</span>
            <button type="button" class="text-btn" data-action="delete-appt" data-doc-id="${a.docId}">Cancel</button>
          </div>`
          )
          .join('');
      }
    }

    const timeline = $('#apptTimeline');
    if (timeline) {
      timeline.innerHTML = list
        .map(
          (a) => `
        <div class="timeline-slot">
          <strong>${a.time}</strong> — ${a.patient} (${a.doctor})
        </div>`
        )
        .join('');
    }
  }

  function renderCalendar() {
    const year = selectedCalDate.getFullYear();
    const month = selectedCalDate.getMonth();
    $('#calMonthYear').textContent = selectedCalDate.toLocaleString('en-US', { month: 'long', year: 'numeric' });

    const first = new Date(year, month, 1);
    const last = new Date(year, month + 1, 0);
    const startPad = first.getDay();
    const daysInMonth = last.getDate();
    const today = formatDateISO(new Date());
    const apptDates = new Set(state.appointments.map((a) => a.date));

    let html = '';
    for (let i = 0; i < startPad; i++) html += '<span class="cal-day empty"></span>';
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const classes = ['cal-day'];
      if (iso === today) classes.push('today');
      if (iso === formatDateISO(selectedCalDate)) classes.push('selected');
      if (apptDates.has(iso)) classes.push('has-appt');
      html += `<button type="button" class="${classes.join(' ')}" data-date="${iso}">${d}</button>`;
    }
    const container = $('#calendarDays');
    container.innerHTML = html;
    container.querySelectorAll('.cal-day:not(.empty)').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedCalDate = new Date(btn.dataset.date + 'T12:00:00');
        renderCalendar();
        renderAppointments(btn.dataset.date);
      });
    });
  }

  $('#calPrev')?.addEventListener('click', () => {
    selectedCalDate.setMonth(selectedCalDate.getMonth() - 1);
    renderCalendar();
    renderAppointments();
  });
  $('#calNext')?.addEventListener('click', () => {
    selectedCalDate.setMonth(selectedCalDate.getMonth() + 1);
    renderCalendar();
    renderAppointments();
  });

  $$('.view-tabs .tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      $$('.view-tabs .tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      const isTimeline = tab.dataset.view === 'timeline';
      $('#apptList')?.classList.toggle('hidden', isTimeline);
      $('#apptTimeline')?.classList.toggle('hidden', !isTimeline);
    });
  });

  $('#addApptBtn')?.addEventListener('click', () => {
    modalContext = { apptMode: 'existing' };
    showFormModal('New Appointment', appointmentFormFields(), () => saveAppointment());
    setTimeout(setupAppointmentFormTabs, 0);
  });

  /* ─── Staff ─── */
  function renderStaff() {
    $('#staffTotal').textContent = state.staff.length;
    $('#staffOnDuty').textContent = state.staff.filter((s) => s.onDuty).length;
    $('#staffDoctors').textContent = state.staff.filter((s) => s.name.startsWith('Dr.')).length;
    $('#staffNurses').textContent = state.staff.filter((s) => s.role.includes('Nurse')).length;

    $('#staffGrid').innerHTML = state.staff
      .map(
        (s) => `
      <article class="staff-card">
        <img src="${portraitUrl(s)}" alt="" width="80" height="80" />
        <h3>${s.name}</h3>
        <p class="role">${s.role}</p>
        <span class="dept-tag">${s.dept}</span>
        <div class="staff-status">
          <span class="dot ${s.onDuty ? 'on' : 'off'}"></span>
          ${s.onDuty ? 'On duty' : 'Off duty'}
        </div>
        <div class="action-btns" style="margin-top:12px;justify-content:center">
          <button type="button" data-action="toggle-staff" data-doc-id="${s.docId}">${s.onDuty ? 'Off duty' : 'On duty'}</button>
          <button type="button" class="btn-danger" data-action="delete-staff" data-doc-id="${s.docId}">Remove</button>
        </div>
      </article>`
      )
      .join('');
  }

  $('#addStaffBtn')?.addEventListener('click', () => {
    modalContext = {};
    showFormModal('Add Staff Member', staffFormFields(), () => saveStaff());
    setTimeout(() => {
      if (typeof VCareAvatars !== 'undefined') VCareAvatars.bindPhotoPreview('f-staffPhoto');
    }, 0);
  });

  /* ─── Billing ─── */
  function renderBilling() {
    let collected = 0,
      pending = 0,
      overdue = 0;
    state.invoices.forEach((inv) => {
      if (inv.status === 'paid') collected += inv.amount;
      else if (inv.status === 'pending') pending += inv.amount;
      else overdue += inv.amount;
    });
    $('#billCollected').textContent = formatMoney(collected);
    $('#billPending').textContent = formatMoney(pending);
    $('#billOverdue').textContent = formatMoney(overdue);

    $('#billingBody').innerHTML = state.invoices
      .map(
        (inv) => `
      <tr>
        <td><strong>${inv.id}</strong></td>
        <td>${inv.patient}</td>
        <td>${inv.service}</td>
        <td>${formatMoney(inv.amount)}</td>
        <td>${formatDate(inv.date)}</td>
        <td><span class="status-badge ${inv.status}">${capitalize(inv.status)}</span></td>
        <td>
          <div class="action-btns">
            ${inv.status !== 'paid' ? `<button type="button" data-action="pay-invoice" data-doc-id="${inv.docId}">Mark paid</button>` : '<button type="button" disabled>Paid</button>'}
            <button type="button" class="btn-danger" data-action="delete-invoice" data-doc-id="${inv.docId}">Delete</button>
          </div>
        </td>
      </tr>`
      )
      .join('');
  }

  $('#createInvoiceBtn')?.addEventListener('click', () => {
    modalContext = {};
    showFormModal('Create Invoice', invoiceFormFields(), () => saveInvoice());
  });

  /* ─── Charts ─── */
  function chartColors() {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    return {
      text: dark ? '#94a3b8' : '#64748b',
      grid: dark ? '#334155' : '#e2e8f0',
      primary: '#0d9488',
      secondary: '#0284c7',
      accent: '#7c3aed',
    };
  }

  function destroyChart(key) {
    if (charts[key]) {
      charts[key].destroy();
      delete charts[key];
    }
  }

  function initDashboardCharts(forceResize) {
    if (typeof Chart === 'undefined') return;
    const c = chartColors();
    const baseOpts = { responsive: true, maintainAspectRatio: false };

    const admCtx = $('#chartAdmissions');
    if (admCtx) {
      if (charts.admissions && forceResize) charts.admissions.resize();
      else if (!charts.admissions) {
        charts.admissions = new Chart(admCtx, {
          type: 'line',
          data: {
            labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
            datasets: [
              {
                label: 'Admissions',
                data: [12, 19, 15, 22, 18, 14, 20],
                borderColor: '#0d9488',
                backgroundColor: 'rgba(13, 148, 136, 0.15)',
                fill: true,
                tension: 0.35,
                borderWidth: 2.5,
                pointRadius: 4,
                pointHoverRadius: 6,
              },
              {
                label: 'Discharges',
                data: [8, 14, 11, 16, 15, 10, 12],
                borderColor: '#0284c7',
                backgroundColor: 'rgba(2, 132, 199, 0.08)',
                fill: true,
                tension: 0.35,
                borderWidth: 2.5,
                pointRadius: 4,
              },
            ],
          },
          options: {
            ...baseOpts,
            ...chartOptions(c),
            plugins: { legend: { display: false } },
          },
        });
      }
    }

    const opdCtx = $('#chartOpdHours');
    if (opdCtx) {
      if (!charts.opdHours) {
        charts.opdHours = new Chart(opdCtx, {
          type: 'bar',
          data: {
            labels: ['8am', '10am', '12pm', '2pm', '4pm', '6pm'],
            datasets: [{
              data: [8, 22, 35, 28, 18, 12],
              backgroundColor: 'rgba(2, 132, 199, 0.75)',
              borderRadius: 6,
            }],
          },
          options: {
            ...baseOpts,
            plugins: { legend: { display: false } },
            scales: {
              x: { grid: { display: false }, ticks: { color: c.text, font: { size: 10 } } },
              y: { grid: { color: c.grid }, ticks: { color: c.text, font: { size: 10 } }, beginAtZero: true },
            },
          },
        });
      } else if (forceResize) charts.opdHours.resize();
    }

    const wardCtx = $('#chartWardLoad');
    if (wardCtx) {
      if (!charts.wardLoad) {
        charts.wardLoad = new Chart(wardCtx, {
          type: 'bar',
          data: {
            labels: DEPARTMENTS.map((d) => d.name),
            datasets: [{
              data: DEPARTMENTS.map((d) => d.load),
              backgroundColor: DEPARTMENTS.map((d) => d.color + 'cc'),
              borderRadius: 6,
            }],
          },
          options: {
            indexAxis: 'y',
            ...baseOpts,
            plugins: { legend: { display: false } },
            scales: {
              x: { max: 100, grid: { color: c.grid }, ticks: { color: c.text, callback: (v) => v + '%' } },
              y: { grid: { display: false }, ticks: { color: c.text, font: { size: 10 } } },
            },
          },
        });
      } else if (forceResize) charts.wardLoad.resize();
    }
    updateDashboardChartsData();
  }

  function getAnalyticsSnapshot() {
    const days = state.analyticsDays;
    const range = days <= 7 ? 'week' : 'month';
    const invoices = filterByRange(state.invoices, 'date', range);
    const appts = filterByRange(state.appointments, 'date', range);

    const byWeek = {};
    invoices.forEach((inv) => {
      const d = new Date(inv.date + 'T12:00:00');
      const w = `W${Math.ceil(d.getDate() / 7)}`;
      byWeek[w] = (byWeek[w] || 0) + (Number(inv.amount) || 0) / 100000;
    });
    const weekLabels = Object.keys(byWeek).length ? Object.keys(byWeek) : ['W1', 'W2', 'W3', 'W4'];
    const weekValues = weekLabels.map((k) => Math.round((byWeek[k] || 0) * 10) / 10);

    const deptMap = {};
    state.patients.forEach((p) => {
      const d = capitalize(p.dept);
      deptMap[d] = (deptMap[d] || 0) + 1;
    });
    const deptLabels = Object.keys(deptMap).length ? Object.keys(deptMap) : ['Cardiology', 'Neurology', 'Orthopedics', 'Pediatrics'];
    const deptValues = deptLabels.map((k) => deptMap[k]);
    const colors = ['#0d9488', '#0284c7', '#7c3aed', '#f59e0b', '#94a3b8'];

    const apptTypes = {};
    appts.forEach((a) => {
      const t = capitalize(a.type || 'consultation');
      apptTypes[t] = (apptTypes[t] || 0) + 1;
    });
    const apptLabels = Object.keys(apptTypes).length ? Object.keys(apptTypes) : ['Consultation', 'Follow-up', 'Emergency'];
    const apptValues = apptLabels.map((k) => apptTypes[k]);

    return {
      revenue: { labels: weekLabels, values: weekValues.length ? weekValues : [14, 18, 16, 24] },
      dept: { labels: deptLabels, values: deptValues, colors: colors.slice(0, deptLabels.length) },
      appt: { labels: apptLabels, values: apptValues },
      flow: {
        labels: weekLabels,
        opd: weekValues.map((v) => v * 15 + 50),
        ipd: weekValues.map((v) => v * 4 + 20),
      },
    };
  }

  function initAnalyticsCharts() {
    if (typeof Chart === 'undefined') return;
    const c = chartColors();
    const baseOpts = { responsive: true, maintainAspectRatio: false };

    const ANALYTICS_DATA = getAnalyticsSnapshot();

    destroyChart('revenue');
    const revCtx = $('#chartRevenue');
    if (revCtx) {
      charts.revenue = new Chart(revCtx, {
        type: 'line',
        data: {
          labels: ANALYTICS_DATA.revenue.labels,
          datasets: [{
            label: 'Revenue (₹ L)',
            data: ANALYTICS_DATA.revenue.values,
            borderColor: '#0d9488',
            backgroundColor: 'rgba(13, 148, 136, 0.2)',
            fill: true,
            tension: 0.4,
            borderWidth: 3,
            pointRadius: 5,
            pointBackgroundColor: '#0d9488',
          }],
        },
        options: {
          ...baseOpts,
          ...chartOptions(c),
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (ctx) => '₹' + ctx.parsed.y + ' L' } },
          },
        },
      });
      const total = ANALYTICS_DATA.revenue.values.reduce((a, b) => a + b, 0);
      const el = $('#analyticsRevenueTotal');
      if (el) el.textContent = '₹' + total.toFixed(1) + ' L';
    }

    destroyChart('departments');
    const deptCtx = $('#chartDepartments');
    if (deptCtx) {
      charts.departments = new Chart(deptCtx, {
        type: 'doughnut',
        data: {
          labels: ANALYTICS_DATA.dept.labels,
          datasets: [{
            data: ANALYTICS_DATA.dept.values,
            backgroundColor: ANALYTICS_DATA.dept.colors,
            borderWidth: 0,
            hoverOffset: 8,
          }],
        },
        options: {
          ...baseOpts,
          cutout: '68%',
          plugins: { legend: { display: false } },
        },
      });
      renderDeptLegend();
    }

    destroyChart('apptTypes');
    const typeCtx = $('#chartApptTypes');
    if (typeCtx) {
      charts.apptTypes = new Chart(typeCtx, {
        type: 'bar',
        data: {
          labels: ANALYTICS_DATA.appt.labels,
          datasets: [{
            data: ANALYTICS_DATA.appt.values,
            backgroundColor: ['#0d9488', '#0284c7', '#ef4444', '#7c3aed', '#f59e0b'],
            borderRadius: 8,
          }],
        },
        options: {
          ...baseOpts,
          plugins: { legend: { display: false } },
          scales: {
            x: { grid: { display: false }, ticks: { color: c.text, font: { size: 10 } } },
            y: { grid: { color: c.grid }, ticks: { color: c.text } },
          },
        },
      });
    }

    destroyChart('patientFlow');
    const flowCtx = $('#chartPatientFlow');
    if (flowCtx) {
      charts.patientFlow = new Chart(flowCtx, {
        type: 'line',
        data: {
          labels: ANALYTICS_DATA.flow.labels,
          datasets: [
            { label: 'OPD', data: ANALYTICS_DATA.flow.opd, borderColor: '#0284c7', tension: 0.35, borderWidth: 2 },
            { label: 'IPD', data: ANALYTICS_DATA.flow.ipd, borderColor: '#7c3aed', tension: 0.35, borderWidth: 2 },
          ],
        },
        options: {
          ...baseOpts,
          ...chartOptions(c),
          plugins: { legend: { position: 'top', labels: { color: c.text, boxWidth: 12 } } },
        },
      });
    }
  }

  function renderDeptLegend() {
    const el = $('#deptLegend');
    if (!el) return;
    const snap = getAnalyticsSnapshot();
    const total = snap.dept.values.reduce((a, b) => a + b, 0) || 1;
    el.innerHTML = snap.dept.labels
      .map((name, i) => {
        const pct = Math.round((snap.dept.values[i] / total) * 100);
        return `<li><span class="legend-swatch" style="background:${snap.dept.colors[i]}"></span>${name}<span>${pct}%</span></li>`;
      })
      .join('');
  }

  function renderAnalyticsInsights() {
    const el = $('#analyticsInsights');
    if (!el) return;
    const insights = [
      { icon: '📈', title: 'Peak OPD hours', text: '10 AM – 2 PM sees 62% of daily walk-ins. Consider extra counters.' },
      { icon: '💰', title: 'Revenue growth', text: 'May collections up 18% — cardiology and orthopedics lead.' },
      { icon: '⭐', title: 'Satisfaction high', text: '4.8/5 average; pediatrics ward scored highest this month.' },
      { icon: '⚠️', title: 'Readmissions down', text: 'Neurology readmissions fell 0.8% after follow-up protocol.' },
      { icon: '🏥', title: 'ICU occupancy', text: 'ICU at 87% — plan bed rotation before weekend surge.' },
    ];
    el.innerHTML = insights
      .map((i) => `<li><span class="insight-icon">${i.icon}</span><div><strong>${i.title}</strong><p>${i.text}</p></div></li>`)
      .join('');
  }

  function chartOptions(c) {
    return {
      plugins: { legend: { labels: { color: c.text, padding: 16 } } },
      scales: {
        x: { grid: { color: c.grid }, ticks: { color: c.text } },
        y: { grid: { color: c.grid }, ticks: { color: c.text } },
      },
    };
  }

  function refreshChartsTheme() {
    Object.keys(charts).forEach((k) => {
      if (charts[k]?.destroy) charts[k].destroy();
      delete charts[k];
    });
    charts = {};
    const page = getPageFromHash() || 'dashboard';
    if (page === 'dashboard') initDashboardCharts();
    if (page === 'analytics') initAnalyticsCharts();
  }

  /* ─── Heatmap ─── */
  function renderHeatmap() {
    const el = $('#heatmap');
    if (!el) return;
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const hours = [6, 8, 10, 12, 14, 16, 18, 20];
    let html = '<div class="heatmap-grid">';
    html += '<div class="hm-corner"></div>';
    hours.forEach((h) => (html += `<div class="hm-hour">${h}:00</div>`));
    days.forEach((day) => {
      html += `<div class="hm-day">${day}</div>`;
      hours.forEach((h) => {
        const v = Math.random();
        const level = v > 0.75 ? 4 : v > 0.5 ? 3 : v > 0.3 ? 2 : v > 0.15 ? 1 : 0;
        const count = Math.floor(v * 45) + 5;
        html += `<div class="hm-cell hm-l${level}" title="${day} ${h}:00 — ${count} patients"></div>`;
      });
    });
    html += '</div>';
    el.innerHTML = html;
  }

  /* ─── Notifications ─── */
  function setupNotifications() {
    $('#notifBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      $('#notifPanel')?.classList.toggle('hidden');
    });
    document.addEventListener('click', (e) => {
      if (!$('#notifPanel')?.contains(e.target) && e.target !== $('#notifBtn')) {
        $('#notifPanel')?.classList.add('hidden');
      }
    });
    $('#clearNotifs')?.addEventListener('click', async () => {
      await vcareDB.clearNotifications();
      toast('Notifications cleared', 'success');
    });
  }

  function renderNotifications() {
    const list = $('#notifList');
    const dot = $('#notifDot');
    if (!list) return;
    const notes = state.notifications;
    const hasUnread = notes.some((n) => n.unread);
    if (dot) dot.classList.toggle('hidden', !hasUnread);
    list.innerHTML = notes.length
      ? notes
          .map((n) => `<li class="${n.unread ? 'unread' : ''}">${n.text}<br><small style="color:var(--text-muted)">${n.time}</small></li>`)
          .join('')
      : '<li style="padding:20px;color:var(--text-muted)">No notifications</li>';
  }

  /* ─── Search ─── */
  function setupSearch() {
    $('#globalSearch')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const q = e.target.value.trim().toLowerCase();
        if (!q) return;
        const patient = state.patients.find((p) => p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q));
        if (patient) {
          navigateTo('patients');
          $('#patientSearch').value = q;
          renderPatients({ q });
          toast(`Found patient: ${patient.name}`, 'success');
        } else {
          toast('No results found', 'warning');
        }
      }
    });
  }

  function setupKeyboard() {
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        $('#globalSearch')?.focus();
      }
    });
  }

  function setupDashLinks() {
    $$('.dash-link').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        navigateTo('appointments');
        closeSidebar();
      });
    });
  }

  /* ─── Modal ─── */
  function setupModal() {
    $('#modalClose')?.addEventListener('click', closeModal);
    $('#modalOverlay')?.addEventListener('click', (e) => {
      if (e.target === $('#modalOverlay')) closeModal();
    });
  }

  function showFormModal(title, fieldsHtml, onSave) {
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = fieldsHtml;
    $('#modalFooter').innerHTML = `
      <button type="button" class="btn btn-secondary" id="modalCancel">Cancel</button>
      <button type="button" class="btn btn-primary" id="modalSave">Save</button>`;
    $('#modalOverlay').classList.remove('hidden');
    $('#modalCancel').onclick = closeModal;
    $('#modalSave').onclick = async () => {
      const btn = $('#modalSave');
      btn.disabled = true;
      try {
        await onSave?.();
        closeModal();
      } catch (err) {
        console.error(err);
        toast(err.message || 'Action failed', 'warning');
      } finally {
        btn.disabled = false;
      }
    };
  }

  function closeModal() {
    $('#modalOverlay')?.classList.add('hidden');
    modalContext = {};
  }

  function fieldVal(id) {
    const el = document.getElementById(id);
    return el ? el.value.trim() : '';
  }

  function chennaiAddressOptions(selected) {
    const list = typeof CHENNAI_ADDRESSES !== 'undefined' ? CHENNAI_ADDRESSES : [];
    return list
      .map((addr) => `<option value="${escapeHtml(addr)}" ${selected === addr ? 'selected' : ''}>${escapeHtml(addr)}</option>`)
      .join('');
  }

  function patientFormFields(p) {
    const dept = p?.dept || 'cardiology';
    const addr = p?.address || '';
    const photoHtml =
      typeof VCareAvatars !== 'undefined' ? VCareAvatars.photoFieldHtml('f-patientPhoto', p?.photoUrl) : '';
    return `
      ${photoHtml}
      <div class="form-group"><label>Name *</label><input type="text" id="f-name" value="${escapeHtml(p?.name || '')}" placeholder="Full name" /></div>
      <div class="form-group"><label>Mobile *</label><input type="tel" id="f-mobile" value="${escapeHtml(p?.mobile || '')}" placeholder="+91 98XXX XXXXX" /></div>
      <div class="form-group"><label>Address (Chennai, TN) *</label>
        <select id="f-address-preset"><option value="">— Select area —</option>${chennaiAddressOptions(addr)}</select>
        <input type="text" id="f-address" value="${escapeHtml(addr)}" placeholder="Or type full Chennai address" style="margin-top:8px" />
      </div>
      <div class="form-group"><label>Age</label><input type="number" id="f-age" value="${p?.age ?? ''}" placeholder="Age" /></div>
      <div class="form-group"><label>Department</label>
        <select id="f-dept">
          <option value="cardiology" ${dept === 'cardiology' ? 'selected' : ''}>Cardiology</option>
          <option value="neurology" ${dept === 'neurology' ? 'selected' : ''}>Neurology</option>
          <option value="orthopedics" ${dept === 'orthopedics' ? 'selected' : ''}>Orthopedics</option>
          <option value="pediatrics" ${dept === 'pediatrics' ? 'selected' : ''}>Pediatrics</option>
        </select>
      </div>
      <div class="form-group"><label>Status</label>
        <select id="f-status">
          <option value="active" ${p?.status === 'active' ? 'selected' : ''}>Active</option>
          <option value="critical" ${p?.status === 'critical' ? 'selected' : ''}>Critical</option>
          <option value="discharged" ${p?.status === 'discharged' ? 'selected' : ''}>Discharged</option>
        </select>
      </div>
      <div class="form-group"><label>Condition</label><input type="text" id="f-condition" value="${escapeHtml(p?.condition || '')}" placeholder="Primary condition" /></div>
      <div class="form-group"><label>Last visit</label><input type="date" id="f-lastVisit" value="${p?.lastVisit || formatDateISO(new Date())}" /></div>`;
  }

  function bindAddressPreset() {
    $('#f-address-preset')?.addEventListener('change', (e) => {
      const v = e.target.value;
      if (v) {
        const el = document.getElementById('f-address');
        if (el) el.value = v;
      }
    });
  }

  function appointmentFormFields() {
    const today = formatDateISO(new Date());
    const patientsOpts = state.patients
      .map((p) => `<option value="${p.docId}">${escapeHtml(p.name)} — ${escapeHtml(p.mobile || '')}</option>`)
      .join('');
    const doctors = state.staff.filter((s) => s.name.startsWith('Dr.'));
    const docOpts = doctors.map((s) => `<option value="${s.docId}">${escapeHtml(s.name)}</option>`).join('');
    return `
      <div class="patient-type-tabs">
        <button type="button" class="active" data-appt-mode="existing">Existing patient</button>
        <button type="button" data-appt-mode="new">+ New patient</button>
      </div>
      <div class="appt-existing-patient" id="apptExistingBlock">
        <div class="form-group"><label>Patient *</label><select id="f-patientDocId"><option value="">Select patient</option>${patientsOpts}</select></div>
      </div>
      <div class="appt-new-patient hidden" id="apptNewBlock">
        <p class="register-hint" style="margin-bottom:12px">New patient will be saved to database &amp; booked</p>
        <div class="form-group"><label>Name *</label><input type="text" id="f-new-name" placeholder="Patient name" /></div>
        <div class="form-group"><label>Mobile *</label><input type="tel" id="f-new-mobile" placeholder="+91 98XXX XXXXX" /></div>
        <div class="form-group"><label>Address (Chennai) *</label>
          <select id="f-new-address-preset"><option value="">— Select —</option>${chennaiAddressOptions('')}</select>
          <input type="text" id="f-new-address" placeholder="Chennai, Tamil Nadu" style="margin-top:8px" />
        </div>
        <div class="form-group"><label>Age</label><input type="number" id="f-new-age" placeholder="30" /></div>
        <div class="form-group"><label>Department</label>
          <select id="f-new-dept">
            <option value="cardiology">Cardiology</option>
            <option value="neurology">Neurology</option>
            <option value="orthopedics">Orthopedics</option>
            <option value="pediatrics">Pediatrics</option>
          </select>
        </div>
        <div class="form-group"><label>Condition</label><input type="text" id="f-new-condition" placeholder="Reason for visit" /></div>
      </div>
      <hr style="border:none;border-top:1px solid var(--border);margin:16px 0" />
      <div class="form-group"><label>Date *</label><input type="date" id="f-apptDate" value="${today}" /></div>
      <div class="form-group"><label>Time *</label><input type="time" id="f-apptTime" value="09:00" /></div>
      <div class="form-group"><label>Doctor *</label><select id="f-doctorDocId"><option value="">Select doctor</option>${docOpts}</select></div>
      <div class="form-group"><label>Type</label>
        <select id="f-apptType">
          <option value="consultation">Consultation</option>
          <option value="followup">Follow-up</option>
          <option value="emergency">Emergency</option>
        </select>
      </div>`;
  }

  function setupAppointmentFormTabs() {
    $$('.patient-type-tabs button').forEach((btn) => {
      btn.addEventListener('click', () => {
        $$('.patient-type-tabs button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const isNew = btn.dataset.apptMode === 'new';
        $('#apptExistingBlock')?.classList.toggle('hidden', isNew);
        $('#apptNewBlock')?.classList.toggle('hidden', !isNew);
      });
    });
    $('#f-new-address-preset')?.addEventListener('change', (e) => {
      if (e.target.value) {
        const el = document.getElementById('f-new-address');
        if (el) el.value = e.target.value;
      }
    });
  }

  function staffFormFields() {
    const photoHtml =
      typeof VCareAvatars !== 'undefined' ? VCareAvatars.photoFieldHtml('f-staffPhoto', '') : '';
    return `
      ${photoHtml}
      <div class="form-group"><label>Name *</label><input type="text" id="f-staffName" placeholder="Dr. Karthik Subramanian" /></div>
      <div class="form-group"><label>Job title *</label><input type="text" id="f-staffRole" placeholder="Cardiologist" /></div>
      <div class="form-group"><label>Department *</label><input type="text" id="f-staffDept" placeholder="Cardiology" /></div>
      <div class="form-group"><label><input type="checkbox" id="f-onDuty" checked /> On duty now</label></div>`;
  }

  function invoiceFormFields() {
    const patientsOpts = state.patients.map((p) => `<option value="${p.docId}">${escapeHtml(p.name)}</option>`).join('');
    return `
      <div class="form-group"><label>Patient *</label><select id="f-invPatient">${patientsOpts}</select></div>
      <div class="form-group"><label>Service *</label><input type="text" id="f-service" placeholder="e.g. MRI Scan" /></div>
      <div class="form-group"><label>Amount (₹) *</label><input type="number" id="f-amount" placeholder="2500" min="0" /></div>
      <div class="form-group"><label>Date</label><input type="date" id="f-invDate" value="${formatDateISO(new Date())}" /></div>`;
  }

  function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

  async function savePatient() {
    const photoUrl =
      typeof VCareAvatars !== 'undefined' ? VCareAvatars.readPhotoInput('f-patientPhoto') : '';
    const form = {
      name: fieldVal('f-name'),
      mobile: fieldVal('f-mobile'),
      address: fieldVal('f-address'),
      age: fieldVal('f-age'),
      dept: fieldVal('f-dept'),
      status: fieldVal('f-status'),
      condition: fieldVal('f-condition'),
      lastVisit: fieldVal('f-lastVisit'),
      photoUrl: photoUrl || undefined,
    };
    if (!form.name) throw new Error('Patient name is required');
    if (!form.mobile) throw new Error('Mobile number is required');
    if (!form.address) throw new Error('Chennai address is required');
    if (modalContext.docId) {
      await vcareDB.updatePatient(modalContext.docId, form);
      toast('Patient updated', 'success');
    } else {
      await vcareDB.addPatient(form);
      toast('Patient added', 'success');
    }
  }

  async function saveAppointment() {
    const isNew = !$('#apptNewBlock')?.classList.contains('hidden');
    const form = {
      newPatient: isNew,
      patientDocId: fieldVal('f-patientDocId'),
      newPatientName: fieldVal('f-new-name'),
      newPatientMobile: fieldVal('f-new-mobile'),
      newPatientAddress: fieldVal('f-new-address'),
      newPatientAge: fieldVal('f-new-age'),
      newPatientDept: fieldVal('f-new-dept'),
      newPatientCondition: fieldVal('f-new-condition'),
      date: fieldVal('f-apptDate'),
      time: fieldVal('f-apptTime'),
      doctorDocId: fieldVal('f-doctorDocId'),
      type: fieldVal('f-apptType'),
    };
    if (!form.date || !form.time || !form.doctorDocId) {
      throw new Error('Date, time and doctor are required');
    }
    if (isNew) {
      if (!form.newPatientName || !form.newPatientMobile || !form.newPatientAddress) {
        throw new Error('New patient name, mobile and Chennai address are required');
      }
    } else if (!form.patientDocId) {
      throw new Error('Please select a patient');
    }
    await vcareDB.addAppointment(form);
    toast(isNew ? 'Patient registered & appointment booked' : 'Appointment scheduled', 'success');
  }

  async function saveStaff() {
    const photoUrl =
      typeof VCareAvatars !== 'undefined' ? VCareAvatars.readPhotoInput('f-staffPhoto') : '';
    const form = {
      name: fieldVal('f-staffName'),
      role: fieldVal('f-staffRole'),
      dept: fieldVal('f-staffDept'),
      onDuty: document.getElementById('f-onDuty')?.checked ?? true,
      photoUrl: photoUrl || undefined,
    };
    if (!form.name || !form.role || !form.dept) throw new Error('Name, job title and department are required');
    await vcareDB.addStaff(form);
    toast('Staff member added', 'success');
  }

  async function saveInvoice() {
    const form = {
      patientDocId: fieldVal('f-invPatient'),
      service: fieldVal('f-service'),
      amount: fieldVal('f-amount'),
      date: fieldVal('f-invDate'),
    };
    if (!form.patientDocId || !form.service || !form.amount) throw new Error('Patient, service and amount are required');
    await vcareDB.addInvoice(form);
    toast('Invoice created', 'success');
  }

  function setupTableActions() {
    document.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const docId = btn.dataset.docId;

      if (action === 'view-patient') {
        openPatientProfile(docId);
        return;
      }

      if (action === 'book-patient-appt') {
        const p = state.patients.find((x) => x.docId === docId);
        if (!p) return;
        modalContext = { patientDocId: docId };
        showFormModal('Book appointment', appointmentFormFields(), () => saveAppointment());
        setTimeout(() => {
          setupAppointmentFormTabs();
          const sel = document.getElementById('f-patientDocId');
          if (sel) sel.value = docId;
        }, 0);
        return;
      }

      if (action === 'edit-patient') {
        const p = state.patients.find((x) => x.docId === docId);
        if (!p) return;
        modalContext = { docId };
        showFormModal('Edit Patient', patientFormFields(p), () => savePatient());
        setTimeout(() => {
          bindAddressPreset();
          if (typeof VCareAvatars !== 'undefined') VCareAvatars.bindPhotoPreview('f-patientPhoto');
        }, 0);
        return;
      }

      if (action === 'delete-patient') {
        const p = state.patients.find((x) => x.docId === docId);
        if (!p || !confirm(`Remove patient ${p.name}?`)) return;
        await vcareDB.deletePatient(docId);
        toast('Patient removed', 'success');
        return;
      }

      if (action === 'delete-appt') {
        if (!confirm('Cancel this appointment?')) return;
        await vcareDB.deleteAppointment(docId);
        toast('Appointment cancelled', 'success');
        return;
      }

      if (action === 'toggle-staff') {
        await vcareDB.toggleStaffDuty(docId);
        toast('Staff duty updated', 'info');
        return;
      }

      if (action === 'delete-staff') {
        const s = state.staff.find((x) => x.docId === docId);
        if (!s || !confirm(`Remove ${s.name}?`)) return;
        await vcareDB.deleteStaff(docId);
        toast('Staff removed', 'success');
        return;
      }

      if (action === 'pay-invoice') {
        await vcareDB.updateInvoiceStatus(docId, 'paid');
        toast('Marked as paid', 'success');
        return;
      }

      if (action === 'delete-invoice') {
        if (!confirm('Delete this invoice?')) return;
        await vcareDB.deleteInvoice(docId);
        toast('Invoice deleted', 'success');
      }
    });
  }

  /* ─── Quick actions ─── */
  function setupQuickActions() {
    const bind = (btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action;
        const map = {
          patient: () => { navigateTo('patients'); $('#addPatientBtn')?.click(); },
          appointment: () => { navigateTo('appointments'); $('#addApptBtn')?.click(); },
          invoice: () => { navigateTo('billing'); $('#createInvoiceBtn')?.click(); },
          staff: () => { navigateTo('staff'); $('#addStaffBtn')?.click(); },
        };
        map[action]?.();
      });
    };
    $$('.quick-btn, .action-tile').forEach(bind);
    $('#exportReport')?.addEventListener('click', () => toast('Report exported to PDF', 'success'));
  }

  /* ─── Toast ─── */
  function toast(message, type = 'info') {
    const container = $('#toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  /* ─── Utils ─── */
  function capitalize(s) {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function formatDate(iso) {
    return new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatDateISO(d) {
    return d.toISOString().slice(0, 10);
  }

  /** Use today if it has appointments, else latest date in demo data */
  function getDashboardApptDate() {
    const today = formatDateISO(new Date());
    if (state.appointments.some((a) => a.date === today)) return today;
    const dates = [...new Set(state.appointments.map((a) => a.date))].sort();
    return dates[dates.length - 1] || today;
  }

  function formatMoney(n) {
    return '₹' + n.toLocaleString('en-IN');
  }

  function formatMoneyCompact(n) {
    if (n >= 10000000) return '₹' + (n / 10000000).toFixed(2) + ' Cr';
    if (n >= 100000) return '₹' + (n / 100000).toFixed(1) + ' L';
    if (n >= 1000) return '₹' + (n / 1000).toFixed(1) + ' K';
    return formatMoney(n);
  }

  function randSeries(n) {
    return Array.from({ length: n }, () => 10 + Math.floor(Math.random() * 40));
  }
})();
