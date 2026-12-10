// ==========================================
// KONFIGURASI URL WEB APP GOOGLE APPS SCRIPT
// ==========================================
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxltOGJUfjEkxD3U9zTvD4BDhZqDMwSLDc2tphpbXmR8x6salxTGPFN6gpprrvHstaf/exec';

// ==========================================
// STATE MANAGEMENT
// ==========================================
let members = [];
let attendanceLogs = {};
let eventSettings = {
  name: 'Rapat Pleno Kabinet Vyakta Karya',
  location: 'Sekretariat HIMA / Ruang Rapat',
  lateTime: '09:00'
};

let html5QrCode = null;
let isScanning = false;
let lastScannedCode = '';
let lastScannedTime = 0;

// ==========================================
// HELPER KOMUNIKASI FETCH KE APPS SCRIPT
// ==========================================
async function apiGet() {
  if (!APPS_SCRIPT_URL || APPS_SCRIPT_URL.includes('PASTE_URL')) {
    throw new Error('URL Google Apps Script belum diisi di file code.js!');
  }
  const response = await fetch(APPS_SCRIPT_URL, {
    method: 'GET',
    redirect: 'follow'
  });
  const json = await response.json();
  if (json.status !== 'ok') throw new Error(json.message || 'Gagal memuat data');
  return json.data;
}

async function apiPost(payload) {
  if (!APPS_SCRIPT_URL || APPS_SCRIPT_URL.includes('PASTE_URL')) {
    throw new Error('URL Google Apps Script belum diisi di file code.js!');
  }
  const response = await fetch(APPS_SCRIPT_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8'
    },
    body: JSON.stringify(payload)
  });
  const json = await response.json();
  if (json.status !== 'ok') throw new Error(json.message || 'Gagal memproses permintaan');
  return json.result;
}

// ==========================================
// INISIALISASI APLIKASI & SINKRONISASI
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  lucide.createIcons();
  updateClock();
  setInterval(updateClock, 1000);
  syncFromSheets();
});

async function syncFromSheets() {
  const eventDisplay = document.getElementById('display-event-name');
  if (eventDisplay) eventDisplay.textContent = 'Menyinkronkan data dari Google Sheets...';

  try {
    const data = await apiGet();
    members = data.members || [];
    attendanceLogs = data.attendanceLogs || {};
    eventSettings = {
      ...eventSettings,
      ...(data.eventSettings || {})
    };

    document.getElementById('input-event-name').value = eventSettings.name || '';
    document.getElementById('input-event-location').value = eventSettings.location || '';
    document.getElementById('input-late-time').value = eventSettings.lateTime || '09:00';
    updateEventDisplay();

    renderQuickSimList();
    renderMemberCards();
    renderAttendanceTable();
  } catch (err) {
    console.error(err);
    updateEventDisplay();
    alert('Gagal terhubung ke Google Sheets: ' + err.message);
  }
}

// ==========================================
// JAM REAL-TIME & NAVIGASI TAB
// ==========================================
function updateClock() {
  const now = new Date();
  const timeStr = now.toLocaleTimeString('id-ID', { hour12: false });
  const dateStr = now.toLocaleDateString('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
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
    btn.classList.add('text-slate-300', 'hover:bg-white/10');
  });
  const activeBtn = document.getElementById(`tab-${tabName}`);
  activeBtn.classList.add('tab-active');
  activeBtn.classList.remove('text-slate-300', 'hover:bg-white/10');

  if (tabName !== 'scan' && isScanning) {
    stopScanner();
  }
  if (tabName === 'rekap') {
    renderAttendanceTable();
  }
  if (tabName === 'kartu') {
    renderMemberCards();
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ==========================================
// AUDIO BEEP FEEDBACK (WEB AUDIO API)
// ==========================================
function playBeep(type = 'success') {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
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
  if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    alert('Akses kamera di HP memerlukan koneksi HTTPS (atau localhost). Gunakan input manual atau simulasi jika membuka lewat HTTP.');
    return;
  }

  const placeholder = document.getElementById('camera-placeholder');
  const btnText = document.getElementById('cam-btn-text');
  const btn = document.getElementById('btn-toggle-cam');

  placeholder.classList.add('hidden');
  if (!html5QrCode) {
    html5QrCode = new Html5Qrcode("reader");
  }

  const scanBoxSize = Math.min(240, Math.max(180, Math.floor(window.innerWidth * 0.55)));

  html5QrCode.start(
    { facingMode: { ideal: "environment" } },
    {
      fps: 10,
      qrbox: { width: scanBoxSize, height: scanBoxSize },
      aspectRatio: 1.0,
      useBarCodeDetectorIfSupported: true
    },
    (decodedText) => {
      const now = Date.now();
      if (decodedText === lastScannedCode && (now - lastScannedTime) < 3500) {
        return;
      }
      lastScannedCode = decodedText;
      lastScannedTime = now;
      if (navigator.vibrate) navigator.vibrate(120);
      processAttendance(decodedText.trim());
    },
    () => {}
  ).then(() => {
    isScanning = true;
    btnText.textContent = "Matikan Kamera";
    btn.classList.replace('bg-indigo-600', 'bg-rose-600');
    btn.classList.replace('hover:bg-indigo-700', 'hover:bg-rose-700');
  }).catch((err) => {
    console.error(err);
    placeholder.classList.remove('hidden');
    alert("Gagal mengakses kamera HP. Pastikan izin kamera diizinkan pada pengaturan browser (Chrome/Safari) dan aplikasi lain tidak sedang memakai kamera.");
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
      btn.classList.replace('bg-rose-600', 'bg-indigo-600');
      btn.classList.replace('hover:bg-rose-700', 'hover:bg-indigo-700');
    }).catch(() => {
      isScanning = false;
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
  showScanFeedback('loading', 'Mencatat Presensi...', `Mengirim kode "${code}" ke Google Sheets...`);

  try {
    const res = await apiPost({ action: 'recordAttendance', code: code });
    playBeep(res.status);
    showScanFeedback(res.status, res.title, res.subtitle);

    if (res.status === 'success' && res.memberId) {
      attendanceLogs[res.memberId] = res.log;
      renderQuickSimList();
      renderAttendanceTable();
    }
  } catch (err) {
    playBeep('error');
    showScanFeedback('error', 'Gagal Terhubung ke Server', err.message);
  }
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
    colors = 'bg-indigo-100 text-indigo-600 animate-spin';
    borderClass = 'border-indigo-300 bg-indigo-50/30';
  }

  card.className = `rounded-2xl p-4 sm:p-5 shadow-sm border-2 transition-all ${borderClass}`;
  content.innerHTML = `
    <div class="w-11 h-11 sm:w-12 sm:h-12 rounded-xl ${colors} flex items-center justify-center shrink-0">
      <i data-lucide="${iconName}" class="w-5 h-5 sm:w-6 sm:h-6"></i>
    </div>
    <div class="min-w-0">
      <p class="text-sm font-bold text-slate-900 break-words">${title}</p>
      <p class="text-xs text-slate-600 mt-0.5 break-words">${subtitle}</p>
    </div>
  `;
  lucide.createIcons();
}

function renderQuickSimList() {
  const container = document.getElementById('quick-sim-list');
  container.innerHTML = members.map(m => {
    const isPresent = !!attendanceLogs[m.id];
    return `
      <button onclick="processAttendance('${m.id}')" class="w-full text-left px-3 py-2.5 rounded-xl border min-h-[46px] ${isPresent ? 'bg-emerald-50/60 border-emerald-200' : 'bg-slate-50 hover:bg-indigo-50 border-slate-200 hover:border-indigo-300'} flex items-center justify-between gap-2 transition group">
        <div class="min-w-0">
          <div class="text-xs font-bold text-slate-800 group-hover:text-indigo-700 truncate">${m.name}</div>
          <div class="text-[11px] text-slate-500 truncate">${m.divisi} • ${m.id}</div>
        </div>
        ${isPresent
          ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 shrink-0">Hadir (${attendanceLogs[m.id].time.slice(0,5)})</span>`
          : `<span class="text-[11px] font-semibold text-indigo-600 flex items-center gap-1 shrink-0">Scan <i data-lucide="arrow-right" class="w-3 h-3"></i></span>`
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
    const newMember = await apiPost({
      action: 'addNewMember',
      name: name,
      nim: nim,
      divisi: divisi
    });
    members.push(newMember);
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
  if (!confirm('Hapus anggota ini dari Google Sheets?')) return;
  try {
    await apiPost({ action: 'removeMember', memberId: id });
    members = members.filter(m => m.id !== id);
    delete attendanceLogs[id];
    renderMemberCards();
    renderQuickSimList();
    renderAttendanceTable();
  } catch (err) {
    alert('Gagal menghapus anggota: ' + err.message);
  }
}

function renderMemberCards() {
  const grid = document.getElementById('member-cards-grid');
  const keyword = document.getElementById('search-card-input').value.toLowerCase();

  const filtered = members.filter(m =>
    m.name.toLowerCase().includes(keyword) ||
    m.divisi.toLowerCase().includes(keyword) ||
    m.nim.toLowerCase().includes(keyword)
  );

  grid.innerHTML = filtered.map(m => `
    <div class="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden flex flex-col justify-between">
      <div class="bg-gradient-to-r from-slate-900 to-indigo-950 px-4 py-3 text-white flex items-center justify-between">
        <div class="flex items-center gap-2">
          <span class="w-6 h-6 rounded-md bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center justify-center">VK</span>
          <span class="text-xs font-bold tracking-wide">HIMA VYAKTA KARYA</span>
        </div>
        <button onclick="deleteMember('${m.id}')" title="Hapus Anggota" class="p-1.5 text-slate-400 hover:text-rose-400 transition">
          <i data-lucide="trash-2" class="w-4 h-4"></i>
        </button>
      </div>

      <div class="p-3.5 sm:p-4 flex items-center gap-3 sm:gap-4">
        <div id="qr-${m.id}" class="p-2 bg-white border border-slate-200 rounded-xl shrink-0"></div>
        <div class="min-w-0 flex-1">
          <span class="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 mb-1">
            ${m.divisi}
          </span>
          <h4 class="font-bold text-slate-900 text-sm break-words">${m.name}</h4>
          <p class="text-xs text-slate-500 mt-0.5">NIM: ${m.nim}</p>
          <p class="text-[11px] font-mono text-slate-400 mt-0.5 truncate">${m.id}</p>
        </div>
      </div>

      <div class="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex justify-end">
        <button onclick="downloadMemberCard('${m.id}')" class="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1.5 py-1">
          <i data-lucide="download" class="w-3.5 h-3.5"></i>
          Unduh Kartu PNG
        </button>
      </div>
    </div>
  `).join('');

  filtered.forEach(m => {
    const qrContainer = document.getElementById(`qr-${m.id}`);
    if (qrContainer) {
      qrContainer.innerHTML = '';
      new QRCode(qrContainer, {
        text: m.id,
        width: 80,
        height: 80,
        colorDark: "#0f172a",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.H
      });
    }
  });

  lucide.createIcons();
}

function downloadMemberCard(memberId) {
  const member = members.find(m => m.id === memberId);
  const qrSource = document.querySelector(`#qr-${memberId} canvas`) || document.querySelector(`#qr-${memberId} img`);
  if (!member || !qrSource) return;

  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 340;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvas.width, 75);

  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.roundRect(24, 18, 40, 40, 8);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('VK', 32, 44);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('HIMA VYAKTA KARYA', 78, 40);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '13px sans-serif';
  ctx.fillText('KARTU PRESENSI DIGITAL ANGGOTA', 78, 58);

  ctx.drawImage(qrSource, 32, 105, 190, 190);

  ctx.fillStyle = '#4f46e5';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(member.divisi.toUpperCase(), 250, 135);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(member.name, 250, 175);

  ctx.fillStyle = '#475569';
  ctx.font = '18px sans-serif';
  ctx.fillText(`NIM : ${member.nim}`, 250, 215);
  ctx.fillText(`ID    : ${member.id}`, 250, 245);

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, canvas.width, canvas.height);

  const link = document.createElement('a');
  link.download = `Kartu_QR_${member.name.replace(/\s+/g, '_')}.png`;
  link.href = canvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// ==========================================
// REKAP ABSENSI, PENGATURAN & EXPORT CSV
// ==========================================
async function saveEventSettings(e) {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  btn.textContent = 'Menyimpan...';

  const newName = document.getElementById('input-event-name').value.trim();
  const newLocation = document.getElementById('input-event-location').value.trim();
  const newLateTime = document.getElementById('input-late-time').value;

  try {
    const updated = await apiPost({
      action: 'updateSettings',
      eventName: newName,
      eventLocation: newLocation,
      lateTime: newLateTime
    });
    eventSettings = {
      name: updated?.name || newName,
      location: updated?.location || newLocation,
      lateTime: updated?.lateTime || newLateTime
    };
    updateEventDisplay();
    alert('Pengaturan agenda & lokasi presensi berhasil disimpan ke Google Sheets!');
  } catch (err) {
    alert('Gagal menyimpan pengaturan: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Simpan Pengaturan';
  }
}

function updateEventDisplay() {
  document.getElementById('display-event-name').textContent = eventSettings.name || 'Agenda Belum Diatur';
  document.getElementById('display-event-location').textContent = eventSettings.location || 'Lokasi Belum Diatur';
  document.getElementById('display-late-time').textContent = eventSettings.lateTime || '09:00';
  lucide.createIcons();
}

function renderAttendanceTable() {
  const tbody = document.getElementById('attendance-table-body');
  const filterDiv = document.getElementById('filter-divisi').value;

  let ontimeCount = 0;
  let lateCount = 0;
  let absentCount = 0;

  members.forEach(m => {
    const log = attendanceLogs[m.id];
    if (!log) absentCount++;
    else if (log.status === 'Tepat Waktu') ontimeCount++;
    else lateCount++;
  });

  document.getElementById('stat-total').textContent = members.length;
  document.getElementById('stat-ontime').textContent = ontimeCount;
  document.getElementById('stat-late').textContent = lateCount;
  document.getElementById('stat-absent').textContent = absentCount;

  const filtered = filterDiv === 'ALL' ? members : members.filter(m => m.divisi === filterDiv);

  tbody.innerHTML = filtered.map(m => {
    const log = attendanceLogs[m.id];
    let statusBadge = `<span class="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">Belum Hadir</span>`;
    if (log) {
      statusBadge = log.status === 'Tepat Waktu'
        ? `<span class="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">Tepat Waktu</span>`
        : `<span class="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">Terlambat</span>`;
    }

    return `
      <tr class="hover:bg-slate-50/80 transition">
        <td class="py-3 px-4">
          <div class="font-mono text-xs font-bold text-slate-800">${m.id}</div>
          <div class="text-[11px] text-slate-500">${m.nim}</div>
        </td>
        <td class="py-3 px-4 font-semibold text-slate-900">${m.name}</td>
        <td class="py-3 px-4 text-xs text-slate-600">${m.divisi}</td>
        <td class="py-3 px-4 font-mono text-xs text-slate-700">${log ? log.time + ' WIB' : '-'}</td>
        <td class="py-3 px-4">${statusBadge}</td>
        <td class="py-3 px-4 text-right">
          ${!log
            ? `<button onclick="processAttendance('${m.id}')" class="text-xs font-semibold text-indigo-600 hover:underline py-1 px-1">Tandai Hadir</button>`
            : `<button onclick="removeSingleAttendance('${m.id}')" class="text-xs font-semibold text-rose-500 hover:underline py-1 px-1">Batalkan</button>`
          }
        </td>
      </tr>
    `;
  }).join('');
}

async function removeSingleAttendance(memberId) {
  try {
    await apiPost({ action: 'removeSingleLog', memberId: memberId });
    delete attendanceLogs[memberId];
    renderAttendanceTable();
    renderQuickSimList();
  } catch (err) {
    alert('Gagal membatalkan kehadiran: ' + err.message);
  }
}

async function resetAttendance() {
  if (!confirm('Hapus semua data kehadiran di Google Sheets untuk kegiatan baru?')) return;
  try {
    await apiPost({ action: 'clearAllAttendance' });
    attendanceLogs = {};
    renderAttendanceTable();
    renderQuickSimList();
  } catch (err) {
    alert('Gagal mereset presensi: ' + err.message);
  }
}

function exportToCSV() {
  const rows = [
    ['Agenda Kegiatan', `"${eventSettings.name}"`],
    ['Lokasi Acara', `"${eventSettings.location || '-'}"`],
    ['Batas Tepat Waktu', eventSettings.lateTime + ' WIB'],
    [],
    ['ID Anggota', 'NIM', 'Nama Lengkap', 'Divisi', 'Tanggal', 'Waktu Scan', 'Status Kehadiran']
  ];

  members.forEach(m => {
    const log = attendanceLogs[m.id];
    rows.push([
      m.id,
      m.nim,
      `"${m.name}"`,
      `"${m.divisi}"`,
      log ? log.date : '-',
      log ? log.time : '-',
      log ? log.status : 'Belum Hadir'
    ]);
  });

  const csvContent = "data:text/csv;charset=utf-8," + rows.map(e => e.join(",")).join("\n");
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  const safeEventName = eventSettings.name.replace(/[^a-z0-9]/gi, '_').toLowerCase();
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `Presensi_HIMA_VK_${safeEventName}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
```[cite: 3]

Kalau ada bagian yang masih kurang atau ingin disesuaikan lagi, silakan beri tahu!
