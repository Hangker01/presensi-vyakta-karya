// ==========================================
// DATA AWAL & STATE MANAGEMENT (LOCALSTORAGE)
// ==========================================
const DEFAULT_MEMBERS = [
  { id: 'VK-2026-001', nim: '23010101', name: 'Ketua HIMA', divisi: 'Pengurus Inti (BPH)' },
  { id: 'VK-2026-002', nim: '23010102', name: 'Wakil Ketua HIMA', divisi: 'Pengurus Inti (BPH)' },
  { id: 'VK-2026-003', nim: '23010103', name: 'Sekretaris Umum', divisi: 'Pengurus Inti (BPH)' },
  { id: 'VK-2026-004', nim: '23010104', name: 'Bendahara Umum', divisi: 'Pengurus Inti (BPH)' },
  { id: 'VK-2026-005', nim: '23010105', name: 'Ketua KAPM', divisi: 'Divisi KAPM' },
  { id: 'VK-2026-006', nim: '23010106', name: 'Ketua KPSDM', divisi: 'Divisi KPSDM' },
  { id: 'VK-2026-007', nim: '23010107', name: 'Ketua Medinfo', divisi: 'Divisi Medinfo' },
  { id: 'VK-2026-008', nim: '23010108', name: 'Anggota Medinfo', divisi: 'Divisi Medinfo' }
];

let members = JSON.parse(localStorage.getItem('vk_members')) || DEFAULT_MEMBERS;
let attendanceLogs = JSON.parse(localStorage.getItem('vk_attendance')) || {};
let eventSettings = JSON.parse(localStorage.getItem('vk_event_settings')) || {
  name: 'Rapat Pleno Kabinet Vyakta Karya',
  lateTime: '09:00'
};

let html5QrCode = null;
let isScanning = false;
let lastScannedCode = '';
let lastScannedTime = 0;

// ==========================================
// INISIALISASI APLIKASI
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  lucide.createIcons();
  updateClock();
  setInterval(updateClock, 1000);

  // Set form pengaturan awal
  document.getElementById('input-event-name').value = eventSettings.name;
  document.getElementById('input-late-time').value = eventSettings.lateTime;
  updateEventDisplay();

  renderQuickSimList();
  renderMemberCards();
  renderAttendanceTable();
});

function saveData() {
  localStorage.setItem('vk_members', JSON.stringify(members));
  localStorage.setItem('vk_attendance', JSON.stringify(attendanceLogs));
  localStorage.setItem('vk_event_settings', JSON.stringify(eventSettings));
}

// ==========================================
// JAM REAL-TIME & NAVIGASI TAB
// ==========================================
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
  // Sembunyikan semua view
  document.querySelectorAll('.tab-view').forEach(el => el.classList.add('hidden'));
  document.getElementById(`view-${tabName}`).classList.remove('hidden');

  // Update tombol tab
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.remove('tab-active');
    btn.classList.add('text-slate-300', 'hover:bg-white/10');
  });
  const activeBtn = document.getElementById(`tab-${tabName}`);
  activeBtn.classList.add('tab-active');
  activeBtn.classList.remove('text-slate-300', 'hover:bg-white/10');

  // Matikan kamera jika pindah dari tab scan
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
  } catch (e) {
    // Abaikan jika browser memblokir autoplay audio
  }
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

  html5QrCode.start(
    { facingMode: "environment" },
    { fps: 10, qrbox: { width: 220, height: 220 } },
    (decodedText) => {
      const now = Date.now();
      // Jeda 3 detik agar QR yang sama tidak ter-scan berulang kali dalam sekejap
      if (decodedText === lastScannedCode && (now - lastScannedTime) < 3000) {
        return;
      }
      lastScannedCode = decodedText;
      lastScannedTime = now;
      processAttendance(decodedText.trim());
    },
    (errorMessage) => {
      // Abaikan error frame kosong saat mencari QR
    }
  ).then(() => {
    isScanning = true;
    btnText.textContent = "Matikan Kamera";
    btn.classList.replace('bg-indigo-600', 'bg-rose-600');
    btn.classList.replace('hover:bg-indigo-700', 'hover:bg-rose-700');
  }).catch((err) => {
    placeholder.classList.remove('hidden');
    alert("Gagal mengakses kamera. Pastikan izin kamera diizinkan atau gunakan HTTPS / Localhost.");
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

function processAttendance(code) {
  // Cari anggota berdasarkan ID QR atau NIM
  const member = members.find(m => m.id.toLowerCase() === code.toLowerCase() || m.nim.toLowerCase() === code.toLowerCase());

  if (!member) {
    playBeep('error');
    showScanFeedback('error', 'Kode QR Tidak Dikenali', `Kode "${code}" tidak terdaftar di database HIMA Vyakta Karya.`);
    return;
  }

  // Cek apakah sudah absen sebelumnya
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

  // Hitung waktu & status keterlambatan
  const now = new Date();
  const currentHours = String(now.getHours()).padStart(2, '0');
  const currentMinutes = String(now.getMinutes()).padStart(2, '0');
  const currentSeconds = String(now.getSeconds()).padStart(2, '0');
  const timeFormatted = `${currentHours}:${currentMinutes}:${currentSeconds}`;
  const timeCompare = `${currentHours}:${currentMinutes}`;

  const status = timeCompare <= eventSettings.lateTime ? 'Tepat Waktu' : 'Terlambat';

  attendanceLogs[member.id] = {
    time: timeFormatted,
    status: status,
    date: now.toLocaleDateString('id-ID')
  };

  saveData();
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
  }

  card.className = `rounded-2xl p-5 shadow-sm border-2 transition-all ${borderClass}`;
  content.innerHTML = `
    <div class="w-12 h-12 rounded-xl ${colors} flex items-center justify-center shrink-0">
      <i data-lucide="${iconName}" class="w-6 h-6"></i>
    </div>
    <div>
      <p class="text-sm font-bold text-slate-900">${title}</p>
      <p class="text-xs text-slate-600 mt-0.5">${subtitle}</p>
    </div>
  `;
  lucide.createIcons();
}

function renderQuickSimList() {
  const container = document.getElementById('quick-sim-list');
  container.innerHTML = members.map(m => {
    const isPresent = !!attendanceLogs[m.id];
    return `
      <button onclick="processAttendance('${m.id}')" class="w-full text-left px-3 py-2.5 rounded-xl border ${isPresent ? 'bg-emerald-50/60 border-emerald-200' : 'bg-slate-50 hover:bg-indigo-50 border-slate-200 hover:border-indigo-300'} flex items-center justify-between transition group">
        <div>
          <div class="text-xs font-bold text-slate-800 group-hover:text-indigo-700">${m.name}</div>
          <div class="text-[11px] text-slate-500">${m.divisi} • ${m.id}</div>
        </div>
        ${isPresent
          ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Hadir (${attendanceLogs[m.id].time.slice(0,5)})</span>`
          : `<span class="text-[11px] font-semibold text-indigo-600 flex items-center gap-1">Scan <i data-lucide="arrow-right" class="w-3 h-3"></i></span>`
        }
      </button>
    `;
  }).join('');
  lucide.createIcons();
}

// ==========================================
// MANAJEMEN ANGGOTA & GENERATOR KARTU QR
// ==========================================
function addMember(e) {
  e.preventDefault();
  const name = document.getElementById('member-name').value.trim();
  const nim = document.getElementById('member-nim').value.trim();
  const divisi = document.getElementById('member-divisi').value;

  const newId = `VK-2026-${String(members.length + 1).padStart(3, '0')}`;
  members.unshift({ id: newId, nim, name, divisi });
  saveData();

  document.getElementById('member-name').value = '';
  document.getElementById('member-nim').value = '';

  renderMemberCards();
  renderQuickSimList();
  renderAttendanceTable();
}

function deleteMember(id) {
  if (!confirm('Hapus anggota ini dari daftar?')) return;
  members = members.filter(m => m.id !== id);
  delete attendanceLogs[id];
  saveData();
  renderMemberCards();
  renderQuickSimList();
  renderAttendanceTable();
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
      <!-- Header Kartu -->
      <div class="bg-gradient-to-r from-slate-900 to-indigo-950 px-4 py-3 text-white flex items-center justify-between">
        <div class="flex items-center gap-2">
          <span class="w-6 h-6 rounded-md bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center justify-center">VK</span>
          <span class="text-xs font-bold tracking-wide">HIMA VYAKTA KARYA</span>
        </div>
        <button onclick="deleteMember('${m.id}')" title="Hapus Anggota" class="text-slate-400 hover:text-rose-400 transition">
          <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
        </button>
      </div>

      <!-- Isi Kartu & QR -->
      <div class="p-4 flex items-center gap-4">
        <div id="qr-${m.id}" class="p-2 bg-white border border-slate-200 rounded-xl shrink-0"></div>
        <div class="min-w-0 flex-1">
          <span class="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 mb-1">
            ${m.divisi}
          </span>
          <h4 class="font-bold text-slate-900 text-sm truncate">${m.name}</h4>
          <p class="text-xs text-slate-500 mt-0.5">NIM: ${m.nim}</p>
          <p class="text-[11px] font-mono text-slate-400 mt-0.5">${m.id}</p>
        </div>
      </div>

      <!-- Footer Download -->
      <div class="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex justify-end">
        <button onclick="downloadMemberCard('${m.id}')" class="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1.5">
          <i data-lucide="download" class="w-3.5 h-3.5"></i>
          Unduh Kartu PNG
        </button>
      </div>
    </div>
  `).join('');

  // Generate QR Code untuk masing-masing kartu
  filtered.forEach(m => {
    const qrContainer = document.getElementById(`qr-${m.id}`);
    if (qrContainer) {
      qrContainer.innerHTML = '';
      new QRCode(qrContainer, {
        text: m.id,
        width: 84,
        height: 84,
        colorDark: "#0f172a",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.H
      });
    }
  });

  lucide.createIcons();
}

// Download Kartu Identitas QR ke PNG via HTML5 Canvas
function downloadMemberCard(memberId) {
  const member = members.find(m => m.id === memberId);
  const qrCanvas = document.querySelector(`#qr-${memberId} canvas`);
  if (!member || !qrCanvas) return;

  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 340;
  const ctx = canvas.getContext('2d');

  // Background Kartu
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Header Gelap
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvas.width, 75);

  // Badge VK
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.roundRect(24, 18, 40, 40, 8);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('VK', 32, 44);

  // Judul Organisasi
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('HIMA VYAKTA KARYA', 78, 40);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '13px sans-serif';
  ctx.fillText('KARTU PRESENSI DIGITAL ANGGOTA', 78, 58);

  // Gambar QR Code
  ctx.drawImage(qrCanvas, 32, 105, 190, 190);

  // Detail Anggota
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

  // Border luar
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, canvas.width, canvas.height);

  // Trigger Download
  const link = document.createElement('a');
  link.download = `Kartu_QR_${member.name.replace(/\s+/g, '_')}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

// ==========================================
// REKAP ABSENSI, PENGATURAN & EXPORT CSV
// ==========================================
function saveEventSettings(e) {
  e.preventDefault();
  eventSettings.name = document.getElementById('input-event-name').value.trim();
  eventSettings.lateTime = document.getElementById('input-late-time').value;
  saveData();
  updateEventDisplay();
  alert('Pengaturan agenda presensi berhasil diperbarui!');
}

function updateEventDisplay() {
  document.getElementById('display-event-name').textContent = eventSettings.name;
  document.getElementById('display-late-time').textContent = eventSettings.lateTime;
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
        <td class="py-3.5 px-4">
          <div class="font-mono text-xs font-bold text-slate-800">${m.id}</div>
          <div class="text-[11px] text-slate-500">${m.nim}</div>
        </td>
        <td class="py-3.5 px-4 font-semibold text-slate-900">${m.name}</td>
        <td class="py-3.5 px-4 text-xs text-slate-600">${m.divisi}</td>
        <td class="py-3.5 px-4 font-mono text-xs text-slate-700">${log ? log.time + ' WIB' : '-'}</td>
        <td class="py-3.5 px-4">${statusBadge}</td>
        <td class="py-3.5 px-4 text-right">
          ${!log
            ? `<button onclick="processAttendance('${m.id}')" class="text-xs font-semibold text-indigo-600 hover:underline">Tandai Hadir</button>`
            : `<button onclick="removeSingleAttendance('${m.id}')" class="text-xs font-semibold text-rose-500 hover:underline">Batalkan</button>`
          }
        </td>
      </tr>
    `;
  }).join('');
}

function removeSingleAttendance(memberId) {
  delete attendanceLogs[memberId];
  saveData();
  renderAttendanceTable();
  renderQuickSimList();
}

function resetAttendance() {
  if (!confirm('Apakah Anda yakin ingin mereset seluruh data kehadiran untuk kegiatan baru?')) return;
  attendanceLogs = {};
  saveData();
  renderAttendanceTable();
  renderQuickSimList();
}

function exportToCSV() {
  const rows = [
    ['Agenda Kegiatan', eventSettings.name],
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

  const csvContent = "data:text/csv;charset=utf-8," + rows.map(e => e.join(",")).join("
");
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  const safeEventName = eventSettings.name.replace(/[^a-z0-9]/gi, '_').toLowerCase();
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `Presensi_HIMA_VK_${safeEventName}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
