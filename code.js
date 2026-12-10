document.addEventListener("DOMContentLoaded", () => {
  const STORAGE_EVENTS_KEY = "vyakta_karya_events_v1";
  const STORAGE_LOGS_KEY = "vyakta_karya_attendance_logs_v1";

  const DEFAULT_EVENTS = [
    {
      id: "EVT-VKT-01",
      title: "Rapat Koordinasi Kabinet Vyakta Karya",
      startTime: "2026-12-10T22:00",
      endTime: "2026-12-10T23:59",
      requireLocation: true,
      targetLat: -6.597147,
      targetLng: 106.806039,
      radiusMeters: 50
    },
    {
      id: "EVT-VKT-02",
      title: "Briefing Divisi Medinfo & Dokumentasi",
      startTime: "2026-12-11T08:00",
      endTime: "2026-12-11T10:30",
      requireLocation: true,
      targetLat: -6.597147,
      targetLng: 106.806039,
      radiusMeters: 75
    }
  ];

  const MEMBER_DIRECTORY = {
    "VKT-001": { id: "VKT-001", name: "Naya Putri", division: "Medinfo" },
    "VKT-002": { id: "VKT-002", name: "Bimo Pratama", division: "KAPM" },
    "VKT-003": { id: "VKT-003", name: "Dita Maharani", division: "KPSDM" }
  };

  let events = loadEvents();
  let logs = loadLogs();
  let html5QrCode = null;
  let isScanning = false;

  const els = {
    liveClock: document.getElementById("live-clock"),
    eventSelect: document.getElementById("event-select"),
    eventTitle: document.getElementById("event-title"),
    eventStart: document.getElementById("event-start"),
    eventEnd: document.getElementById("event-end"),
    requireLocation: document.getElementById("require-location"),
    targetLat: document.getElementById("target-lat"),
    targetLng: document.getElementById("target-lng"),
    radiusMeters: document.getElementById("radius-meters"),
    saveEventBtn: document.getElementById("save-event-btn"),
    useCurrentGpsBtn: document.getElementById("use-current-gps-btn"),
    scheduleBadge: document.getElementById("schedule-badge"),
    startScanBtn: document.getElementById("start-scan-btn"),
    stopScanBtn: document.getElementById("stop-scan-btn"),
    qrPayloadInput: document.getElementById("qr-payload-input"),
    submitCheckinBtn: document.getElementById("submit-checkin-btn"),
    checkinStatus: document.getElementById("checkin-status"),
    exportCsvBtn: document.getElementById("export-csv-btn"),
    clearLogsBtn: document.getElementById("clear-logs-btn"),
    summaryText: document.getElementById("summary-text"),
    attendanceTbody: document.getElementById("attendance-tbody")
  };

  function cloneDefaultEvents() {
    return JSON.parse(JSON.stringify(DEFAULT_EVENTS));
  }

  function loadEvents() {
    try {
      const raw = localStorage.getItem(STORAGE_EVENTS_KEY);
      if (!raw) return cloneDefaultEvents();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.length ? parsed : cloneDefaultEvents();
    } catch {
      return cloneDefaultEvents();
    }
  }

  function saveEvents() {
    localStorage.setItem(STORAGE_EVENTS_KEY, JSON.stringify(events));
  }

  function loadLogs() {
    try {
      const raw = localStorage.getItem(STORAGE_LOGS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveLogs() {
    localStorage.setItem(STORAGE_LOGS_KEY, JSON.stringify(logs));
  }

  function getActiveEvent() {
    return events.find((ev) => ev.id === els.eventSelect.value) || events[0];
  }

  function populateEventSelect() {
    els.eventSelect.innerHTML = "";
    events.forEach((ev) => {
      const opt = document.createElement("option");
      opt.value = ev.id;
      opt.textContent = `${ev.id} — ${ev.title}`;
      els.eventSelect.appendChild(opt);
    });
    fillEventForm(getActiveEvent());
  }

  function fillEventForm(ev) {
    if (!ev) return;
    els.eventTitle.value = ev.title;
    els.eventStart.value = ev.startTime;
    els.eventEnd.value = ev.endTime;
    els.requireLocation.checked = Boolean(ev.requireLocation);
    els.targetLat.value = ev.targetLat;
    els.targetLng.value = ev.targetLng;
    els.radiusMeters.value = ev.radiusMeters;
    updateScheduleBadge();
  }

  function updateScheduleBadge() {
    const ev = getActiveEvent();
    if (!ev) return;
    const check = validateSchedule(ev);
    const locLabel = ev.requireLocation
      ? `Radius ${ev.radiusMeters} m (${Number(ev.targetLat).toFixed(5)}, ${Number(ev.targetLng).toFixed(5)})`
      : "Tanpa batas lokasi GPS";
    els.scheduleBadge.textContent = `Status sesi: ${check.valid ? "TERBUKA" : "TERTUTUP"} • ${locLabel}`;
  }

  function setStatus(type, message) {
    els.checkinStatus.className = `status-box status-${type}`;
    els.checkinStatus.textContent = message;
  }

  // Rumus Haversine untuk menghitung jarak antar titik koordinat dalam meter
  function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
    const earthRadiusMeters = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) *
        Math.cos(toRad(lat2)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return earthRadiusMeters * c;
  }

  function validateSchedule(eventItem, nowDate = new Date()) {
    const start = new Date(eventItem.startTime).getTime();
    const end = new Date(eventItem.endTime).getTime();
    const now = nowDate.getTime();

    if (Number.isNaN(start) || Number.isNaN(end)) {
      return { valid: false, reason: "Format waktu jadwal kegiatan tidak valid." };
    }
    if (now < start) {
      return { valid: false, reason: `Sesi "${eventItem.title}" belum dibuka.` };
    }
    if (now > end) {
      return { valid: false, reason: `Sesi "${eventItem.title}" sudah ditutup.` };
    }
    return { valid: true };
  }

  function getCurrentPositionPromise() {
    return new Promise((resolve, reject) => {
      if (!("geolocation" in navigator)) {
        reject(new Error("Browser atau perangkat tidak mendukung Geolocation/GPS."));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve(pos.coords),
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            reject(new Error("Akses lokasi ditolak. Aktifkan izin lokasi di browser/perangkat."));
          } else if (err.code === err.POSITION_UNAVAILABLE) {
            reject(new Error("Sinyal GPS tidak tersedia. Coba pindah ke area terbuka."));
          } else if (err.code === err.TIMEOUT) {
            reject(new Error("Permintaan GPS melebihi batas waktu. Coba lagi."));
          } else {
            reject(new Error("Gagal memperoleh koordinat GPS."));
          }
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    });
  }

  async function validateLocation(eventItem) {
    if (!eventItem.requireLocation) {
      return { valid: true, distanceMeters: null };
    }

    const targetLat = Number(eventItem.targetLat);
    const targetLng = Number(eventItem.targetLng);
    const radius = Number(eventItem.radiusMeters);

    if (Number.isNaN(targetLat) || Number.isNaN(targetLng) || Number.isNaN(radius) || radius <= 0) {
      return { valid: false, reason: "Konfigurasi koordinat atau radius kegiatan belum valid." };
    }

    try {
      const coords = await getCurrentPositionPromise();
      const distance = calculateDistanceMeters(
        coords.latitude,
        coords.longitude,
        targetLat,
        targetLng
      );
      const rounded = Math.round(distance);

      if (distance > radius) {
        return {
          valid: false,
          distanceMeters: rounded,
          reason: `Di luar radius lokasi (${rounded} m dari batas ${radius} m).`
        };
      }

      return { valid: true, distanceMeters: rounded };
    } catch (error) {
      return { valid: false, reason: error.message };
    }
  }

  function parseMemberPayload(rawText) {
    const trimmed = (rawText || "").trim();
    if (!trimmed) return null;

    if (trimmed.startsWith("{")) {
      try {
        const obj = JSON.parse(trimmed);
        const id = String(obj.id || obj.memberId || "").trim();
        const name = String(obj.name || obj.memberName || MEMBER_DIRECTORY[id]?.name || "").trim();
        const division = String(obj.division || MEMBER_DIRECTORY[id]?.division || "Umum").trim();
        if (!id && !name) return null;
        return {
          id: id || "QR-MANUAL",
          name: name || id,
          division
        };
      } catch {
        return null;
      }
    }

    if (trimmed.includes("|")) {
      const [idPart, namePart, divPart] = trimmed.split("|").map((s) => s.trim());
      const id = idPart || "QR-MANUAL";
      const name = namePart || MEMBER_DIRECTORY[id]?.name || id;
      const division = divPart || MEMBER_DIRECTORY[id]?.division || "Umum";
      return { id, name, division };
    }

    if (MEMBER_DIRECTORY[trimmed]) {
      return MEMBER_DIRECTORY[trimmed];
    }

    return {
      id: trimmed.toUpperCase().slice(0, 12),
      name: trimmed,
      division: "Umum"
    };
  }

  async function handleCheckIn(rawPayload) {
    const member = parseMemberPayload(rawPayload);
    if (!member) {
      setStatus("error", "Format data QR/anggota tidak terbaca. Masukkan ID, format ID|Nama|Divisi, atau JSON.");
      return;
    }

    const eventItem = getActiveEvent();
    const scheduleRes = validateSchedule(eventItem);
    if (!scheduleRes.valid) {
      setStatus("error", `Check-in ditolak: ${scheduleRes.reason}`);
      return;
    }

    setStatus("info", `Memverifikasi lokasi GPS untuk ${member.name}...`);
    const locationRes = await validateLocation(eventItem);
    if (!locationRes.valid) {
      setStatus("error", `Check-in ditolak: ${locationRes.reason}`);
      return;
    }

    const newLog = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      memberId: member.id,
      memberName: member.name,
      division: member.division,
      eventId: eventItem.id,
      eventTitle: eventItem.title,
      distanceMeters: locationRes.distanceMeters,
      status: "Hadir"
    };

    logs.unshift(newLog);
    saveLogs();
    renderLogs();

    const jarakText =
      locationRes.distanceMeters !== null ? ` • Jarak ${locationRes.distanceMeters} m` : "";
    setStatus(
      "success",
      `Berhasil! ${member.name} (${member.division}) tercatat Hadir pada "${eventItem.title}"${jarakText}.`
    );
    els.qrPayloadInput.value = "";
  }

  function renderLogs() {
    els.summaryText.textContent = `Total tercatat: ${logs.length} kehadiran`;
    if (!logs.length) {
      els.attendanceTbody.innerHTML =
        '<tr><td colspan="7" style="text-align: center; color: #64748b;">Belum ada data kehadiran tercatat.</td></tr>';
      return;
    }

    els.attendanceTbody.innerHTML = logs
      .map((item) => {
        const waktu = new Date(item.timestamp).toLocaleString("id-ID", {
          dateStyle: "short",
          timeStyle: "medium"
        });
        const jarak = item.distanceMeters !== null ? `${item.distanceMeters} m` : "—";
        return `
          <tr>
            <td>${escapeHtml(waktu)}</td>
            <td>${escapeHtml(item.memberId)}</td>
            <td>${escapeHtml(item.memberName)}</td>
            <td>${escapeHtml(item.division)}</td>
            <td>${escapeHtml(item.eventTitle)}</td>
            <td>${escapeHtml(jarak)}</td>
            <td><span class="badge">${escapeHtml(item.status)}</span></td>
          </tr>
        `;
      })
      .join("");
  }

  function escapeHtml(str) {
    return String(str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function exportLogsToCsv() {
    if (!logs.length) {
      setStatus("error", "Tidak ada data rekap untuk diekspor.");
      return;
    }
    const headers = ["Waktu", "ID Anggota", "Nama", "Divisi", "ID Kegiatan", "Kegiatan", "Jarak (m)", "Status"];
    const rows = logs.map((r) => [
      r.timestamp,
      r.memberId,
      r.memberName,
      r.division,
      r.eventId,
      r.eventTitle,
      r.distanceMeters ?? "",
      r.status
    ]);
    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers, ...rows]
        .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","))
        .join("\n");

    const link = document.createElement("a");
    link.setAttribute("href", encodeURI(csvContent));
    link.setAttribute("download", `rekap-presensi-vyakta-karya-${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  async function startScanner() {
    if (isScanning) return;
    if (typeof Html5Qrcode === "undefined") {
      setStatus("error", "Pustaka pemindai QR belum termuat. Periksa koneksi internet atau gunakan input manual.");
      return;
    }
    try {
      if (!html5QrCode) {
        html5QrCode = new Html5Qrcode("qr-reader");
      }
      await html5QrCode.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 210, height: 210 } },
        (decodedText) => {
          els.qrPayloadInput.value = decodedText;
          handleCheckIn(decodedText);
        },
        () => {}
      );
      isScanning = true;
      setStatus("info", "Kamera QR aktif. Arahkan kamera ke kode QR anggota.");
    } catch (err) {
      setStatus("error", `Gagal membuka kamera QR: ${err.message || err}`);
    }
  }

  async function stopScanner() {
    if (!html5QrCode || !isScanning) return;
    try {
      await html5QrCode.stop();
      isScanning = false;
      setStatus("info", "Kamera QR dihentikan.");
    } catch (err) {
      setStatus("error", `Gagal menghentikan kamera: ${err.message || err}`);
    }
  }

  function updateClock() {
    const now = new Date();
    els.liveClock.textContent = now.toLocaleString("id-ID", {
      weekday: "long",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
    updateScheduleBadge();
  }

  els.eventSelect.addEventListener("change", () => {
    fillEventForm(getActiveEvent());
  });

  els.saveEventBtn.addEventListener("click", () => {
    const active = getActiveEvent();
    if (!active) return;
    active.title = els.eventTitle.value.trim() || active.title;
    active.startTime = els.eventStart.value;
    active.endTime = els.eventEnd.value;
    active.requireLocation = els.requireLocation.checked;
    active.targetLat = Number(els.targetLat.value);
    active.targetLng = Number(els.targetLng.value);
    active.radiusMeters = Number(els.radiusMeters.value) || 50;
    saveEvents();
    populateEventSelect();
    els.eventSelect.value = active.id;
    fillEventForm(active);
    setStatus("success", `Pengaturan sesi "${active.title}" berhasil disimpan.`);
  });

  els.useCurrentGpsBtn.addEventListener("click", async () => {
    setStatus("info", "Mengambil koordinat GPS saat ini...");
    try {
      const coords = await getCurrentPositionPromise();
      els.targetLat.value = coords.latitude.toFixed(6);
      els.targetLng.value = coords.longitude.toFixed(6);
      setStatus(
        "success",
        `Koordinat terisi: ${coords.latitude.toFixed(6)}, ${coords.longitude.toFixed(6)}. Klik "Simpan Pengaturan" untuk menyimpan.`
      );
    } catch (err) {
      setStatus("error", err.message);
    }
  });

  els.startScanBtn.addEventListener("click", startScanner);
  els.stopScanBtn.addEventListener("click", stopScanner);

  els.submitCheckinBtn.addEventListener("click", () => {
    handleCheckIn(els.qrPayloadInput.value);
  });

  els.qrPayloadInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleCheckIn(els.qrPayloadInput.value);
    }
  });

  els.exportCsvBtn.addEventListener("click", exportLogsToCsv);

  els.clearLogsBtn.addEventListener("click", () => {
    logs = [];
    saveLogs();
    renderLogs();
    setStatus("info", "Seluruh riwayat kehadiran lokal telah dihapus.");
  });

  populateEventSelect();
  renderLogs();
  updateClock();
  setInterval(updateClock, 1000);
});
