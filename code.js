const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxltOGJUfjEkxD3U9zTvD4BDhZqDMwSLDc2tphpbXmR8x6salxTGPFN6gpprrvHstaf/exec';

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

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

async function parseJsonResponse(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch (_) {
    throw new Error('Respons server bukan JSON valid. Periksa izin akses Web App (Anyone).');
  }
}

async function apiGet() {
  if (!APPS_SCRIPT_URL || APPS_SCRIPT_URL.includes('PASTE_URL')) {
    throw new Error('URL Google Apps Script belum diisi.');
  }
  const response = await fetch(APPS_SCRIPT_URL, {
    method: 'GET',
    redirect: 'follow'
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} saat mengambil data.`);
  }
  const json = await parseJsonResponse(response);
  if (json.status !== 'ok') {
    throw new Error(json.message || 'Gagal memuat data.');
  }
  return json.data || {};
}

async function apiPost(payload) {
  if (!APPS_SCRIPT_URL || APPS_SCRIPT_URL.includes('PASTE_URL')) {
    throw new Error('URL Google Apps Script belum diisi.');
  }
  const response = await fetch(APPS_SCRIPT_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8'
    },
    body: JSON.stringify(payload)
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} saat mengirim data.`);
  }
  const json = await parseJsonResponse(response);
  if (json.status !== 'ok') {
    throw new Error(json.message || 'Gagal memproses permintaan.');
  }
  return json.result;
}

document.addEventListener('DOMContentLoaded', () => {
  refreshIcons();
  updateClock();
  setInterval(updateClock, 1000);
  syncFromSheets();
});

async function syncFromSheets() {
  const eventDisplay = document.getElementById('display-event-name');
  if (eventDisplay) {
    eventDisplay.textContent = 'Menyinkronkan data dari Google Sheets...';
  }

  try {
    const data = await apiGet();
    members = Array.isArray(data.members) ? data.members : [];
    attendanceLogs = data.attendanceLogs && typeof data.attendanceLogs === 'object' ? data.attendanceLogs : {};
    eventSettings = {
      ...eventSettings,
      ...(data.eventSettings || {})
    };

    const nameInput = document.getElementById('input-event-name');
    const locInput = document.getElementById('input-event-location');
    const timeInput = document.getElementById('input-late-time');

    if (nameInput) nameInput.value = eventSettings.name || '';
    if (locInput) locInput.value = eventSettings.location || '';
    if (timeInput) timeInput.value = eventSettings.lateTime || '09:00';

    updateEventDisplay();
    renderQuickSimList();
    renderMemberCards();
    renderAttendanceTable();
  } catch (err) {
    console.error(err);
    updateEventDisplay();
    renderQuickSimList();
    renderMemberCards();
    renderAttendanceTable();
    alert('Gagal terhubung ke Google Sheets: ' + err.message);
  }
}

function updateClock() {
  const now = new Date();
  const timeEl = document.getElementById('live-time');
  const dateEl = document.getElementById('live-date');

  if (timeEl) {
    timeEl.textContent = now.toLocaleTimeString('id-ID', { hour12: false });
  }
  if (dateEl) {
    dateEl.textContent = now.toLocaleDateString('id-ID', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  }
}

function switchTab(tabName) {
  document.querySelectorAll('.tab-view').forEach(el => el.classList.add('hidden'));
  const targetView = document.getElementById(`view-${tabName}`);
  if (targetView) targetView.classList.remove('hidden');

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.remove('tab-active');
    btn.classList.add('text-slate-300', 'hover:bg-white/10');
  });

  const activeBtn = document.getElementById(`tab-${tabName}`);
  if (activeBtn) {
    activeBtn.classList.add('tab-active');
    activeBtn.classList.remove('text-slate-300', 'hover:bg-white/10');
  }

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

function playBeep(type = 'success') {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume();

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
  } catch (_) {}
}

function toggleScanner() {
  if (isScanning) {
    stopScanner();
  } else {
    startScanner();
  }
}

function setCameraButtonState(active) {
  const btnText = document.getElementById('cam-btn-text');
  const btn = document.getElementById('btn-toggle-cam');
  const placeholder = document.getElementById('camera-placeholder');

  if (placeholder) {
    placeholder.classList.toggle('hidden', active);
  }
  if (!btn || !btnText) return;

  if (active) {
    btnText.textContent = 'Matikan Kamera';
    btn.classList.remove('bg-indigo-600', 'hover:bg-indigo-700');
    btn.classList.add('bg-rose-600', 'hover:bg-rose-700');
  } else {
    btnText.textContent = 'Mulai Kamera';
    btn.classList.remove('bg-rose-600', 'hover:bg-rose-700');
    btn.classList.add('bg-indigo-600', 'hover:bg-indigo-700');
  }
}

async function startScanner() {
  if (!window.Html5Qrcode) {
    alert('Library pemindai QR belum termuat. Periksa koneksi internet Anda.');
    return;
  }
  if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    alert('Akses kamera di HP memerlukan koneksi HTTPS.');
    return;
  }

  setCameraButtonState(true);
  html5QrCode = new Html5Qrcode('reader');
  const scanBoxSize = Math.min(240, Math.max(180, Math.floor(window.innerWidth * 0.55)));

  try {
    await html5QrCode.start(
      { facingMode: { ideal: 'environment' } },
      {
        fps: 10,
        qrbox: { width: scanBoxSize, height: scanBoxSize },
        aspectRatio: 1.0,
        useBarCodeDetectorIfSupported: true
      },
      (decodedText) => {
        const now = Date.now();
        if (decodedText === lastScannedCode && (now - lastScannedTime) < 3500) return;
        lastScannedCode = decodedText;
        lastScannedTime = now;
        if (navigator.vibrate) navigator.vibrate(120);
        processAttendance(decodedText.trim());
      },
      () => {}
    );
    isScanning = true;
  } catch (err) {
    console.error(err);
    isScanning = false;
    html5QrCode = null;
    setCameraButtonState(false);
    alert('Gagal mengakses kamera HP. Pastikan izin kamera sudah diizinkan di browser.');
  }
}

async function stopScanner() {
  if (!html5QrCode) {
    isScanning = false;
    setCameraButtonState(false);
    return;
  }
  try {
    if (isScanning) {
      await html5QrCode.stop();
    }
    await html5QrCode.clear();
  } catch (_) {
  } finally {
    html5QrCode = null;
    isScanning = false;
    setCameraButtonState(false);
  }
}

function handleManualSubmit(e) {
  e.preventDefault();
  const input = document.getElementById('manual-code-input');
  if (!input) return;
  const code = input.value.trim();
  if (!code) return;
  processAttendance(code);
  input.value = '';
}

async function processAttendance(code) {
  showScanFeedback('loading', 'Mencatat Presensi...', `Mengirim kode "${code}" ke Google Sheets...`);

  try {
    const res = await apiPost({ action: 'recordAttendance', code });
    const status = res?.status || 'success';
    playBeep(status);
    showScanFeedback(
      status,
      res?.title || 'Presensi Tercatat',
      res?.subtitle || `Kode ${code} berhasil diproses.`
    );

    if (res?.memberId && res?.log) {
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
  if (!card || !content) return;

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
  refreshIcons();
}

function renderQuickSimList() {
  const container = document.getElementById('quick-sim-list');
  if (!container) return;

  if (!members.length) {
    container.innerHTML = `<p class="text-xs text-slate-400 py-4 text-center">Belum ada data anggota.</p>`;
    return;
  }

  container.innerHTML = members.map(m => {
    const log = attendanceLogs[m.id];
    const badge = log
      ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 shrink-0">Hadir (${String(log.time || '').slice(0, 5)})</span>`
      : `<span class="text-[11px] font-semibold text-indigo-600 flex items-center gap-1 shrink-0">Scan <i data-lucide="arrow-right" class="w-3 h-3"></i></span>`;

    return `
      <button type="button" onclick="processAttendance('${m.id}')" class="w-full text-left px-3 py-2.5 rounded-xl border min-h-[46px] ${log ? 'bg-emerald-50/60 border-emerald-200' : 'bg-slate-50 hover:bg-indigo-50 border-slate-200 hover:border-indigo-300'} flex items-center justify-between gap-2 transition group">
        <div class="min-w-0">
          <div class="text-xs font-bold text-slate-800 group-hover:text-indigo-700 truncate">${m.name}</div>
          <div class="text-[11px] text-slate-500 truncate">${m.divisi} • ${m.id}</div>
        </div>
        ${badge}
      </button>
    `;
  }).join('');
  refreshIcons();
}

async function addMember(e) {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  const originalText = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';
  }

  const name = document.getElementById('member-name').value.trim();
  const nim = document.getElementById('member-nim').value.trim();
  const divisi = document.getElementById('member-divisi').value;

  try {
    const newMember = await apiPost({
      action: 'addNewMember',
      name,
      nim,
      divisi
    });
    if (newMember) {
      members.push(newMember);
    }
    e.target.reset();
    renderMemberCards();
    renderQuickSimList();
    renderAttendanceTable();
  } catch (err) {
    alert('Gagal menambah anggota: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalText;
    }
    refreshIcons();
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
  if (!grid) return;

  const searchEl = document.getElementById('search-card-input');
  const keyword = (searchEl ? searchEl.value : '').toLowerCase();

  const filtered = members.filter(m =>
    String(m.name || '').toLowerCase().includes(keyword) ||
    String(m.divisi || '').toLowerCase().includes(keyword) ||
    String(m.nim || '').toLowerCase().includes(keyword)
  );

  if (!filtered.length) {
    grid.innerHTML = `<div class="col-span-full bg-white rounded-2xl p-6 text-center text-xs text-slate-500 border border-slate-200">Tidak ada kartu anggota yang cocok.</div>`;
    return;
  }

  grid.innerHTML = filtered.map(m => `
    <div class="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden flex flex-col justify-between">
      <div class="bg-gradient-to-r from-slate-900 to-indigo-950 px-4 py-3 text-white flex items-center justify-between">
        <div class="flex items-center gap-2">
          <span class="w-6 h-6 rounded-md bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center justify-center">VK</span>
          <span class="text-xs font-bold tracking-wide">HIMA VYAKTA KARYA</span>
        </div>
        <button type="button" onclick="deleteMember('${m.id}')" title="Hapus Anggota" class="p-1.5 text-slate-400 hover:text-rose-400 transition">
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
        <button type="button" onclick="downloadMemberCard('${m.id}')" class="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1.5 py-1">
          <i data-lucide="download" class="w-3.5 h-3.5"></i>
          Unduh Kartu PNG
        </button>
      </div>
    </div>
  `).join('');

  filtered.forEach(m => {
    const qrContainer = document.getElementById(`qr-${m.id}`);
    if (qrContainer && window.QRCode) {
      qrContainer.innerHTML = '';
      new QRCode(qrContainer, {
        text: String(m.id),
        width: 80,
        height: 80,
        colorDark: '#0f172a',
        colorLight: '#ffffff',
        correctLevel: QRCode.CorrectLevel.H
      });
    }
  });

  refreshIcons();
}

function downloadMemberCard(memberId) {
  const member = members.find(m => m.id === memberId);
  const qrSource = document.querySelector(`#qr-${memberId} canvas`) || document.querySelector(`#qr-${memberId} img`);
  if (!member || !qrSource) return;

  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 340;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvas.width, 75);

  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(24, 18, 40, 40);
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
  ctx.fillText(String(member.divisi || '').toUpperCase(), 250, 135);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText(String(member.name || ''), 250, 175);

  ctx.fillStyle = '#475569';
  ctx.font = '18px sans-serif';
  ctx.fillText(`NIM : ${member.nim}`, 250, 215);
  ctx.fillText(`ID    : ${member.id}`, 250, 245);

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, canvas.width, canvas.height);

  const link = document.createElement('a');
  link.download = `Kartu_QR_${String(member.name || 'Anggota').replace(/\s+/g, '_')}.png`;
  link.href = canvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

async function saveEventSettings(e) {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';
  }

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
    alert('Pengaturan agenda & lokasi berhasil disimpan.');
  } catch (err) {
    alert('Gagal menyimpan pengaturan: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Simpan Pengaturan';
    }
  }
}

function updateEventDisplay() {
  const nameEl = document.getElementById('display-event-name');
  const locEl = document.getElementById('display-event-location');
  const timeEl = document.getElementById('display-late-time');

  if (nameEl) nameEl.textContent = eventSettings.name || 'Agenda Belum Diatur';
  if (locEl) locEl.textContent = eventSettings.location || 'Lokasi Belum Diatur';
  if (timeEl) timeEl.textContent = eventSettings.lateTime || '09:00';
  refreshIcons();
}

function renderAttendanceTable() {
  const tbody = document.getElementById('attendance-table-body');
  if (!tbody) return;

  const filterEl = document.getElementById('filter-divisi');
  const filterDiv = filterEl ? filterEl.value : 'ALL';

  let ontimeCount = 0;
  let lateCount = 0;
  let absentCount = 0;

  members.forEach(m => {
    const log = attendanceLogs[m.id];
    if (!log) absentCount++;
    else if (log.status === 'Tepat Waktu') ontimeCount++;
    else lateCount++;
  });

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  };

  setText('stat-total', members.length);
  setText('stat-ontime', ontimeCount);
  setText('stat-late', lateCount);
  setText('stat-absent', absentCount);

  const filtered = filterDiv === 'ALL' ? members : members.filter(m => m.divisi === filterDiv);

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="py-6 px-4 text-center text-xs text-slate-500">Belum ada data kehadiran untuk ditampilkan.</td></tr>`;
    return;
  }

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
            ? `<button type="button" onclick="processAttendance('${m.id}')" class="text-xs font-semibold text-indigo-600 hover:underline py-1 px-1">Tandai Hadir</button>`
            : `<button type="button" onclick="removeSingleAttendance('${m.id}')" class="text-xs font-semibold text-rose-500 hover:underline py-1 px-1">Batalkan</button>`
          }
        </td>
      </tr>
    `;
  }).join('');
}

async function removeSingleAttendance(memberId) {
  try {
    await apiPost({ action: 'removeSingleLog', memberId });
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
  const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const rows = [
    ['Agenda Kegiatan', escapeCsv(eventSettings.name)],
    ['Lokasi Acara', escapeCsv(eventSettings.location || '-')],
    ['Batas Tepat Waktu', escapeCsv((eventSettings.lateTime || '09:00') + ' WIB')],
    [],
    ['ID Anggota', 'NIM', 'Nama Lengkap', 'Divisi', 'Tanggal', 'Waktu Scan', 'Status Kehadiran']
  ];

  members.forEach(m => {
    const log = attendanceLogs[m.id];
    rows.push([
      escapeCsv(m.id),
      escapeCsv(m.nim),
      escapeCsv(m.name),
      escapeCsv(m.divisi),
      escapeCsv(log ? log.date : '-'),
      escapeCsv(log ? log.time : '-'),
      escapeCsv(log ? log.status : 'Belum Hadir')
    ]);
  });

  const csvContent = 'data:text/csv;charset=utf-8,' + rows.map(r => r.join(',')).join('\n');
  const link = document.createElement('a');
  const safeName = String(eventSettings.name || 'acara').replace(/[^a-z0-9]/gi, '_').toLowerCase();
  link.href = encodeURI(csvContent);
  link.download = `Presensi_HIMA_VK_${safeName}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
