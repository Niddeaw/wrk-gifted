// ============================================================
// admin-print.js — หน้าพิมพ์เอกสารสำหรับแอดมิน
//   ?id=APP_ID&type=application|card
// ============================================================

const user = Auth.requireAuth(['ADMIN', 'SUPERUSER']);
const qs = new URLSearchParams(location.search);
const appId   = qs.get('id');
const docType = qs.get('type') === 'card' ? 'card' : 'application';
const docLabelText = docType === 'card' ? 'บัตรประจำตัวผู้เข้าสอบ' : 'ใบสมัคร';

let appData = null;

// ---------- boot ----------
if (!user) {
  // requireAuth handles redirect
} else if (!appId) {
  showError('ไม่พบรหัสใบสมัคร (ID) ใน URL');
} else {
  document.getElementById('navName').textContent = user.name || user.citizen_id;
  initPage();
}

// ============================================================
// Init
// ============================================================
async function initPage() {
  document.getElementById('docLabel').textContent = `พิมพ์${docLabelText}`;
  document.getElementById('loadingMsg').textContent = 'กำลังดึงข้อมูลใบสมัคร...';
  document.getElementById('loadingHint').textContent = '';

  // Fetch application
  try {
    appData = await App.getByAppId(appId);
  } catch (e) {
    return showError(e.message);
  }

  if (!appData) return showError('ไม่พบข้อมูลใบสมัคร');

  // Render info bar
  const fullName = `${appData.prefix || ''}${appData.first_name || ''} ${appData.last_name || ''}`.trim() || '-';
  document.getElementById('studentName').textContent = fullName;

  const statusText = { APPROVED: 'อนุมัติแล้ว', REJECTED: 'ไม่อนุมัติ', PENDING: 'รอตรวจสอบ' }[appData.status] || '-';
  const statusColor = { APPROVED: 'text-emerald-600', REJECTED: 'text-rose-600', PENDING: 'text-amber-600' }[appData.status] || 'text-gray-500';

  document.getElementById('studentMeta').innerHTML =
    `<span class="font-mono text-blue-600 font-bold">${escH(appData.app_id)}</span>` +
    `<span class="mx-2 text-gray-300">·</span><span>${escH(appData.grade_level || 'ม.1')}</span>` +
    `<span class="mx-2 text-gray-300">·</span><span class="${statusColor} font-bold">${statusText}</span>` +
    (appData.student_code ? `<span class="mx-2 text-gray-300">·</span><span>เลขสอบ: <b>${escH(appData.student_code)}</b></span>` : '');

  // Load or generate PDF
  await loadPdf(false);
}

// ============================================================
// Load / Generate PDF
// ============================================================
async function loadPdf(forceRegenerate) {
  const urlField = docType === 'card' ? 'card_pdf_url' : 'pdf_url';
  const existingUrl = appData[urlField];
  const hasExisting = existingUrl && /^https:\/\//.test(existingUrl);

  // Reset UI
  document.getElementById('pdfStateLoading').classList.remove('hidden');
  document.getElementById('pdfStateError').classList.add('hidden');
  document.getElementById('pdfFrame').classList.add('hidden');
  document.getElementById('pdfHint').classList.add('hidden');
  setActionsDisabled(true);

  let pdfUrl = null;

  // ---------- ใช้ไฟล์เดิม ----------
  if (!forceRegenerate && hasExisting) {
    pdfUrl = existingUrl;
    document.getElementById('loadingMsg').textContent = 'กำลังเปิดไฟล์ PDF...';
    document.getElementById('loadingHint').textContent = 'ไฟล์มีอยู่แล้ว — ไม่ต้องสร้างใหม่';
  }
  // ---------- สร้างใหม่ ----------
  else {
    document.getElementById('loadingMsg').textContent =
      forceRegenerate ? `กำลังสร้าง${docLabelText}ใหม่...` : `กำลังสร้าง${docLabelText}ครั้งแรก...`;
    document.getElementById('loadingHint').textContent = 'กรุณารอ 5-10 วินาที — ระบบกำลังเรียก Google Apps Script';

    const result = await window.generateAdmissionPDF(appId, docType, {
      silent: true,
      returnUrl: true,
    });

    if (!result || !result.ok) {
      return showError(result?.error || 'ไม่สามารถสร้าง PDF ได้');
    }

    pdfUrl = result.url;

    // Audit log
    try {
      await Utils.logAction(
        forceRegenerate ? `สร้าง${docLabelText}ใหม่ (แอดมิน)` : `พิมพ์${docLabelText}ครั้งแรก (แอดมิน)`,
        user.name,
        `${appId}`
      );
    } catch {}

    // Refresh appData (ให้ URL ใน DB อัปเดต)
    try { appData = await App.getByAppId(appId); } catch {}
  }

  // ---------- Embed PDF ----------
  embedPdf(pdfUrl);

  // ---------- Wire actions ----------
  const driveId = extractDriveFileId(pdfUrl);
  const downloadUrl = driveId
    ? `https://drive.google.com/uc?export=download&id=${driveId}`
    : pdfUrl;

  document.getElementById('btnPrint').onclick = () => {
    window.open(pdfUrl, '_blank');
  };

  document.getElementById('btnDownload').onclick = () => {
    window.open(downloadUrl, '_blank');
  };

  document.getElementById('btnRegenerate').onclick = async () => {
    const r = await Swal.fire({
      icon: 'question',
      title: `สร้าง${docLabelText}ใหม่?`,
      html: `ระบบจะสร้างไฟล์ใหม่ทับไฟล์เดิม<br><span class="text-xs text-gray-500">ใช้เวลา 5-10 วินาที · ควรทำเมื่อข้อมูลผู้สมัครถูกแก้ไข</span>`,
      showCancelButton: true,
      confirmButtonText: 'สร้างใหม่',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#f59e0b',
    });
    if (r.isConfirmed) await loadPdf(true);
  };

  setActionsDisabled(false);
}

// ============================================================
// Embed PDF in iframe
// ============================================================
function embedPdf(pdfUrl) {
  const iframe = document.getElementById('pdfFrame');
  const driveId = extractDriveFileId(pdfUrl);

  // ใช้ Drive preview URL (มี toolbar พิมพ์/ดาวน์โหลดในตัว) — ถ้าไม่ใช่ Drive ใช้ URL ตรง
  const embedUrl = driveId
    ? `https://drive.google.com/file/d/${driveId}/preview?embedded=true&v=${Date.now()}`
    : pdfUrl;

  // Reset iframe (บังคับ reload)
  iframe.src = 'about:blank';

  const onLoaded = () => {
    iframe.removeEventListener('load', onLoaded);
    document.getElementById('pdfStateLoading').classList.add('hidden');
    iframe.classList.remove('hidden');
    document.getElementById('pdfHint').classList.remove('hidden');
  };
  iframe.addEventListener('load', onLoaded);

  // ตั้ง src ใหม่หลัง tick (ให้ about:blank โหลดเสร็จก่อน)
  requestAnimationFrame(() => { iframe.src = embedUrl; });

  // Safety net: ถ้า onload ไม่ทำงานใน 8 วิ → แสดง iframe + hint
  setTimeout(() => {
    if (document.getElementById('pdfStateLoading').classList.contains('hidden')) return;
    document.getElementById('pdfStateLoading').classList.add('hidden');
    iframe.classList.remove('hidden');
    document.getElementById('pdfHint').classList.remove('hidden');
  }, 8000);
}

// ============================================================
// Helpers
// ============================================================
function extractDriveFileId(url) {
  if (!url) return null;
  const m = String(url).match(/\/d\/([\w-]{10,})/) || String(url).match(/[?&]id=([\w-]{10,})/);
  return m ? m[1] : null;
}

function escH(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function setActionsDisabled(disabled) {
  ['btnPrint', 'btnDownload', 'btnRegenerate'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = disabled;
  });
}

function showError(msg) {
  document.getElementById('pdfStateLoading').classList.add('hidden');
  document.getElementById('pdfStateError').classList.remove('hidden');
  document.getElementById('errorMsg').textContent = msg;
  setActionsDisabled(true);
}