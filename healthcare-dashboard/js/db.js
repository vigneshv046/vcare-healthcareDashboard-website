/* VCare — Firebase Realtime Database + local fallback */

const vcareDB = (function () {
  const STORAGE_KEY = 'vcare_hospital_v1';
  const RTDB_ROOT = 'vcare';
  const COLLECTIONS = ['patients', 'appointments', 'staff', 'invoices', 'activities', 'notifications', 'auditLogs'];
  const USER_ROLES = ['admin', 'doctor', 'nurse', 'staff'];
  let mode = 'local';
  let rtdb = null;
  let rtdbUnsub = null;
  let initialized = false;
  let lastError = null;
  let currentActor = null;
  const listeners = new Set();

  let data = {
    patients: [],
    appointments: [],
    staff: [],
    invoices: [],
    activities: [],
    notifications: [],
    auditLogs: [],
    users: [],
  };

  function setActor(user) {
    currentActor = user
      ? {
          userId: user.userId || user.docId || '',
          username: user.username || '',
          displayName: user.displayName || user.username || '',
          role: user.role || 'staff',
          photoUrl: user.photoUrl || '',
        }
      : null;
  }

  function defaultPhotoUrl(seed) {
    if (typeof VCareAvatars !== 'undefined') {
      return VCareAvatars.getPortraitUrl({ name: seed });
    }
    return '';
  }

  function isFirebaseReady() {
    return (
      typeof FIREBASE_CONFIG !== 'undefined' &&
      FIREBASE_CONFIG.apiKey &&
      FIREBASE_CONFIG.apiKey !== 'YOUR_API_KEY' &&
      FIREBASE_CONFIG.projectId &&
      FIREBASE_CONFIG.projectId !== 'YOUR_PROJECT_ID' &&
      typeof firebase !== 'undefined'
    );
  }

  function useRTDB() {
    return isFirebaseReady() && FIREBASE_CONFIG.databaseURL;
  }

  function formatFirebaseError(err) {
    const msg = (err && (err.message || err.code)) || String(err);
    const code = err && err.code;
    if (code === 'PERMISSION_DENIED' || /permission_denied/i.test(msg)) {
      return (
        'Firebase denied access. Open Firebase Console → Realtime Database → Rules and allow read/write on "' +
        RTDB_ROOT +
        '" (see FIREBASE_SETUP.md).'
      );
    }
    if (/network|failed to fetch|offline/i.test(msg)) {
      return 'Cannot reach Firebase — check your internet connection.';
    }
    if (/databaseURL|Database URL/i.test(msg)) {
      return 'Invalid databaseURL in js/firebase-config.js — copy it from Firebase Console → Realtime Database.';
    }
    return msg;
  }

  function getFirebaseApp() {
    if (!firebase.apps.length) {
      firebase.initializeApp(FIREBASE_CONFIG);
    }
    return firebase.app();
  }

  function notify() {
    listeners.forEach((fn) => fn({ ...data }));
  }

  function onChange(fn) {
    listeners.add(fn);
    fn({ ...data });
    return () => listeners.delete(fn);
  }

  function getState() {
    return { ...data };
  }

  function nowISO() {
    return new Date().toISOString();
  }

  function todayISO() {
    return new Date().toISOString().slice(0, 10);
  }

  function genCode(prefix) {
    return prefix + '-' + Date.now().toString(36).toUpperCase().slice(-6);
  }

  function avatarSeed(name) {
    return (name || 'User').replace(/\s+/g, '').slice(0, 12);
  }

  function objToSortedArray(obj) {
    if (!obj || typeof obj !== 'object') return [];
    return Object.entries(obj)
      .map(([docId, val]) => ({ docId, ...val }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }

  /* ─── Local storage ─── */
  function loadLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        data = { ...data, ...parsed };
        data.users = parsed.users || [];
      }
    } catch (e) {
      console.warn('Load local failed', e);
    }
  }

  function saveLocal() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    notify();
  }

  function getSeedPayload() {
    const t = todayISO();
    return {
      patients: (typeof PATIENTS !== 'undefined' ? PATIENTS : []).map((p) => ({
        ...p,
        photoUrl: p.photoUrl || defaultPhotoUrl(p.name),
        createdAt: nowISO(),
        updatedAt: nowISO(),
      })),
      appointments: (typeof APPOINTMENTS !== 'undefined' ? APPOINTMENTS : []).map((a) => ({
        ...a,
        date: t,
        createdAt: nowISO(),
      })),
      staff: (typeof STAFF !== 'undefined' ? STAFF : []).map((s) => ({
        ...s,
        photoUrl: s.photoUrl || defaultPhotoUrl(s.name),
        createdAt: nowISO(),
      })),
      invoices: (typeof INVOICES !== 'undefined' ? INVOICES : []).map((inv) => ({
        ...inv,
        date: inv.date || t,
        createdAt: nowISO(),
      })),
      activities: [
        { type: 'appt', icon: 'appt', text: 'Appointment confirmed for Arun Kumar', time: '5m ago', createdAt: nowISO() },
        { type: 'admit', icon: 'admit', text: 'Patient Senthil Ganesh admitted to ICU', time: '12m ago', createdAt: nowISO() },
      ],
      notifications: [
        { text: 'Critical alert: Ward 204 — Senthil Ganesh', time: '2m ago', unread: true, createdAt: nowISO() },
      ],
      users: [
        {
          username: 'admin',
          password: 'admin123',
          displayName: 'Dr. V Vigneshwaran',
          role: 'admin',
          photoUrl: defaultPhotoUrl('admin'),
          createdAt: nowISO(),
        },
      ],
    };
  }

  function seedLocal() {
    const seed = getSeedPayload();
    Object.keys(seed).forEach((col) => {
      data[col] = seed[col].map((item, i) => ({
        docId: 'local_' + col + '_' + i,
        ...item,
      }));
    });
    saveLocal();
  }

  /* ─── Firebase Realtime Database ─── */
  function parseRTDBSnapshot(root) {
    if (!root) return;
    COLLECTIONS.forEach((col) => {
      data[col] = objToSortedArray(root[col]);
    });
    data.users = objToSortedArray(root.users);
    notify();
  }

  async function seedRTDB() {
    const snap = await rtdb.ref(`${RTDB_ROOT}/patients`).limitToFirst(1).once('value');
    if (snap.exists()) return;

    const seed = getSeedPayload();
    const updates = {};
    Object.keys(seed).forEach((col) => {
      seed[col].forEach((item) => {
        const key = rtdb.ref(`${RTDB_ROOT}/${col}`).push().key;
        updates[`${RTDB_ROOT}/${col}/${key}`] = { ...item, createdAt: item.createdAt || nowISO() };
      });
    });

    await rtdb.ref().update(updates);
  }

  function subscribeRTDB() {
    if (rtdbUnsub) rtdbUnsub();
    const ref = rtdb.ref(RTDB_ROOT);
    const handler = (snap) => parseRTDBSnapshot(snap.val());
    ref.on('value', handler);
    rtdbUnsub = () => ref.off('value', handler);
  }

  async function rtdbPush(col, payload) {
    const ref = rtdb.ref(`${RTDB_ROOT}/${col}`).push();
    await ref.set({ ...payload, createdAt: nowISO(), updatedAt: nowISO() });
    return ref.key;
  }

  async function rtdbPatch(col, docId, payload) {
    await rtdb.ref(`${RTDB_ROOT}/${col}/${docId}`).update({ ...payload, updatedAt: nowISO() });
  }

  async function rtdbRemove(col, docId) {
    await rtdb.ref(`${RTDB_ROOT}/${col}/${docId}`).remove();
  }

  async function init() {
    if (initialized) return { mode, error: lastError, root: RTDB_ROOT };
    lastError = null;

    if (useRTDB()) {
      try {
        getFirebaseApp();
        rtdb = firebase.database();
        await rtdb.ref(RTDB_ROOT).once('value');

        mode = 'rtdb';
        try {
          await seedRTDB();
        } catch (seedErr) {
          console.warn('RTDB seed skipped', seedErr);
          lastError = formatFirebaseError(seedErr);
        }

        subscribeRTDB();
        initialized = true;
        return { mode: 'rtdb', error: lastError, root: RTDB_ROOT };
      } catch (e) {
        lastError = formatFirebaseError(e);
        console.error('RTDB init failed', e);
        rtdb = null;
      }
    } else if (typeof FIREBASE_CONFIG === 'undefined') {
      lastError = 'Missing js/firebase-config.js';
    } else if (!FIREBASE_CONFIG.databaseURL) {
      lastError = 'Add databaseURL to FIREBASE_CONFIG (Realtime Database URL from Firebase Console).';
    } else if (!isFirebaseReady()) {
      lastError = 'Replace placeholder API keys in js/firebase-config.js with your Firebase web app config.';
    } else if (typeof firebase === 'undefined') {
      lastError = 'Firebase SDK did not load — check your internet connection.';
    }

    mode = 'local';
    loadLocal();
    if (!data.patients.length) seedLocal();
    else notify();
    initialized = true;
    return { mode: 'local', error: lastError, root: null };
  }

  function getMode() {
    return mode;
  }

  function getLastError() {
    return lastError;
  }

  function getRtdbRoot() {
    return RTDB_ROOT;
  }

  async function add(col, payload) {
    if (mode === 'rtdb') return rtdbPush(col, payload);
    const docId = 'local_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    data[col].unshift({ docId, ...payload, createdAt: nowISO(), updatedAt: nowISO() });
    saveLocal();
    return docId;
  }

  async function update(col, docId, payload) {
    if (mode === 'rtdb') return rtdbPatch(col, docId, payload);
    const i = data[col].findIndex((x) => x.docId === docId);
    if (i >= 0) {
      data[col][i] = { ...data[col][i], ...payload, updatedAt: nowISO() };
      saveLocal();
    }
  }

  async function remove(col, docId) {
    if (mode === 'rtdb') return rtdbRemove(col, docId);
    data[col] = data[col].filter((x) => x.docId !== docId);
    saveLocal();
  }

  async function logActivity(type, icon, text) {
    await add('activities', { type, icon: icon || type, text, time: 'Just now' });
  }

  async function logAudit(action, entity, entityId, details) {
    await add('auditLogs', {
      action,
      entity: entity || 'system',
      entityId: entityId || '',
      details: details || '',
      userId: currentActor?.userId || 'system',
      username: currentActor?.username || 'system',
      displayName: currentActor?.displayName || 'System',
      role: currentActor?.role || 'system',
      actorPhotoUrl: currentActor?.photoUrl || defaultPhotoUrl('system'),
    });
  }

  async function pushNotification(text) {
    await add('notifications', { text, time: 'Just now', unread: true });
  }

  /* ─── Auth (users in RTDB / local) ─── */
  async function getUsersList() {
    if (mode === 'rtdb') {
      const snap = await rtdb.ref(`${RTDB_ROOT}/users`).once('value');
      return objToSortedArray(snap.val());
    }
    return data.users || [];
  }

  async function findUserByUsername(username) {
    const users = await getUsersList();
    return users.find((u) => u.username.toLowerCase() === username.toLowerCase());
  }

  async function registerUser({ secretCode, username, password, displayName, role, photoUrl }) {
    const uname = username.trim().toLowerCase();

    if (uname !== 'admin') {
      const code = typeof REGISTER_SECRET_CODE !== 'undefined' ? REGISTER_SECRET_CODE : '12345';
      if (secretCode !== code) throw new Error('Invalid secret code. Use 12345 to register.');
    }

    if (!uname || !password || password.length < 4) {
      throw new Error('Username and password (min 4 chars) required');
    }

    const userRole = USER_ROLES.includes(role) ? role : uname === 'admin' ? 'admin' : 'staff';
    const existing = await findUserByUsername(uname);
    if (existing) throw new Error('Username already exists');

    const payload = {
      username: uname,
      password,
      displayName: displayName.trim() || uname,
      role: userRole,
      photoUrl: photoUrl || defaultPhotoUrl(uname),
      createdAt: nowISO(),
    };

    if (mode === 'rtdb') {
      await rtdbPush('users', payload);
    } else {
      data.users = data.users || [];
      data.users.push({ docId: 'local_user_' + Date.now(), ...payload });
      saveLocal();
    }
    await logAudit('register', 'user', uname, `New account: ${payload.displayName} (${userRole})`);
    return payload;
  }

  async function loginUser(username, password) {
    const user = await findUserByUsername(username.trim());
    if (!user || user.password !== password) {
      throw new Error('Invalid username or password');
    }
    const session = {
      userId: user.docId,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      photoUrl: user.photoUrl || defaultPhotoUrl(user.username),
    };
    setActor(session);
    await logAudit('login', 'user', user.docId, `${session.displayName} signed in`);
    return session;
  }

  /* ─── Patients ─── */
  async function addPatient(form) {
    const id = genCode('P');
    const payload = {
      id,
      name: form.name.trim(),
      age: parseInt(form.age, 10) || 0,
      mobile: (form.mobile || '').trim(),
      address: (form.address || '').trim(),
      dept: (form.dept || 'cardiology').toLowerCase(),
      condition: (form.condition || '').trim(),
      status: form.status || 'active',
      lastVisit: form.lastVisit || todayISO(),
      avatar: avatarSeed(form.name),
      photoUrl: form.photoUrl || defaultPhotoUrl(form.name),
    };
    const docId = await add('patients', payload);
    await logAudit('create', 'patient', docId, `Registered patient ${payload.name} (${payload.id})`);
    await logActivity('admit', 'admit', `New patient registered: ${payload.name}`);
    await pushNotification(`New patient: ${payload.name}`);
    return { ...payload, docId };
  }

  async function updatePatient(docId, form) {
    const payload = {
      name: form.name.trim(),
      age: parseInt(form.age, 10) || 0,
      mobile: (form.mobile || '').trim(),
      address: (form.address || '').trim(),
      dept: (form.dept || '').toLowerCase(),
      condition: (form.condition || '').trim(),
      status: form.status,
      lastVisit: form.lastVisit || todayISO(),
      avatar: avatarSeed(form.name),
    };
    if (form.photoUrl) payload.photoUrl = form.photoUrl;
    await update('patients', docId, payload);
    await logAudit('update', 'patient', docId, `Updated patient ${payload.name}`);
    await logActivity('appt', 'update', `Patient record updated: ${payload.name}`);
  }

  async function deletePatient(docId) {
    const p = data.patients.find((x) => x.docId === docId);
    await remove('patients', docId);
    if (p) {
      await logAudit('delete', 'patient', docId, `Removed patient ${p.name}`);
      await logActivity('discharge', 'discharge', `Patient removed: ${p.name}`);
    }
  }

  /* ─── Appointments ─── */
  async function addAppointment(form) {
    let patientDocId = form.patientDocId;
    let patientName = form.patientName;

    if (form.newPatient) {
      const created = await addPatient({
        name: form.newPatientName,
        age: form.newPatientAge,
        mobile: form.newPatientMobile,
        address: form.newPatientAddress,
        dept: form.newPatientDept || 'cardiology',
        condition: form.newPatientCondition || 'General checkup',
        status: 'active',
        lastVisit: form.date || todayISO(),
        photoUrl: form.newPatientPhotoUrl,
      });
      patientDocId = created.docId;
      patientName = created.name;
    }

    const patient = data.patients.find((p) => p.docId === patientDocId);
    const doctor = data.staff.find((s) => s.docId === form.doctorDocId);
    const deptMap = {
      cardiology: 'Cardiology',
      neurology: 'Neurology',
      orthopedics: 'Orthopedics',
      pediatrics: 'Pediatrics',
    };

    const payload = {
      date: form.date,
      time: form.time,
      patient: patient?.name || patientName || 'Unknown',
      patientDocId: patientDocId || '',
      doctor: doctor?.name || form.doctorName || '',
      doctorDocId: form.doctorDocId || '',
      type: form.type || 'consultation',
      dept: doctor?.dept || deptMap[patient?.dept] || 'General',
      patientMobile: patient?.mobile || form.newPatientMobile || '',
    };

    const apptId = await add('appointments', payload);
    await logAudit('create', 'appointment', apptId, `Booked ${payload.patient} on ${payload.date} ${payload.time}`);
    await logActivity('appt', 'appt', `Appointment scheduled for ${payload.patient}`);
    await pushNotification(`Appointment: ${payload.patient} at ${payload.time}`);
  }

  async function deleteAppointment(docId) {
    const a = data.appointments.find((x) => x.docId === docId);
    await remove('appointments', docId);
    if (a) {
      await logAudit('delete', 'appointment', docId, `Cancelled appointment for ${a.patient}`);
      await logActivity('appt', 'cancel', `Appointment cancelled for ${a.patient}`);
    }
  }

  /* ─── Staff ─── */
  async function addStaff(form) {
    const payload = {
      id: genCode('S'),
      name: form.name.trim(),
      role: form.role.trim(),
      dept: form.dept.trim(),
      onDuty: form.onDuty !== false,
      avatar: avatarSeed(form.name),
      photoUrl: form.photoUrl || defaultPhotoUrl(form.name),
    };
    const staffId = await add('staff', payload);
    await logAudit('create', 'staff', staffId, `Added staff ${payload.name}`);
    await logActivity('appt', 'staff', `Staff added: ${payload.name}`);
  }

  async function toggleStaffDuty(docId) {
    const s = data.staff.find((x) => x.docId === docId);
    if (!s) return;
    const onDuty = !s.onDuty;
    await update('staff', docId, { onDuty });
    await logAudit('update', 'staff', docId, `${s.name} marked ${onDuty ? 'on' : 'off'} duty`);
  }

  async function deleteStaff(docId) {
    const s = data.staff.find((x) => x.docId === docId);
    await remove('staff', docId);
    if (s) {
      await logAudit('delete', 'staff', docId, `Removed staff ${s.name}`);
      await logActivity('appt', 'staff', `Staff removed: ${s.name}`);
    }
  }

  /* ─── Invoices ─── */
  async function addInvoice(form) {
    const patient = data.patients.find((p) => p.docId === form.patientDocId);
    const payload = {
      id: genCode('INV'),
      patient: patient?.name || 'Unknown',
      patientDocId: form.patientDocId || '',
      service: form.service.trim(),
      amount: parseFloat(form.amount) || 0,
      date: form.date || todayISO(),
      status: 'pending',
    };
    const invId = await add('invoices', payload);
    await logAudit('create', 'invoice', invId, `Invoice ${payload.id} for ${payload.patient} — ₹${payload.amount}`);
    await logActivity('appt', 'invoice', `Invoice ${payload.id} created for ${payload.patient}`);
    await pushNotification(`New invoice ${payload.id} — ${payload.patient}`);
  }

  async function updateInvoiceStatus(docId, status) {
    await update('invoices', docId, { status });
    const inv = data.invoices.find((x) => x.docId === docId);
    if (inv) {
      await logAudit('update', 'invoice', docId, `Invoice ${inv.id} marked ${status}`);
      await logActivity('appt', 'invoice', `Invoice ${inv.id} marked ${status}`);
    }
  }

  async function deleteInvoice(docId) {
    const inv = data.invoices.find((x) => x.docId === docId);
    await remove('invoices', docId);
    if (inv) await logAudit('delete', 'invoice', docId, `Deleted invoice ${inv.id}`);
  }

  async function clearNotifications() {
    if (mode === 'rtdb') {
      await rtdb.ref(`${RTDB_ROOT}/notifications`).remove();
    } else {
      data.notifications = [];
      saveLocal();
    }
  }

  return {
    init,
    onChange,
    getState,
    getMode,
    getLastError,
    getRtdbRoot,
    setActor,
    loginUser,
    registerUser,
    addPatient,
    updatePatient,
    deletePatient,
    addAppointment,
    deleteAppointment,
    addStaff,
    toggleStaffDuty,
    deleteStaff,
    addInvoice,
    updateInvoiceStatus,
    deleteInvoice,
    clearNotifications,
    logActivity,
    pushNotification,
  };
})();
