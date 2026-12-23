// ============================================================
// Utilities
// ============================================================
const Utils = {
  formatThaiDate(str) {
    if (!str) return '-';
    const d = new Date(str);
    if (isNaN(d)) return '-';
    const m = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.',
               'ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
    return `${d.getDate()} ${m[d.getMonth()]} ${d.getFullYear() + 543}`;
  },

  formatThaiDateTime(str) {
    if (!str) return '-';
    const d = new Date(str);
    if (isNaN(d)) return '-';
    return `${this.formatThaiDate(str)} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
  },

  statusBadge(s) {
    if (s === 'APPROVED') return '<span class="badge bg-success"><i class="bi bi-check-circle"></i> อนุมัติแล้ว</span>';
    if (s === 'REJECTED') return '<span class="badge bg-danger"><i class="bi bi-x-circle"></i> ไม่อนุมัติ</span>';
    return '<span class="badge bg-warning text-dark"><i class="bi bi-hourglass-split"></i> รอตรวจสอบ</span>';
  },

  // ผลสอบ: PASS = ผ่าน, FAIL = ไม่ผ่าน, RESERVE = สำรองลำดับที่ N (เก็บเลขลำดับใน reserve_no)
  resultText(a) {
    if (!a || !a.exam_result) return '';
    if (a.exam_result === 'PASS') return 'ผ่าน';
    if (a.exam_result === 'FAIL') return 'ไม่ผ่าน';
    if (a.exam_result === 'RESERVE') return a.reserve_no ? `สำรองลำดับที่ ${a.reserve_no}` : 'สำรอง';
    return '';
  },

  resultBadge(a) {
    const t = this.resultText(a);
    if (!t) return '<span class="text-gray-300">-</span>';
    const c = a.exam_result === 'PASS' ? 'bg-emerald-50 text-emerald-600 border-emerald-100'
            : a.exam_result === 'FAIL' ? 'bg-rose-50 text-rose-600 border-rose-100'
            : 'bg-amber-50 text-amber-600 border-amber-100';
    return `<span class="px-3 py-1 rounded-full text-xs font-bold border whitespace-nowrap ${c}">${t}</span>`;
  },

  // การยืนยันสิทธิ์: CONFIRMED = ยืนยันสิทธิ์, WAIVED = สละสิทธิ์
  confirmText(s) { return s === 'CONFIRMED' ? 'ยืนยันสิทธิ์' : s === 'WAIVED' ? 'สละสิทธิ์' : ''; },

  confirmBadge(s) {
    if (s === 'CONFIRMED') return '<span class="px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-600 border border-emerald-100 whitespace-nowrap">ยืนยันสิทธิ์</span>';
    if (s === 'WAIVED') return '<span class="px-3 py-1 rounded-full text-xs font-bold bg-gray-100 text-gray-600 border border-gray-200 whitespace-nowrap">สละสิทธิ์</span>';
    return '<span class="text-gray-300">-</span>';
  },

  // คำนวณ prefix เลขสอบ: ตาม Logic GAS
  getPrefix(student) {
    const room = student.room_type || '';
    const applicant = student.applicant_type || '';
    const zone = student.zone_type || '';
    if (room.includes('วิทยาศาสตร์พลังสิบ')) return '13';
    if (applicant.includes('ความสามารถพิเศษ')) return '22';
    if (zone.includes('ในเขต')) return '11';
    if (zone.includes('นอกเขต')) return '12';
    return '';
  },

  async logAction(action, userName, detail) {
    try {
      await sb.from('system_logs').insert({ action, user_name: userName || 'SYSTEM', detail });
    } catch (e) { console.warn('log error', e); }
  },

  async getSystemStatus() {
    try {
      const { data } = await sb.from('system_config').select('value').eq('key','SYSTEM_OPEN').single();
      return data?.value !== 'FALSE';
    } catch { return true; }
  },

  async setSystemStatus(isOpen) {
    await sb.from('system_config').upsert({ key:'SYSTEM_OPEN', value: isOpen ? 'TRUE':'FALSE', updated_at: new Date().toISOString() });
  }
};
// โหลดไลบรารี Excel เฉพาะตอนใช้งาน
let xlsxPromise;
function loadXLSX() {
  if (window.XLSX) return Promise.resolve();
  return xlsxPromise || (xlsxPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    s.onload = resolve;
    s.onerror = () => { xlsxPromise = null; s.remove(); reject(new Error('โหลดตัวอ่าน Excel ไม่สำเร็จ กรุณาลองใหม่')); };
    document.head.appendChild(s);
  }));
}
