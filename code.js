// ==========================================
// PASSWORD AKSES MASUK WEB (150805)
// ==========================================
const ACCESS_PASSWORD = '150805';
const AUTH_SESSION_KEY = 'vk_web_unlocked_session';

function isWebUnlocked() {
  return sessionStorage.getItem(AUTH_SESSION_KEY) === 'true';
}

function applyAuthGate() {
  const lockScreen = document.getElementById('auth-lock-screen');
  if (!lockScreen) return;

  if (isWebUnlocked()) {
    lockScreen.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
  } else {
    lockScreen.classList.remove('hidden');
    document.body.classList.add('overflow-hidden');
    if (isScanning) {
      stopScanner();
    }
    setTimeout(() => {
      const input = document.getElementById('access-password-input');
      if (input) input.focus();
    }, 50);
  }
}

function handleUnlockSubmit(e) {
  e.preventDefault();
  const input = document.getElementById('access-password-input');
  const errMsg = document.getElementById('auth-error-msg');
  if (!input) return;

  const entered = input.value.trim();
  if (entered === ACCESS_PASSWORD) {
    sessionStorage.setItem(AUTH_SESSION_KEY, 'true');
    input.value = '';
    if (errMsg) errMsg.classList.add('hidden');
    applyAuthGate();
  } else {
    if (errMsg) errMsg.classList.remove('hidden');
    input.select();
  }
}

function lockWebAccess() {
  sessionStorage.removeItem(AUTH_SESSION_KEY);
  const errMsg = document.getElementById('auth-error-msg');
  if (errMsg) errMsg.classList.add('hidden');
  applyAuthGate();
}

function togglePasswordVisibility() {
  const input = document.getElementById('access-password-input');
  const icon = document.getElementById('pw-eye-icon');
  if (!input) return;

  if (input.type === 'password') {
    input.type = 'text';
    if (icon) icon.setAttribute('data-lucide', 'eye-off');
  } else {
    input.type = 'password';
    if (icon) icon.setAttribute('data-lucide', 'eye');
  }
  lucide.createIcons();
}

// ==========================================
// KONFIGURASI LOGO, SHEET & GOOGLE APPS SCRIPT
// ==========================================
const LOGO_SRC = 'logo.jpeg';

// Tempelkan URL Web App (/exec) dari Google Apps Script yang terhubung ke spreadsheet Anda
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxltOGJUfjEkxD3U9zTvD4BDhZqDMwSLDc2tphpbXmR8x6salxTGPFN6gpprrvHstaf/exec';

// Nama tab sheet sesuai screenshot: "Anggota", "Presensi", "Pengaturan"
const SHEET_NAMES = {
  members: 'Anggota',
  attendance: 'Presensi',
  settings: 'Pengaturan'
};

const USE_SHEETS = APPS_SCRIPT_URL && !APPS_SCRIPT_URL.includes('PASTE_URL');

// ==========================================
// DATA AWAL PENGURUS KABINET VYAKTA KARYA
// ==========================================
const DEFAULT_MEMBERS = [
  { id: 'VK-2026-001', nim: '23010101', name: 'Ketua Umum', divisi: 'Ketua Umum' },
  { id: 'VK-2026-002', nim: '23010102', name: 'Wakil Ketua Umum', divisi: 'Wakil Ketua Umum' },
  { id: 'VK-2026-003', nim: '23010103', name: 'Sekretaris Umum', divisi: 'Sekretaris Umum' },
  { id: 'VK-2026-004', nim: '23010104', name: 'Bendahara Umum', divisi: 'Bendahara Umum' },
  { id: 'VK-2026-005', nim: '23010105', name: 'Ketua KAPM', divisi: 'Ketua KAPM' },
  { id: 'VK-2026-006', nim: '23010106', name: 'Anggota KAPM', divisi: 'Anggota KAPM' },
  { id: 'VK-2026-007', nim: '23010107', name: 'Ketua KPSDM', divisi: 'Ketua KPSDM' },
  { id: 'VK-2026-008', nim: '23010108', name: 'Anggota KPSDM', divisi: 'Anggota KPSDM' },
  { id: 'VK-2026-009', nim: '23010109', name: 'Ketua Medinfo', divisi: 'Ketua Medinfo' },
  { id: 'VK-2026-010', nim: '23010110', name: 'Anggota Medinfo', divisi: 'Anggota Medinfo' }
];

let members = JSON.parse(localStorage.getItem('vk_members_v2')) || DEFAULT_MEMBERS;
let attendanceLogs = JSON.parse(localStorage.getItem('vk_attendance_v2')) || {};
let eventSettings = JSON.parse(localStorage.getItem('vk_event_settings_v2')) || {
  name: 'Rapat Pleno Kabinet Vyakta Karya',
  lateTime: '09:00'
};

let html5QrCode = null;
let isScanning = false;
let lastScannedCode = '';
let lastScannedTime = 0;

function saveLocalData() {
  localStorage.setItem('vk_members_v2', JSON.stringify(members));
  localStorage.setItem('vk_attendance_v2', JSON.stringify(attendanceLogs));
  localStorage.setItem('vk_event_settings_v2', JSON.stringify(eventSettings));
}

// ==========================================
// HELPER KOMUNIKASI FETCH KE APPS SCRIPT
// ==========================================
async function apiGet() {
  const url = new URL(APPS_SCRIPT_URL);
  url.searchParams.set('sheetAnggota', SHEET_NAMES.members);
  url.searchParams.set('sheetPresensi', SHEET_NAMES.attendance);
  url.searchParams.set('sheetPengaturan', SHEET_NAMES.settings);

  const response = await fetch(url.toString(), { method: 'GET', redirect: 'follow' });
  const json = await response.json();
  if (json.status !== 'ok') throw new Error(json.message || 'Gagal memuat data');
  return json.data;
}

async function apiPost(payload) {
  const bodyPayload = {
    ...payload,
    sheets: SHEET_NAMES
  };

  const response = await fetch(APPS_SCRIPT_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(bodyPayload)
  });
  const json = await response.json();
  if (json.status !== 'ok') throw new Error(json.message || 'Gagal memproses permintaan');
  return json.result;
}

// ==========================================
// INISIALISASI APLIKASI
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  lucide.createIcons();
  updateClock();
  setInterval(updateClock, 1000);

  eventSettings.lateTime = formatTime(eventSettings.lateTime);
  document.getElementById('input-event-name').value = eventSettings.name;
  document.getElementById('input-late-time').value = eventSettings.lateTime;
  updateEventDisplay();

  renderQuickSimList();
  renderMemberCards();
  renderAttendanceTable();

  if (USE_SHEETS) {
    syncFromSheets();
  }
});

function formatLogTime(time) {
  if (time === null || time === undefined || time === '') return '-';
  if (time instanceof Date && !Number.isNaN(time.getTime())) {
    return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}:${String(time.getSeconds()).padStart(2, '0')}`;
  }
  const str = String(time).trim();
  const hmsMatch = str.match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
  if (hmsMatch) {
    return `${hmsMatch[1].padStart(2, '0')}:${hmsMatch[2]}:${hmsMatch[3]}`;
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return `${String(parsed.getHours()).padStart(2, '0')}:${String(parsed.getMinutes()).padStart(2, '0')}:${String(parsed.getSeconds()).padStart(2, '0')}`;
  }
  return str;
}

async function syncFromSheets() {
  if (!USE_SHEETS) {
    renderQuickSimList();
    renderMemberCards();
    renderAttendanceTable();
    alert('Mode Penyimpanan Lokal aktif. Isi APPS_SCRIPT_URL di code.js untuk menyinkronkan ke sheet Anggota, Presensi, dan Pengaturan.');
    return;
  }

  const eventDisplay = document.getElementById('display-event-name');
  if (eventDisplay) eventDisplay.textContent = 'Menyinkronkan data dari Google Sheets...';

  try {
    const data = await apiGet();
    if (Array.isArray(data.members) && data.members.length > 0) {
      members = data.members;
    }

    const rawLogs = data.attendanceLogs || {};
    const normalizedLogs = {};
    Object.keys(rawLogs).forEach(key => {
      const entry = rawLogs[key] || {};
      normalizedLogs[key] = {
        ...entry,
        time: formatLogTime(entry.time)
      };
    });
    attendanceLogs = normalizedLogs;

    if (data.eventSettings) {
      eventSettings = {
        name: data.eventSettings.name || eventSettings.name,
        lateTime: formatTime(data.eventSettings.lateTime || eventSettings.lateTime)
      };
    }
    saveLocalData();

    document.getElementById('input-event-name').value = eventSettings.name;
    eventSettings.lateTime = formatTime(eventSettings.lateTime);
    document.getElementById('input-late-time').value = eventSettings.lateTime;
    updateEventDisplay();

    renderQuickSimList();
    renderMemberCards();
    renderAttendanceTable();
  } catch (err) {
    console.error(err);
    updateEventDisplay();
    alert('Gagal menyinkronkan ke Google Sheets: ' + err.message);
  }
}

// ==========================================
// JAM REAL-TIME & NAVIGASI TAB
// ==========================================

// Normalisasi nilai waktu dari input, localStorage, atau Google Sheets
// agar selalu menjadi format HH:mm.
function formatTime(time) {
  if (time === null || time === undefined || time === '') return '09:00';

  // Jika berupa objek Date, ambil jam lokal perangkat.
  if (time instanceof Date && !Number.isNaN(time.getTime())) {
    return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;
  }

  const value = String(time).trim();

  // Sudah berupa HH:mm atau HH:mm:ss.
  const directMatch = value.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (directMatch) {
    return `${directMatch[1].padStart(2, '0')}:${directMatch[2]}`;
  }

  // Nilai tanggal/waktu dari Google Sheets (misalnya tanggal 30-12-1899).
  // Parsing Date membuat jam disesuaikan dengan zona waktu lokal perangkat.
  const parsedDate = new Date(value);
  if (!Number.isNaN(parsedDate.getTime())) {
    return `${String(parsedDate.getHours()).padStart(2, '0')}:${String(parsedDate.getMinutes()).padStart(2, '0')}`;
  }

  // Cadangan untuk teks yang memuat jam di dalam keterangan tanggal.
  const embeddedMatch = value.match(/(?:T|\s)(\d{1,2}):(\d{2})(?::\d{2})?/);
  if (embeddedMatch) {
    return `${embeddedMatch[1].padStart(2, '0')}:${embeddedMatch[2]}`;
  }

  console.warn('Format waktu tidak dikenali:', time);
  return '09:00';
}

function updateClock() {
  const now = new Date();
  const timeStr = now.toLocaleTimeString('id-ID', { hour12: false });
  const dateStr = now.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  document.getElementById('live-time').textContent = timeStr;
  document.getElementById('live-date').textContent = dateStr;
}

function switchTab(tabName) {
  document.querySelectorAll('.tab-view').forEach(el => el.classList.add('hidden'));
  document.getElementById(`view-${tabName}`).classList.remove('hidden');

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.remove('tab-active');
    btn.classList.add('text-stone-200', 'hover:bg-white/10');
  });
  const activeBtn = document.getElementById(`tab-${tabName}`);
  activeBtn.classList.add('tab-active');
  activeBtn.classList.remove('text-stone-200', 'hover:bg-white/10');

  if (tabName !== 'scan' && isScanning) {
    stopScanner();
  }
  if (tabName === 'rekap') {
    renderAttendanceTable();
  }
}

// ==========================================
// AUDIO BEEP FEEDBACK (WEB AUDIO API)
// ==========================================
function playBeep(type = 'success') {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } else if (type === 'warning') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, ctx.currentTime);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    }
  } catch (e) {}
}

// ==========================================
// LOGIKA PEMINDAI QR (SCANNER)
// ==========================================
function toggleScanner() {
  if (isScanning) {
    stopScanner();
  } else {
    startScanner();
  }
}

function startScanner() {
  const placeholder = document.getElementById('camera-placeholder');
  const btnText = document.getElementById('cam-btn-text');
  const btn = document.getElementById('btn-toggle-cam');

  placeholder.classList.add('hidden');
  html5QrCode = new Html5Qrcode("reader");

  const qrboxSize = Math.min(240, Math.floor(window.innerWidth * 0.6));

  html5QrCode.start(
    { facingMode: "environment" },
    { fps: 10, qrbox: { width: qrboxSize, height: qrboxSize } },
    (decodedText) => {
      const now = Date.now();
      if (decodedText === lastScannedCode && (now - lastScannedTime) < 3500) {
        return;
      }
      lastScannedCode = decodedText;
      lastScannedTime = now;
      processAttendance(decodedText.trim());
    },
    () => {}
  ).then(() => {
    isScanning = true;
    btnText.textContent = "Matikan Kamera";
    btn.classList.replace('bg-[#3b2818]', 'bg-rose-600');
    btn.classList.replace('hover:bg-[#2b1d12]', 'hover:bg-rose-700');
  }).catch(() => {
    placeholder.classList.remove('hidden');
    alert("Gagal mengakses kamera. Pastikan izin kamera diizinkan pada browser.");
  });
}

function stopScanner() {
  if (html5QrCode && isScanning) {
    html5QrCode.stop().then(() => {
      html5QrCode.clear();
      isScanning = false;
      document.getElementById('camera-placeholder').classList.remove('hidden');
      const btn = document.getElementById('btn-toggle-cam');
      document.getElementById('cam-btn-text').textContent = "Mulai Kamera";
      btn.classList.replace('bg-rose-600', 'bg-[#3b2818]');
      btn.classList.replace('hover:bg-rose-700', 'hover:bg-[#2b1d12]');
    });
  }
}

function handleManualSubmit(e) {
  e.preventDefault();
  const input = document.getElementById('manual-code-input');
  const code = input.value.trim();
  if (!code) return;
  processAttendance(code);
  input.value = '';
}

async function processAttendance(code) {
  if (USE_SHEETS) {
    showScanFeedback('loading', 'Mencatat Presensi...', `Menyimpan ke sheet "${SHEET_NAMES.attendance}"...`);
    try {
      const res = await apiPost({ action: 'recordAttendance', code: code });
      playBeep(res.status);
      showScanFeedback(res.status, res.title, res.subtitle);

      if (res.status === 'success' && res.memberId) {
        attendanceLogs[res.memberId] = {
          ...res.log,
          time: formatLogTime(res.log?.time)
        };
        saveLocalData();
        renderQuickSimList();
        renderAttendanceTable();
      }
    } catch (err) {
      playBeep('error');
      showScanFeedback('error', 'Gagal Terhubung ke Sheet', err.message);
    }
    return;
  }

  // Mode Lokal (localStorage)
  const member = members.find(m => m.id.toLowerCase() === code.toLowerCase() || m.nim.toLowerCase() === code.toLowerCase());

  if (!member) {
    playBeep('error');
    showScanFeedback('error', 'Kode QR Tidak Dikenali', `Kode "${code}" tidak terdaftar di sheet Anggota.`);
    return;
  }

  if (attendanceLogs[member.id]) {
    playBeep('warning');
    const existing = attendanceLogs[member.id];
    showScanFeedback(
      'warning',
      `${member.name} Sudah Absen!`,
      `Tercatat hadir pukul ${existing.time} WIB (${existing.status}).`
    );
    return;
  }

  const now = new Date();

  const currentHours = String(now.getHours()).padStart(2, '0');
  const currentMinutes = String(now.getMinutes()).padStart(2, '0');
  const currentSeconds = String(now.getSeconds()).padStart(2, '0');

  const timeFormatted = `${currentHours}:${currentMinutes}:${currentSeconds}`;
  const timeCompare = `${currentHours}:${currentMinutes}`;

  // Batas waktu absensi
  const lateTime = formatTime(eventSettings.lateTime);

  // Penentuan status absensi
  const status = timeCompare <= lateTime
    ? 'Tepat Waktu'
    : 'Terlambat';

  attendanceLogs[member.id] = {
    time: timeFormatted,
    status: status,
    date: now.toLocaleDateString('id-ID')
  };

  saveLocalData();
  playBeep('success');
  showScanFeedback(
    'success',
    `Berhasil: ${member.name}`,
    `${member.divisi} • Pukul ${timeFormatted} WIB (${status})`
  );
  renderQuickSimList();
  renderAttendanceTable();
}

function showScanFeedback(type, title, subtitle) {
  const card = document.getElementById('scan-feedback-card');
  const content = document.getElementById('scan-feedback-content');

  let iconName = 'check-circle-2';
  let colors = 'bg-emerald-100 text-emerald-600';
  let borderClass = 'border-emerald-400 bg-emerald-50/40';

  if (type === 'warning') {
    iconName = 'alert-triangle';
    colors = 'bg-amber-100 text-amber-600';
    borderClass = 'border-amber-400 bg-amber-50/40';
  } else if (type === 'error') {
    iconName = 'x-circle';
    colors = 'bg-rose-100 text-rose-600';
    borderClass = 'border-rose-400 bg-rose-50/40';
  } else if (type === 'loading') {
    iconName = 'loader-2';
    colors = 'bg-amber-100 text-[#3b2818] animate-spin';
    borderClass = 'border-amber-300 bg-amber-50/30';
  }

  card.className = `rounded-2xl p-4 sm:p-5 shadow-sm border-2 transition-all ${borderClass}`;
  content.innerHTML = `
    <div class="w-11 h-11 sm:w-12 sm:h-12 rounded-xl ${colors} flex items-center justify-center shrink-0">
      <i data-lucide="${iconName}" class="w-6 h-6"></i>
    </div>
    <div class="min-w-0">
      <p class="text-sm font-bold text-stone-900 break-words">${title}</p>
      <p class="text-xs text-stone-600 mt-0.5 break-words">${subtitle}</p>
    </div>
  `;
  lucide.createIcons();
}

function renderQuickSimList() {
  const container = document.getElementById('quick-sim-list');
  container.innerHTML = members.map(m => {
    const isPresent = !!attendanceLogs[m.id];
    const logTimeStr = isPresent ? formatLogTime(attendanceLogs[m.id].time).slice(0, 5) : '';
    return `
      <button onclick="processAttendance('${m.id}')" class="w-full text-left px-3 py-2.5 rounded-xl border ${isPresent ? 'bg-emerald-50/60 border-emerald-200' : 'bg-stone-50 hover:bg-amber-50/70 border-stone-200 hover:border-amber-300'} flex items-center justify-between gap-2 transition group">
        <div class="min-w-0">
          <div class="text-xs font-bold text-stone-800 group-hover:text-[#3b2818] truncate">${m.name}</div>
          <div class="text-[11px] text-stone-500 truncate">${m.divisi} • ${m.id}</div>
        </div>
        ${isPresent
          ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 shrink-0">Hadir (${logTimeStr})</span>`
          : `<span class="text-[11px] font-semibold text-[#3b2818] flex items-center gap-1 shrink-0">Scan <i data-lucide="arrow-right" class="w-3 h-3"></i></span>`
        }
      </button>
    `;
  }).join('');
  lucide.createIcons();
}

// ==========================================
// MANAJEMEN ANGGOTA & GENERATOR KARTU QR
// ==========================================
async function addMember(e) {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  const originalText = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = 'Menyimpan...';

  const name = document.getElementById('member-name').value.trim();
  const nim = document.getElementById('member-nim').value.trim();
  const divisi = document.getElementById('member-divisi').value;

  try {
    let newMember;
    if (USE_SHEETS) {
      newMember = await apiPost({ action: 'addNewMember', name, nim, divisi });
    } else {
      const newId = `VK-2026-${String(members.length + 1).padStart(3, '0')}`;
      newMember = { id: newId, nim, name, divisi };
    }
    members.push(newMember);
    saveLocalData();

    document.getElementById('member-name').value = '';
    document.getElementById('member-nim').value = '';

    renderMemberCards();
    renderQuickSimList();
    renderAttendanceTable();
  } catch (err) {
    alert('Gagal menambah anggota: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalText;
    lucide.createIcons();
  }
}

async function deleteMember(id) {
  if (!confirm('Hapus anggota ini dari sheet Anggota?')) return;
  try {
    if (USE_SHEETS) {
      await apiPost({ action: 'removeMember', memberId: id });
    }
    members = members.filter(m => m.id !== id);
    delete attendanceLogs[id];
    saveLocalData();
    renderMemberCards();
    renderQuickSimList();
    renderAttendanceTable();
  } catch (err) {
    alert('Gagal menghapus anggota: ' + err.message);
  }
}

function renderMemberCards() {
  const grid = document.getElement
