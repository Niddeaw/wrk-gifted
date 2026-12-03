const user = Auth.requireAuth(['ADMIN','SUPERUSER']);
let allData = [];
let dt = null;
let currentGradeFilter = 'ม.1'; // ค่าเริ่มต้น
let currentApp = null;

if (user) {
  const adminNameEl = document.getElementById('adminName');
  if (adminNameEl) adminNameEl.textContent = user.name || user.citizen_id;
  const roleEl = document.getElementById('adminRole');
  if (roleEl) roleEl.textContent = user.role === 'SUPERUSER' ? 'Super Admin' : 'ผู้ดูแลระบบ';
  loadAll();
}

async function loadAll() {
  try {
    allData = await App.getAll();
    renderStats();
    renderTable();
  } catch (e) { Swal.fire('ผิดพลาด', e.message, 'error'); }
}

function renderStats() {
  const counts = { total: allData.length, pending: 0, approved: 0, rejected: 0 };
  allData.forEach(r => {
    if (r.status === 'PENDING') counts.pending++;
    else if (r.status === 'APPROVED') counts.approved++;
    else if (r.status === 'REJECTED') counts.rejected++;
  });
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('statTotal', counts.total); set('statPending', counts.pending);
  set('statApproved', counts.approved); set('statRejected', counts.rejected);
}

// ฟังก์ชันสลับแท็บ ม.1 / ม.4
function filterTable(grade) {
  currentGradeFilter = grade;
  document.getElementById('tab-m1').className = grade === 'ม.1' ? 'px-4 py-1.5 rounded-lg font-medium text-sm bg-[#465fff] text-white transition-colors' : 'px-4 py-1.5 rounded-lg font-medium text-sm bg-[#f2f4f7] text-[#344054] hover:bg-gray-200 transition-colors';
  document.getElementById('tab-m4').className = grade === 'ม.4' ? 'px-4 py-1.5 rounded-lg font-medium text-sm bg-[#465fff] text-white transition-colors' : 'px-4 py-1.5 rounded-lg font-medium text-sm bg-[#f2f4f7] text-[#344054] hover:bg-gray-200 transition-colors';
  
  if (dt) dt.clear().rows.add(buildRows()).draw();
}

function buildRows() {
  const filtered = allData.filter(r => (r.grade_level || 'ม.1') === currentGradeFilter);
  return filtered.map(r => ({
    app_id: r.app_id,
    citizen_id: r.citizen_id,
    full_name: `${r.prefix||''}${r.first_name} ${r.last_name}`.trim(),
    zone_type: r.zone_type || '-',
    created_at: r.created_at,
    status: r.status,
    student_code: r.student_code || '-',
    _raw: r,
  }));
}

const escT = v => String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

function renderTable() {
  const rows = buildRows();

  if ($.fn.DataTable.isDataTable('#appsTable')) {
    dt.clear().rows.add(rows).draw(false);
    return;
  }

  dt = $('#appsTable').DataTable({
    data: rows,
    columns: [
      { data: 'student_code', render: d => d !== '-' ? `<span class="font-bold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-md">${d}</span>` : '<span class="text-gray-400">-</span>' },
      { data: 'citizen_id' },
      { data: 'full_name', render: (d, t, row) => t !== 'display' ? d :
        `<div class="flex items-center gap-3"><span class="w-10 h-10 rounded-full bg-[#ecf3ff] text-[#465fff] grid place-items-center font-semibold shrink-0">${escT((row._raw.first_name || '?').charAt(0))}</span><span class="font-medium text-[#101828]">${escT(d)}</span></div>` },
      { data: 'zone_type' },
      { data: 'created_at', render: d => `<span class="text-xs text-gray-500">${Utils.formatThaiDate(d)}</span>` },
      { 
        data: 'status', 
        render: d => {
          if (d === 'APPROVED') return '<span class="px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-600 border border-emerald-100">อนุมัติ</span>';
          if (d === 'REJECTED') return '<span class="px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-600 border border-rose-100">ไม่อนุมัติ</span>';
          return '<span class="px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-600 border border-amber-100">รอตรวจ</span>';
        } 
      },
      { 
        data: null, orderable: false, render: (d, t, row) => {
          let h = `<div class="flex gap-2 justify-center">
            <button class="w-8 h-8 rounded-lg bg-gray-50 hover:bg-blue-100 text-gray-500 hover:text-blue-600 transition-colors" onclick="openView('${row.app_id}')" title="ดู/แก้ไข"><i class="fa-solid fa-pen"></i></button>
            <button class="w-8 h-8 rounded-lg bg-gray-50 hover:bg-emerald-100 text-gray-500 hover:text-emerald-600 transition-colors" onclick="printApp('${row.app_id}')" title="พิมพ์"><i class="fa-solid fa-print"></i></button>`;
          if (user.role === 'SUPERUSER') h += `<button class="w-8 h-8 rounded-lg bg-gray-50 hover:bg-rose-100 text-gray-500 hover:text-rose-600 transition-colors" onclick="removeApp('${row.app_id}')" title="ลบ"><i class="fa-solid fa-trash"></i></button>`;
          return h + '</div>';
        }
      },
    ],
    order: [[4,'desc']],
    pageLength: 10,
    lengthMenu: [5, 10, 25, 50, 100],
    language: {
      lengthMenu: 'แสดง _MENU_ รายการ',
      search: '',
      searchPlaceholder: 'ค้นหาชื่อ เลข ปชช. เลขสอบ...',
      info: 'แสดง _START_ ถึง _END_ จาก _TOTAL_ รายการ',
      infoEmpty: 'ไม่มีข้อมูล',
      infoFiltered: '(กรองจากทั้งหมด _MAX_ รายการ)',
      zeroRecords: 'ไม่พบข้อมูลที่ตรงกัน',
      emptyTable: 'ยังไม่มีผู้สมัคร',
      paginate: { previous: '‹', next: '›' }
    },
    layout: {
      topStart: 'pageLength',
      topEnd: 'search',
      bottomStart: 'info',
      bottomEnd: { paging: { firstLast: false } }
    }
  });

  // ปุ่ม Excel / พิมพ์ (ส่งออกเฉพาะ 6 คอลัมน์แรก ไม่รวมปุ่มจัดการ)
  const exp = { columns: [0, 1, 2, 3, 4, 5] };
  const Btn = DataTable.Buttons || $.fn.dataTable.Buttons;
  new Btn(dt, { buttons: [
    { extend: 'excelHtml5', text: '<i class="fa-solid fa-file-excel"></i> Excel', exportOptions: exp, className: 'bg-emerald-600 hover:bg-emerald-700 text-white px-4 h-10 rounded-lg text-sm font-medium' },
    { extend: 'print', text: '<i class="fa-solid fa-print"></i> พิมพ์', exportOptions: exp, className: 'bg-white border border-[#d0d5dd] hover:bg-gray-50 text-[#344054] px-4 h-10 rounded-lg text-sm font-medium' }
  ] });
  dt.buttons().container().appendTo('#exportBox');
}

function printApp(id) { window.open('print.html?id=' + encodeURIComponent(id), '_blank'); }

// ============================================================
// Modal ดู/แก้ไข — แสดงทุกฟิลด์ + ลิงก์ไฟล์ที่ผู้สมัครอัปโหลด
// ============================================================
const FIELD_GROUPS = [
  { t: '1. ข้อมูลการสมัคร', f: [['grade_level','ระดับชั้น','select',['ม.1','ม.4']], ['zone_type','เขตพื้นที่','select',['','ในเขต','นอกเขต']], ['room_type','ห้องเรียน']] },
  { t: '2. ข้อมูลผู้สมัคร', f: [['prefix','คำนำหน้า','select',['','เด็กชาย','เด็กหญิง','นาย','นางสาว']], ['first_name','ชื่อ'], ['last_name','นามสกุล'], ['citizen_id','เลขบัตรประชาชน'],
      ['dob','วันเกิด','date'], ['race','เชื้อชาติ'], ['nationality','สัญชาติ'], ['religion','ศาสนา']] },
  { t: '3. ที่อยู่ตามทะเบียนบ้าน', f: [['house_no','เลขที่'], ['moo','หมู่'], ['soi','ถนน/ซอย'], ['student_phone','โทรศัพท์นักเรียน'],
      ['sub_district','ตำบล'], ['district','อำเภอ'], ['province','จังหวัด'], ['zipcode','รหัสไปรษณีย์']] },
  { t: '4. ที่อยู่ปัจจุบัน', f: [['current_house_no','เลขที่'], ['current_moo','หมู่'], ['current_soi','ถนน/ซอย'], ['current_zipcode','รหัสไปรษณีย์'],
      ['current_sub_district','ตำบล'], ['current_district','อำเภอ'], ['current_province','จังหวัด']] },
  { t: '5. โรงเรียนเดิมและผลการเรียน', f: [['old_school','โรงเรียนเดิม'], ['old_school_type','ประเภท','select',['','รัฐบาล','เอกชน']],
      ['old_school_sub_district','ตำบล (ร.ร.เดิม)'], ['old_school_district','อำเภอ (ร.ร.เดิม)'], ['old_school_province','จังหวัด (ร.ร.เดิม)'],
      ['gpa_total','GPA รวม','number'], ['gpa_math','GPA คณิตศาสตร์','number'], ['gpa_science','GPA วิทยาศาสตร์','number'], ['gpa_english','GPA ภาษาอังกฤษ','number']] },
  { t: '6. ข้อมูลผู้ปกครอง', f: [['father_name','ชื่อ-สกุล บิดา'], ['father_job','อาชีพบิดา'], ['father_income','รายได้บิดา/ปี','number'], ['father_phone','โทรศัพท์บิดา'],
      ['mother_name','ชื่อ-สกุล มารดา'], ['mother_job','อาชีพมารดา'], ['mother_income','รายได้มารดา/ปี','number'], ['mother_phone','โทรศัพท์มารดา'],
      ['parent_name','ชื่อ-สกุล ผู้ปกครอง'], ['parent_job','อาชีพผู้ปกครอง'], ['parent_relation','ความเกี่ยวข้อง'], ['parent_income','รายได้ผู้ปกครอง/ปี','number'], ['parent_phone','โทรศัพท์ผู้ปกครอง']] },
  { t: '8. ผลการตรวจสอบ (เจ้าหน้าที่)', f: [['reading_eval','ผลการอ่าน','select',['','อ่านคล่อง','อ่านได้','อ่านไม่คล่อง']], ['exam_room','ห้องสอบ'], ['student_code','เลขประจำตัวผู้เข้าสอบ']] },
];
const FILE_FIELDS = [
  ['photo_url','รูปนักเรียน','fa-user'], ['id_card_url','รูปบัตรประชาชน','fa-id-card'],
  ['transcript_url','หลักฐานผลการเรียน','fa-file-lines'], ['pdf_url','ใบสมัคร PDF','fa-file-pdf']
];
const NUM_FIELDS = ['gpa_total','gpa_math','gpa_science','gpa_english','father_income','mother_income','parent_income'];
const escH = s => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const INP = 'w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all';

function fieldHTML([key, label, type = 'text', opts], d) {
  let val = d[key] == null ? '' : d[key];
  if (type === 'date' && val) val = String(val).slice(0, 10);
  let input;
  if (type === 'select') {
    const list = opts.includes(val) || val === '' ? opts : [...opts, val];
    input = `<select id="f_${key}" class="${INP}">${list.map(o => `<option value="${escH(o)}" ${o === val ? 'selected' : ''}>${o === '' ? '-- ไม่ระบุ --' : escH(o)}</option>`).join('')}</select>`;
  } else {
    input = `<input id="f_${key}" type="${type}" ${type === 'number' ? 'step="0.01"' : ''} class="${INP}" value="${escH(val)}">`;
  }
  return `<div><label class="block text-xs font-bold text-gray-500 mb-1">${label}</label>${input}</div>`;
}

function fileLinksHTML(d) {
  return FILE_FIELDS.map(([k, label, ic]) => {
    const url = d[k];
    const ok = url && /^https:\/\//.test(url);
    return `<div class="border ${ok ? 'border-blue-200 bg-blue-50/40' : 'border-gray-200 bg-gray-50'} rounded-xl p-3 flex items-center gap-3">
      <div class="w-10 h-10 rounded-lg ${ok ? 'bg-blue-100 text-blue-600' : 'bg-gray-100 text-gray-400'} flex items-center justify-center shrink-0"><i class="fa-solid ${ic}"></i></div>
      <div class="min-w-0 flex-1"><p class="text-sm font-bold text-gray-700">${label}</p>
      ${ok ? `<a href="${encodeURI(url)}" target="_blank" rel="noopener" class="text-xs text-blue-600 hover:underline"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i>เปิดไฟล์</a>`
           : (k === 'pdf_url'
               ? `<button type="button" onclick="printApp('${escH(d.app_id)}')" class="text-xs text-rose-600 hover:underline"><i class="fa-solid fa-file-pdf mr-1"></i>ยังไม่มีไฟล์ — กดเพื่อสร้าง PDF</button>`
               : '<p class="text-xs text-gray-400">ไม่มีไฟล์</p>')}</div></div>`;
  }).join('');
}

function buildModalHTML(d = {}) {
  const sec = t => `<div class="col-span-full border-b border-gray-100 pb-2 mt-4 first:mt-0"><h6 class="text-blue-600 font-bold">${t}</h6></div>`;
  const statusTxt = { APPROVED: 'อนุมัติแล้ว', REJECTED: 'ไม่อนุมัติ', PENDING: 'รอตรวจสอบ' }[d.status] || '-';
  let h = '<div class="grid grid-cols-2 md:grid-cols-4 gap-4">';
  FIELD_GROUPS.slice(0, 6).forEach(g => { h += sec(g.t) + g.f.map(f => fieldHTML(f, d)).join(''); });
  h += sec('7. เอกสารที่ผู้สมัครอัปโหลด') + `<div class="col-span-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">${fileLinksHTML(d)}</div>`;
  const last = FIELD_GROUPS[6];
  h += sec(last.t) + last.f.map(f => fieldHTML(f, d)).join('');
  h += `<div class="col-span-full grid grid-cols-2 md:grid-cols-4 gap-4 bg-gray-50 border border-gray-200 rounded-xl p-4 text-sm">
      <div><p class="text-xs text-gray-500">สถานะ</p><p class="font-bold">${statusTxt}</p></div>
      <div><p class="text-xs text-gray-500">ผู้บันทึกล่าสุด</p><p class="font-bold">${escH(d.recorded_by || '-')}</p></div>
      <div><p class="text-xs text-gray-500">วันที่สมัคร</p><p class="font-bold">${Utils.formatThaiDateTime(d.created_at)}</p></div>
      <div><p class="text-xs text-gray-500">อัปเดตล่าสุด</p><p class="font-bold">${Utils.formatThaiDateTime(d.updated_at)}</p></div>
      ${d.reject_reason ? `<div class="col-span-full text-rose-600 font-bold"><i class="fa-solid fa-circle-exclamation mr-1"></i> เหตุผลที่ไม่อนุมัติ: ${escH(d.reject_reason)}</div>` : ''}
    </div></div>`;
  return h;
}

function openView(appId) {
  const d = allData.find(a => a.app_id === appId);
  if (!d) return;
  currentApp = d;

  document.getElementById('appModalTitle').textContent = `ใบสมัคร ${appId} (${d.grade_level || 'ม.1'})`;
  document.getElementById('appModalBody').innerHTML = buildModalHTML(d);

  const actions = document.getElementById('appModalActions');
  let h = `<button class="px-5 py-2.5 bg-white border border-gray-300 hover:bg-gray-50 rounded-xl text-sm font-bold text-gray-700 transition-colors" onclick="closeAppModal()">ปิด</button>
           <button class="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold transition-colors" onclick="saveApp()"><i class="fa-solid fa-save mr-1"></i> บันทึกการแก้ไข</button>`;
  if (d.status === 'PENDING') {
    h += `<button class="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-bold transition-colors" onclick="rejectApp('${appId}')"><i class="fa-solid fa-xmark mr-1"></i> ไม่อนุมัติ</button>
          <button class="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold transition-colors" onclick="approveModal('${appId}')"><i class="fa-solid fa-check mr-1"></i> อนุมัติ</button>`;
  }
  actions.innerHTML = h;
  document.getElementById('appModal').classList.remove('hidden');
}

function closeAppModal() { document.getElementById('appModal').classList.add('hidden'); }

function collectForm() {
  const out = {};
  FIELD_GROUPS.forEach(g => g.f.forEach(([key]) => {
    const el = document.getElementById('f_' + key);
    if (!el) return;
    let v = el.value.trim();
    out[key] = v === '' ? null : (NUM_FIELDS.includes(key) ? parseFloat(v) : v);
  }));
  return out;
}

async function saveApp() {
  const data = collectForm();
  if (!data.first_name || !data.last_name || !data.citizen_id) return Swal.fire('ข้อมูลไม่ครบ', 'กรุณากรอกชื่อ นามสกุล และเลขบัตรประชาชน', 'warning');
  if (data.student_code && !(await Swal.fire({ title: 'ยืนยันบันทึก?', text: 'บันทึกการแก้ไขข้อมูลใบสมัครนี้', icon: 'question', showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก' })).isConfirmed) return;
  Swal.fire({ title:'กำลังบันทึก...', allowOutsideClick:false, didOpen:()=>Swal.showLoading() });
  try {
    await App.update(currentApp.app_id, data, user.name);
    Swal.close(); closeAppModal(); await loadAll();
    Swal.fire({ icon:'success', title:'บันทึกแล้ว', timer:1200, showConfirmButton:false });
  } catch (e) { Swal.fire('ผิดพลาด', e.message, 'error'); }
}

function approveModal(appId) {
  const d = allData.find(a => a.app_id === appId);
  const prefix = Utils.getPrefix(d);
  
  Swal.fire({
    title: 'อนุมัติใบสมัคร',
    html: `
      <div class="text-left mt-4">
        <label class="block text-sm font-bold mb-2">ผลการอ่าน</label>
        <select id="swal-reading" class="w-full px-4 py-2.5 border rounded-xl mb-4 focus:ring-2 focus:ring-blue-500 outline-none">
          <option value="">-- เลือก --</option><option value="อ่านคล่อง">อ่านคล่อง</option><option value="อ่านได้">อ่านได้</option><option value="อ่านไม่คล่อง">อ่านไม่คล่อง</option>
        </select>
        <label class="block text-sm font-bold mb-2">เลขผู้เข้าสอบ (3 หลักท้าย)</label>
        <div class="flex gap-3">
          <div class="bg-blue-600 text-white px-5 py-2.5 rounded-xl font-bold text-xl">${prefix || '--'}</div>
          <input id="swal-seq" type="text" maxlength="3" class="w-full px-4 py-2.5 border rounded-xl text-center font-bold text-xl focus:ring-2 focus:ring-blue-500 outline-none" placeholder="001" oninput="this.value=this.value.replace(/[^0-9]/g,'')">
        </div>
      </div>`,
    showCancelButton: true, confirmButtonColor: '#10b981', confirmButtonText: 'ยืนยันอนุมัติ', cancelButtonText: 'ยกเลิก',
    preConfirm: () => {
      const reading = document.getElementById('swal-reading').value;
      const seq = document.getElementById('swal-seq').value.trim();
      if (!reading) { Swal.showValidationMessage('เลือกผลการอ่าน'); return false; }
      if (seq.length !== 3) { Swal.showValidationMessage('กรอกเลข 3 หลัก'); return false; }
      return { reading, code: (prefix || '') + seq };
    }
  }).then(async (r) => {
    if (!r.isConfirmed) return;
    Swal.fire({ title:'กำลังอนุมัติ...', allowOutsideClick:false, didOpen:()=>Swal.showLoading() });
    try {
      await App.updateStatus(appId, 'APPROVED', r.value.code, r.value.reading, user.name);
      closeAppModal(); await loadAll();
      Swal.fire({ icon:'success', title:'อนุมัติแล้ว', timer:1200, showConfirmButton:false });
    } catch (e) { Swal.fire('ผิดพลาด', e.message, 'error'); }
  });
}

async function rejectApp(appId) {
  const { value: reason } = await Swal.fire({
    title: 'ระบุเหตุผลที่ไม่อนุมัติ',
    input: 'textarea',
    inputPlaceholder: 'เช่น เอกสารไม่ครบ, ผลการเรียนไม่ถึงเกณฑ์ ฯลฯ',
    showCancelButton: true,
    confirmButtonColor: '#e11d48',
    confirmButtonText: 'ยืนยันไม่อนุมัติ',
    cancelButtonText: 'ยกเลิก',
    inputValidator: (value) => { if (!value) return 'กรุณากรอกเหตุผล'; }
  });

  if (!reason) return;
  
  try {
    await App.updateStatus(appId, 'REJECTED', '', '', user.name, reason);
    closeAppModal(); 
    await loadAll();
    Swal.fire({ icon:'success', title:'บันทึกผลการไม่อนุมัติแล้ว', timer:1500, showConfirmButton:false });
  } catch (e) { Swal.fire('ผิดพลาด', e.message, 'error'); }
}

async function removeApp(appId) {
  const r = await Swal.fire({ title:'ลบใบสมัครถาวร?', icon:'warning', showCancelButton:true, confirmButtonColor:'#e11d48', confirmButtonText:'ลบ', cancelButtonText:'ยกเลิก' });
  if (!r.isConfirmed) return;
  try { await App.delete(appId, user.name); await loadAll(); } 
  catch (e) { Swal.fire('ผิดพลาด', e.message, 'error'); }
}