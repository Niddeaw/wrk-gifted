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