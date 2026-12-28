// ============================================================
// admin.js — ระบบจัดการหลังบ้าน (Dashboard / ตาราง / Modal / PDF)
// ============================================================
const user = Auth.requireAuth(['ADMIN', 'SUPERUSER']);
let allData = [];
let selected = new Set();   // app_id ที่ติ๊กเลือก (ข้ามหน้า/ตัวกรองได้)
let dt = null;
let currentGradeFilter = 'ม.1'; // ค่าเริ่มต้น
let currentApp = null;

if (user) {
  const adminNameEl = document.getElementById('adminName');
  if (adminNameEl) adminNameEl.textContent = user.name || user.citizen_id;
  const roleEl = document.getElementById('adminRole');
  if (roleEl) roleEl.textContent = user.role === 'SUPERUSER' ? 'Super Admin' : 'ผู้ดูแลระบบ';

  // ซ่อนเมนูสำหรับ ADMIN ทั่วไป
  if (user.role !== 'SUPERUSER') {
    document.querySelectorAll('[data-super-only]').forEach(el => el.style.display = 'none');
  }

  loadAll();
}

async function loadAll() {
  try {
    allData = await App.getAll();
    const ids = new Set(allData.map(a => a.app_id));
    selected.forEach(id => { if (!ids.has(id)) selected.delete(id); });
    renderStats();
    renderTable();
  } catch (e) { Swal.fire('ผิดพลาด', e.message, 'error'); }
}

const gradeOf = r => (r.grade_level || 'ม.1');

function renderStats() {
  const c = { Total: [0, 0], Pending: [0, 0], Approved: [0, 0], Rejected: [0, 0] };   // [ม.1, ม.4]
  allData.forEach(r => {
    const g = gradeOf(r) === 'ม.4' ? 1 : 0;
    c.Total[g]++;
    if (r.status === 'PENDING') c.Pending[g]++;
    else if (r.status === 'APPROVED') c.Approved[g]++;
    else if (r.status === 'REJECTED') c.Rejected[g]++;
  });
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  Object.entries(c).forEach(([k, [m1, m4]]) => { set('stat' + k, m1 + m4); set('stat' + k + 'M1', m1); set('stat' + k + 'M4', m4); });
  renderGradeCards();
  renderCharts();
}

// การ์ดสรุปแยกระดับชั้นรายวัน (นับผู้สมัครทุกสถานะ ตามวันที่สมัคร)
const REPORT_DAYS = ['2027-02-18', '2027-02-19', '2027-02-20', '2027-02-21', '2027-02-22'];   // 18–22 ก.พ. 2570

function renderGradeCards() {
  const zone = r => String(r.zone_type || '').trim();
  const school = r => String(r.old_school || '').replace(/\s+/g, '');
  const isSame = r => school(r).includes('ไร่ขิงวิทยา');
  const gender = [['ชาย', r => genderOf(r) === 'M'], ['หญิง', r => genderOf(r) === 'F']];
  // [ชื่อแถว, เงื่อนไข, แสดงเฉพาะเมื่อมีข้อมูล]
  const groups = {
    M1: ['ม.1', [...gender,
      ['ในเขต', r => zone(r) === 'ในเขต'], ['นอกเขต', r => zone(r) === 'นอกเขต'],
      ['ไม่ระบุเพศ', r => !genderOf(r), true], ['ไม่ระบุเขต', r => !['ในเขต', 'นอกเขต'].includes(zone(r)), true]]],
    M4: ['ม.4', [...gender,
      ['โรงเรียนเดิม', isSame], ['โรงเรียนอื่น', r => school(r) && !isSame(r)],
      ['ไม่ระบุเพศ', r => !genderOf(r), true], ['ไม่ระบุโรงเรียน', r => !school(r), true]]],
  };
  const dateOf = r => { const d = new Date(r.created_at); return r.created_at && !isNaN(d) ? dayKey(d) : ''; };
  const headers = REPORT_DAYS.map(k => { const [, m, d] = k.split('-').map(Number); return `${d} ${TH_MON[m - 1]}`; });

  Object.entries(groups).forEach(([k, [grade, rows]]) => {
    const table = document.getElementById(`grp${k}Table`);
    if (!table) return;
    const all = allData.filter(r => gradeOf(r) === grade);
    const byDay = REPORT_DAYS.map(day => all.filter(r => dateOf(r) === day));
    const inRange = byDay.flat();

    const line = (label, fn) => {
      const cells = [...byDay.map(list => list.filter(fn).length), inRange.filter(fn).length];
      return `<tr><td>${label}</td>${cells.map(n => `<td>${n || '–'}</td>`).join('')}</tr>`;
    };
    const body = rows.filter(([, fn, optional]) => !optional || inRange.some(fn)).map(([label, fn]) => line(label, fn));
    body.push(line('รวมสมัคร', () => true));
    table.innerHTML = `<thead><tr><th>รายการ</th>${headers.map(h => `<th>${h}</th>`).join('')}<th>รวม</th></tr></thead><tbody>${body.join('')}</tbody>`;

    // แจ้งจำนวนใบสมัครที่อยู่นอกช่วงวัน เพื่อไม่ให้ยอดหายโดยไม่รู้ตัว
    const outside = all.length - inRange.length;
    const note = document.getElementById(`grp${k}Outside`);
    note.textContent = `มีใบสมัคร ${grade} อีก ${outside} รายการที่สมัครนอกช่วง 18–22 ก.พ. 2570 (ไม่นับในตาราง)`;
    note.classList.toggle('hidden', !outside);
  });
}

// ============================================================
// Charts (Chart.js)
// ============================================================
const charts = {};
const TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function dailyCounts(grade) {
  const map = new Map();
  allData.filter(r => gradeOf(r) === grade && r.created_at).forEach(r => {
    const d = new Date(r.created_at); if (isNaN(d)) return;
    const k = dayKey(d); map.set(k, (map.get(k) || 0) + 1);
  });
  if (!map.size) return { labels: [], titles: [], data: [] };
  const keys = [...map.keys()].sort();
  const end = new Date(keys[keys.length - 1] + 'T00:00:00');
  let start = new Date(keys[0] + 'T00:00:00');
  const cap = new Date(end); cap.setDate(cap.getDate() - 44);
  if (start < cap) start = cap;
  const labels = [], titles = [], data = [];
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    labels.push(`${d.getDate()} ${TH_MON[d.getMonth()]}`);
    titles.push(`${d.getDate()} ${TH_MON[d.getMonth()]} ${d.getFullYear() + 543}`);
    data.push(map.get(dayKey(d)) || 0);
  }
  return { labels, titles, data };
}

function upsertChart(key, canvasId, config) {
  if (charts[key]) { charts[key].destroy(); }
  charts[key] = new Chart(document.getElementById(canvasId), config);
}

function barConfig(grade, color) {
  const { labels, titles, data } = dailyCounts(grade);
  return {
    type: 'bar',
    data: { labels, datasets: [{ label: `ผู้สมัคร ${grade}`, data, backgroundColor: color, borderRadius: 6, maxBarThickness: 36 }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { title: items => titles[items[0].dataIndex], label: i => ` ${i.parsed.y} ใบสมัคร` } }
      },
      scales: {
        x: { grid: { display: false }, ticks: { maxRotation: 60, autoSkip: true, font: { size: 11 } } },
        y: { beginAtZero: true, ticks: { precision: 0, stepSize: 1 }, grid: { color: document.documentElement.classList.contains('dark') ? '#374151' : '#f2f4f7' } }
      }
    }
  };
}

function renderCharts() {
  if (typeof Chart === 'undefined') return;
  Chart.defaults.font.family = "'Anuphan', sans-serif";
  const isDark = document.documentElement.classList.contains('dark');
  Chart.defaults.color = isDark ? '#9CA3AF' : '#667085';

  [['M1', 'ม.1', Theme.rgb(600)], ['M4', 'ม.4', Theme.rgb(400)]].forEach(([k, grade, color]) => {
    const cfg = barConfig(grade, color);
    document.getElementById('empty' + k).classList.toggle('hidden', cfg.data.labels.length > 0);
    upsertChart('bar' + k, 'chart' + k, cfg);
  });

  // Doughnut: อนุมัติแล้ว/รอตรวจสอบ แยก ม.1 ม.4
  const cnt = (g, st) => allData.filter(r => gradeOf(r) === g && r.status === st).length;
  const parts = [
    ['อนุมัติแล้ว ม.1', cnt('ม.1', 'APPROVED'), '#12b76a'],
    ['รอตรวจสอบ ม.1', cnt('ม.1', 'PENDING'), '#f79009'],
    ['อนุมัติแล้ว ม.4', cnt('ม.4', 'APPROVED'), Theme.rgb(400)],
    ['รอตรวจสอบ ม.4', cnt('ม.4', 'PENDING'), '#7a5af8'],
  ];
  const total = parts.reduce((n, p) => n + p[1], 0);
  document.getElementById('emptyStatus').classList.toggle('hidden', total > 0);
  const centerText = {
    id: 'centerText',
    afterDraw(chart) {
      if (!total) return;
      const { ctx, chartArea: a } = chart;
      const x = (a.left + a.right) / 2, y = (a.top + a.bottom) / 2;
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = isDark ? '#F3F4F6' : '#101828'; ctx.font = "700 26px 'Anuphan', sans-serif"; ctx.fillText(total, x, y - 8);
      ctx.fillStyle = isDark ? '#9CA3AF' : '#667085'; ctx.font = "400 12px 'Anuphan', sans-serif"; ctx.fillText('รายการ', x, y + 14);
      ctx.restore();
    }
  };
  upsertChart('status', 'chartStatus', {
    type: 'doughnut',
    data: { labels: parts.map(p => `${p[0]} (${p[1]})`), datasets: [{ data: parts.map(p => p[1]), backgroundColor: parts.map(p => p[2]), borderWidth: 2, borderColor: isDark ? '#1F2937' : '#fff' }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '62%', plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, boxHeight: 12, padding: 12, font: { size: 12 } } } } },
    plugins: [centerText]
  });
}

// วาดกราฟใหม่เมื่อผู้ใช้เปลี่ยนสีธีม / โหมดสว่าง-มืด
window.addEventListener('themechange', () => { if (allData && allData.length) renderCharts(); });

// ฟังก์ชันสลับแท็บ ม.1 / ม.4
function filterTable(grade) {
  currentGradeFilter = grade;
  document.getElementById('tab-m1').className = grade === 'ม.1' ? 'px-4 py-1.5 rounded-lg font-medium text-sm bg-blue-600 text-white transition-colors' : 'px-4 py-1.5 rounded-lg font-medium text-sm bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors';
  document.getElementById('tab-m4').className = grade === 'ม.4' ? 'px-4 py-1.5 rounded-lg font-medium text-sm bg-blue-600 text-white transition-colors' : 'px-4 py-1.5 rounded-lg font-medium text-sm bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors';

  if (dt) dt.clear().rows.add(buildRows()).draw();
}

function buildRows() {
  const filtered = allData.filter(r => (r.grade_level || 'ม.1') === currentGradeFilter);
  return filtered.map(r => ({
    app_id: r.app_id,
    citizen_id: r.citizen_id,
    full_name: `${r.prefix || ''}${r.first_name} ${r.last_name}`.trim(),
    zone_type: r.zone_type || '-',
    created_at: r.created_at,
    status: r.status,
    exam_result: r.exam_result || null,
    exam_pos: (r.exam_room || r.exam_seat) ? `${r.exam_room || '-'} / ${r.exam_seat || '-'}` : '-',
    confirm_status: r.exam_result === 'PASS' ? (r.confirm_status || null) : null,
    student_code: r.student_code || '-',
    pdf_url: r.pdf_url || '',
    card_pdf_url: r.card_pdf_url || '', // 🆕 รองรับไฟล์บัตร
    _raw: r,
  }));
}

const escT = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function renderTable() {
  const rows = buildRows();

  if ($.fn.DataTable.isDataTable('#appsTable')) {
    dt.clear().rows.add(rows).draw(false);
    return;
  }

  dt = $('#appsTable').DataTable({
    data: rows,
    columns: [
      {
        data: null, orderable: false, searchable: false, render: (d, t, row) =>
          `<input type="checkbox" class="row-chk w-4 h-4 accent-blue-600 cursor-pointer" data-id="${row.app_id}" ${selected.has(row.app_id) ? 'checked' : ''}>`
      },
      { data: 'student_code', render: d => d !== '-' ? `<span class="font-bold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-md">${d}</span>` : '<span class="text-gray-400">-</span>' },
      { data: 'citizen_id' },
      {
        data: 'full_name', render: (d, t, row) => t !== 'display' ? d :
          `<span class="font-medium text-gray-900">${escT(d)}</span>`
      },
      // { data: 'zone_type' },
      { data: 'created_at', render: d => `<span class="text-xs text-gray-500">${Utils.formatThaiDate(d)}</span>` },
      {
        data: 'status',
        render: d => {
          if (d === 'APPROVED') return '<span class="px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-600 border border-emerald-100">อนุมัติ</span>';
          if (d === 'REJECTED') return '<span class="px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-600 border border-rose-100">ไม่อนุมัติ</span>';
          return '<span class="px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-600 border border-amber-100">รอตรวจ</span>';
        }
      },
      { data: 'exam_pos', render: d => d === '-' ? '<span class="text-gray-300">-</span>' : `<span class="text-sm font-medium text-gray-700 whitespace-nowrap">${escT(d)}</span>` },
      { data: 'exam_result', render: (d, t, row) => t === 'display' ? Utils.resultBadge(row._raw) : Utils.resultText(row._raw) },
      { data: 'confirm_status', render: (d, t) => t === 'display' ? Utils.confirmBadge(d) : Utils.confirmText(d) },
      {
        data: null, orderable: false, render: (d, t, row) => {
          const hasPdf = /^https:\/\//.test(row.pdf_url || '');
          const hasCard = /^https:\/\//.test(row.card_pdf_url || '');

          let pdfBtns = '';
          if (hasPdf || hasCard) {
            // มีไฟล์อย่างน้อย 1 อย่าง → แสดงปุ่ม ดู และ สร้างใหม่
            pdfBtns = `
              <button class="w-8 h-8 rounded-lg bg-gray-50 hover:bg-emerald-100 text-gray-500 hover:text-emerald-600 transition-colors" onclick="handlePdfAction('${row.app_id}', 'view')" title="ดูไฟล์ PDF"><i class="fa-solid fa-eye"></i></button>
              <button class="w-8 h-8 rounded-lg bg-gray-50 hover:bg-amber-100 text-gray-500 hover:text-amber-600 transition-colors" onclick="handlePdfAction('${row.app_id}', 'generate')" title="สร้าง/พิมพ์ PDF ใหม่"><i class="fa-solid fa-rotate"></i></button>
            `;
          } else {
            // ยังไม่มีไฟล์เลย → แสดงปุ่มพิมพ์
            pdfBtns = `
              <button class="w-8 h-8 rounded-lg bg-gray-50 hover:bg-emerald-100 text-gray-500 hover:text-emerald-600 transition-colors" onclick="handlePdfAction('${row.app_id}', 'print')" title="พิมพ์ PDF"><i class="fa-solid fa-print"></i></button>
            `;
          }

          let h = `<div class="flex gap-2 justify-center">
            <button class="w-8 h-8 rounded-lg bg-gray-50 hover:bg-blue-100 text-gray-500 hover:text-blue-600 transition-colors" onclick="openView('${row.app_id}')" title="ดู/แก้ไข"><i class="fa-solid fa-pen"></i></button>
            ${pdfBtns}`;
          if (user.role === 'SUPERUSER') h += `<button class="w-8 h-8 rounded-lg bg-gray-50 hover:bg-rose-100 text-gray-500 hover:text-rose-600 transition-colors" onclick="removeApp('${row.app_id}')" title="ลบ"><i class="fa-solid fa-trash"></i></button>`;
          return h + '</div>';
        }
      },
    ],
    responsive: {
      details: {
        type: 'inline', // แสดงปุ่มกางรายละเอียดแบบ inline (ไม่ดันตาราง)
        target: 0       // ซ่อนข้อมูลอื่นไว้ในปุ่ม "+" (ช่องแรกคือ Checkbox)
      }
    },
    columnDefs: [
      { responsivePriority: 1, targets: -1 }, // 🎯 ตรึง "จัดการ"
      { responsivePriority: 2, targets: 3 },  // ตรึง "ชื่อ-สกุล" (สำคัญรองลงมา)
      { responsivePriority: 3, targets: 1 }   // ตรึง "เลขสอบ"
    ],
    order: [[5, 'desc']],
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

  // ปุ่ม Excel (เลือกระดับชั้น ส่งออกทุกฟิลด์) / พิมพ์ (เฉพาะคอลัมน์ในตาราง)
  const exp = { columns: [1, 2, 3, 4, 5, 6, 7, 8, 9] };
  const Btn = DataTable.Buttons || $.fn.dataTable.Buttons;
  new Btn(dt, {
    buttons: [
      { text: '<i class="fa-solid fa-file-excel"></i> Excel', action: () => exportExcelByGrade(), className: 'bg-emerald-600 hover:bg-emerald-700 text-white px-4 h-10 rounded-lg text-sm font-medium' },
      { extend: 'print', text: '<i class="fa-solid fa-print"></i> พิมพ์', exportOptions: exp, className: 'bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 px-4 h-10 rounded-lg text-sm font-medium' }
    ]
  });
  dt.buttons().container().appendTo('#exportBox');

  bindBulkEvents();
}

// ============================================================
// ส่งออก Excel แยกระดับชั้น (ทุกฟิลด์ + คอลัมน์เพศ)
// ============================================================
// ลำดับและชื่อหัวคอลัมน์ — ฟิลด์ใหม่ในฐานข้อมูลที่ไม่อยู่ในรายการนี้จะถูกต่อท้ายให้อัตโนมัติ
const EXPORT_COLUMNS = [
  ['app_id', 'รหัสใบสมัคร'], ['student_code', 'เลขประจำตัวผู้เข้าสอบ'], ['grade_level', 'ระดับชั้น'], ['room_type', 'ห้องเรียน'], ['zone_type', 'เขตพื้นที่'],
  ['prefix', 'คำนำหน้า'], ['first_name', 'ชื่อ'], ['last_name', 'นามสกุล'], ['_male', 'ชาย'], ['_female', 'หญิง'],
  ['citizen_id', 'เลขบัตรประชาชน'], ['dob', 'วันเกิด'], ['race', 'เชื้อชาติ'], ['nationality', 'สัญชาติ'], ['religion', 'ศาสนา'], ['student_phone', 'โทรศัพท์นักเรียน'],
  ['house_no', 'บ้านเลขที่ (ทะเบียนบ้าน)'], ['moo', 'หมู่'], ['soi', 'ถนน/ซอย'], ['sub_district', 'ตำบล'], ['district', 'อำเภอ'], ['province', 'จังหวัด'], ['zipcode', 'รหัสไปรษณีย์'],
  ['current_house_no', 'บ้านเลขที่ (ปัจจุบัน)'], ['current_moo', 'หมู่ (ปัจจุบัน)'], ['current_soi', 'ถนน/ซอย (ปัจจุบัน)'], ['current_sub_district', 'ตำบล (ปัจจุบัน)'], ['current_district', 'อำเภอ (ปัจจุบัน)'], ['current_province', 'จังหวัด (ปัจจุบัน)'], ['current_zipcode', 'รหัสไปรษณีย์ (ปัจจุบัน)'],
  ['old_school', 'โรงเรียนเดิม'], ['old_school_type', 'ประเภทโรงเรียนเดิม'], ['old_school_sub_district', 'ตำบล (ร.ร.เดิม)'], ['old_school_district', 'อำเภอ (ร.ร.เดิม)'], ['old_school_province', 'จังหวัด (ร.ร.เดิม)'], ['old_school_zipcode', 'รหัสไปรษณีย์ (ร.ร.เดิม)'],
  ['gpa_total', 'GPA รวม'], ['gpa_math', 'GPA คณิตศาสตร์'], ['gpa_science', 'GPA วิทยาศาสตร์'], ['gpa_english', 'GPA ภาษาอังกฤษ'],
  ['father_name', 'ชื่อ-สกุล บิดา'], ['father_job', 'อาชีพบิดา'], ['father_income', 'รายได้บิดา/ปี'], ['father_phone', 'โทรศัพท์บิดา'],
  ['mother_name', 'ชื่อ-สกุล มารดา'], ['mother_job', 'อาชีพมารดา'], ['mother_income', 'รายได้มารดา/ปี'], ['mother_phone', 'โทรศัพท์มารดา'],
  ['parent_name', 'ชื่อ-สกุล ผู้ปกครอง'], ['parent_job', 'อาชีพผู้ปกครอง'], ['parent_relation', 'ความเกี่ยวข้อง'], ['parent_income', 'รายได้ผู้ปกครอง/ปี'], ['parent_phone', 'โทรศัพท์ผู้ปกครอง'],
  ['status', 'สถานะใบสมัคร'], ['reject_reason', 'เหตุผลที่ไม่อนุมัติ'], ['exam_room', 'ห้องสอบที่'], ['exam_seat', 'ลำดับที่นั่งสอบ'],
  ['exam_result', 'ผลสอบ'], ['reserve_no', 'สำรองลำดับที่'], ['exam_result_at', 'วันที่บันทึกผลสอบ'], ['confirm_status', 'การยืนยันสิทธิ์'], ['confirm_at', 'วันที่ยืนยัน/สละสิทธิ์'],
  ['photo_url', 'ลิงก์รูปนักเรียน'], ['id_card_url', 'ลิงก์รูปบัตรประชาชน'], ['transcript_url', 'ลิงก์ใบรับรองผลการเรียน'], ['pdf_url', 'ลิงก์ใบสมัคร PDF'], ['card_pdf_url', 'ลิงก์บัตรประจำตัวผู้เข้าสอบ PDF'],
  ['recorded_by', 'ผู้บันทึกล่าสุด'], ['created_at', 'วันที่สมัคร'], ['updated_at', 'อัปเดตล่าสุด'],
];
const EXPORT_SKIP = ['photo_thumb'];   // รูปย่อแบบ base64 ไม่ใช่ข้อมูลที่อ่านได้
const MALE_PREFIXES = ['เด็กชาย', 'นาย'];
const FEMALE_PREFIXES = ['เด็กหญิง', 'นางสาว', 'นาง'];

function genderOf(r) {
  const p = String(r.prefix || '').trim();
  if (MALE_PREFIXES.includes(p)) return 'M';
  if (FEMALE_PREFIXES.includes(p)) return 'F';
  return '';
}

function exportValue(key, r) {
  if (key === '_male') return genderOf(r) === 'M' ? 1 : '';
  if (key === '_female') return genderOf(r) === 'F' ? 1 : '';
  if (key === 'grade_level') return gradeOf(r);
  const v = r[key];
  if (v == null || v === '') return '';
  if (key === 'status') return { PENDING: 'รอตรวจสอบ', APPROVED: 'อนุมัติแล้ว', REJECTED: 'ไม่อนุมัติ' }[v] || v;
  if (key === 'exam_result') return { PASS: 'ผ่าน', FAIL: 'ไม่ผ่าน', RESERVE: 'สำรอง' }[v] || v;
  if (key === 'confirm_status') return Utils.confirmText(v) || v;
  if (key === 'dob') {
    const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}/${m[2]}/${Number(m[1]) + 543}` : v;
  }
  if (['created_at', 'updated_at', 'exam_result_at', 'confirm_at'].includes(key)) return Utils.formatThaiDateTime(v);
  return typeof v === 'object' ? JSON.stringify(v) : v;   // ข้อความคงเป็นข้อความ เลข 0 นำหน้าไม่หาย
}

// ดึงใหม่จากฐานข้อมูลทีละหน้า (Supabase จำกัดจำนวนแถวต่อครั้ง ค่าเริ่มต้น 1,000)
async function fetchAllForExport() {
  const all = [];
  for (;;) {
    const { data, error } = await sb.from('applications').select('*')
      .order('created_at', { ascending: true }).order('app_id', { ascending: true })
      .range(all.length, all.length + 999);
    if (error) throw new Error(error.message);
    if (!data || !data.length) return all;
    all.push(...data);
  }
}

async function exportExcelByGrade() {
  const choice = await Swal.fire({
    title: 'ส่งออก Excel',
    text: 'เลือกระดับชั้นที่ต้องการส่งออก',
    icon: 'question',
    input: 'radio',
    inputOptions: { 'ม.1': 'ม.1', 'ม.4': 'ม.4' },
    inputValue: currentGradeFilter,
    inputValidator: v => v ? undefined : 'กรุณาเลือกระดับชั้น',
    showCancelButton: true,
    confirmButtonText: 'ส่งออก',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#059669',
  });
  if (!choice.isConfirmed) return;
  const grade = choice.value;

  try {
    Swal.fire({ title: 'กำลังเตรียมไฟล์...', allowOutsideClick: false, allowEscapeKey: false, didOpen: () => Swal.showLoading() });
    const [all] = await Promise.all([fetchAllForExport(), loadXLSX()]);
    const list = all.filter(r => gradeOf(r) === grade)
      .sort((a, b) => String(a.student_code || '\uffff').localeCompare(String(b.student_code || '\uffff')));   // ยังไม่มีเลขสอบอยู่ท้าย
    if (!list.length) return Swal.fire('ไม่มีข้อมูล', `ยังไม่มีผู้สมัคร ${grade}`, 'info');

    const keys = new Set(list.flatMap(r => Object.keys(r)));
    const known = new Set(EXPORT_COLUMNS.map(c => c[0]));
    const cols = [
      ...EXPORT_COLUMNS.filter(([k]) => k.startsWith('_') || keys.has(k)),
      ...[...keys].filter(k => !known.has(k) && !EXPORT_SKIP.includes(k)).map(k => [k, k]),
    ];
    const rows = [
      ['ลำดับ', ...cols.map(c => c[1])],
      ...list.map((r, i) => [i + 1, ...cols.map(([k]) => exportValue(k, r))]),
    ];

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = rows[0].map((h, i) => ({
      wch: Math.min(45, rows.reduce((w, row) => Math.max(w, String(row[i]).length), 4) + 2)
    }));
    ws['!autofilter'] = { ref: ws['!ref'] };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, grade.replace('.', ''));
    XLSX.writeFile(wb, `ผู้สมัคร_${grade.replace('.', '')}_${CONFIG.SCHOOL_YEAR}_${dayKey(new Date())}.xlsx`);

    const male = list.filter(r => genderOf(r) === 'M').length;
    const female = list.filter(r => genderOf(r) === 'F').length;
    const other = list.length - male - female;
    Swal.fire('ส่งออกสำเร็จ', `${grade} จำนวน ${list.length} คน (ชาย ${male} / หญิง ${female}${other ? ` / ไม่ระบุ ${other}` : ''})`, 'success');
  } catch (e) {
    Swal.fire('ส่งออกไม่สำเร็จ', e.message, 'error');
  }
}

let pdfRefreshPending = false;
// Helper สำหรับเปิดหน้า admin-print โดยตรง (ใช้ใน Modal หรือ ลิงก์อื่นๆ)
function printApp(id, type = 'application') {
  pdfRefreshPending = true;
  window.open('admin-print.html?id=' + encodeURIComponent(id) + '&type=' + encodeURIComponent(type), '_blank');
}

// เมื่อกลับมาที่หน้านี้หลังสร้าง PDF ให้โหลดข้อมูลใหม่
window.addEventListener('focus', () => {
  if (!pdfRefreshPending) return;
  pdfRefreshPending = false;
  setTimeout(loadAll, 800);
});

// ============================================================
// 🎯 จัดการ PDF (ใบสมัคร / บัตรประจำตัว) — เมนูเลือก
// ============================================================
async function handlePdfAction(appId, action) {
  const app = allData.find(a => a.app_id === appId);
  if (!app) return;

  const hasPdf = /^https:\/\//.test(app.pdf_url || '');
  const hasCard = /^https:\/\//.test(app.card_pdf_url || '');
  const canCard = app.status === 'APPROVED' && !!app.student_code;

  let choices = [];

  // 1. ดูไฟล์
  if (action === 'view') {
    if (hasPdf) choices.push({ text: 'ดูใบสมัคร (PDF)', icon: 'fa-file-pdf', url: app.pdf_url, color: 'text-blue-500' });
    if (hasCard) choices.push({ text: 'ดูบัตรประจำตัว (PDF)', icon: 'fa-id-card', url: app.card_pdf_url, color: 'text-indigo-500' });

    if (choices.length === 0) {
      return Swal.fire('ไม่มีไฟล์', 'ยังไม่มีการสร้างไฟล์ PDF สำหรับใบสมัครนี้', 'info');
    }
  }
  // 2. สร้างใหม่ / พิมพ์
  else if (action === 'generate' || action === 'print') {
    choices.push({ text: 'พิมพ์ใบสมัคร', icon: 'fa-file-pdf', type: 'application', color: 'text-blue-500' });
    if (canCard) {
      choices.push({ text: 'พิมพ์บัตรประจำตัว', icon: 'fa-id-card', type: 'card', color: 'text-indigo-500' });
    }
  }

  // ถ้ามีตัวเลือกเดียว (เช่น ไม่มีบัตร หรือดูได้แค่ไฟล์เดียว) → ทำงานทันที
  if (choices.length === 1) {
    return runPdfChoice(appId, choices[0]);
  }

  // ถ้ามีหลายตัวเลือก → เด้งเมนูให้เลือก
  const btnHtml = choices.map((c, i) => `
    <button onclick="Swal.close(); runPdfChoice('${appId}', window._pdfChoices[${i}])" 
            class="w-full flex items-center gap-3 p-3 bg-white hover:bg-blue-50 border border-gray-200 hover:border-blue-300 rounded-xl transition-colors text-left font-bold text-gray-700 hover:text-blue-700 shadow-sm mb-2">
      <div class="w-8 h-8 rounded-lg bg-gray-50 flex items-center justify-center shadow-sm">
        <i class="fa-solid ${c.icon} ${c.color}"></i>
      </div>
      ${c.text}
    </button>
  `).join('');

  window._pdfChoices = choices;

  Swal.fire({
    title: action === 'view' ? 'เลือกเอกสารที่ต้องการดู' : 'เลือกเอกสารที่ต้องการพิมพ์',
    html: `<div class="mt-4 flex flex-col">${btnHtml}</div>`,
    showConfirmButton: false,
    showCancelButton: true,
    cancelButtonText: 'ยกเลิก',
    width: 400
  });
}

function runPdfChoice(appId, choice) {
  if (choice.url) {
    window.open(choice.url, '_blank', 'noopener');
  } else if (choice.type) {
    printApp(appId, choice.type);
  }
}

// ============================================================
// Modal ดู/แก้ไข — แสดงทุกฟิลด์ + ลิงก์ไฟล์
// ============================================================
const FIELD_GROUPS = [
  { t: '1. ข้อมูลการสมัคร', f: [['grade_level', 'ระดับชั้น', 'select', ['ม.1', 'ม.4']], ['zone_type', 'เขตพื้นที่', 'select', ['', 'ในเขต', 'นอกเขต']], ['room_type', 'ห้องเรียน']] },
  {
    t: '2. ข้อมูลผู้สมัคร', f: [['prefix', 'คำนำหน้า', 'select', ['', 'เด็กชาย', 'เด็กหญิง', 'นาย', 'นางสาว']], ['first_name', 'ชื่อ'], ['last_name', 'นามสกุล'], ['citizen_id', 'เลขบัตรประชาชน'],
    ['dob', 'วันเกิด', 'date'], ['race', 'เชื้อชาติ'], ['nationality', 'สัญชาติ'], ['religion', 'ศาสนา']]
  },
  {
    t: '3. ที่อยู่ตามทะเบียนบ้าน', f: [['house_no', 'เลขที่'], ['moo', 'หมู่'], ['soi', 'ถนน/ซอย'], ['student_phone', 'โทรศัพท์นักเรียน'],
    ['sub_district', 'ตำบล'], ['district', 'อำเภอ'], ['province', 'จังหวัด'], ['zipcode', 'รหัสไปรษณีย์']]
  },
  {
    t: '4. ที่อยู่ปัจจุบัน', f: [['current_house_no', 'เลขที่'], ['current_moo', 'หมู่'], ['current_soi', 'ถนน/ซอย'], ['current_zipcode', 'รหัสไปรษณีย์'],
    ['current_sub_district', 'ตำบล'], ['current_district', 'อำเภอ'], ['current_province', 'จังหวัด']]
  },
  {
    t: '5. โรงเรียนเดิมและผลการเรียน', f: [['old_school', 'โรงเรียนเดิม'], ['old_school_type', 'ประเภท', 'select', ['', 'รัฐบาล', 'เอกชน']],
    ['old_school_sub_district', 'ตำบล (ร.ร.เดิม)'], ['old_school_district', 'อำเภอ (ร.ร.เดิม)'], ['old_school_province', 'จังหวัด (ร.ร.เดิม)'], ['old_school_zipcode', 'รหัสไปรษณีย์ (ร.ร.เดิม)'],
    ['gpa_total', 'GPA รวม', 'number'], ['gpa_math', 'GPA คณิตศาสตร์', 'number'], ['gpa_science', 'GPA วิทยาศาสตร์', 'number'], ['gpa_english', 'GPA ภาษาอังกฤษ', 'number']]
  },
  {
    t: '6. ข้อมูลผู้ปกครอง', f: [['father_name', 'ชื่อ-สกุล บิดา'], ['father_job', 'อาชีพบิดา', 'job'], ['father_income', 'รายได้บิดา/ปี', 'number'], ['father_phone', 'โทรศัพท์บิดา'],
    ['mother_name', 'ชื่อ-สกุล มารดา'], ['mother_job', 'อาชีพมารดา', 'job'], ['mother_income', 'รายได้มารดา/ปี', 'number'], ['mother_phone', 'โทรศัพท์มารดา'],
    ['parent_name', 'ชื่อ-สกุล ผู้ปกครอง'], ['parent_job', 'อาชีพผู้ปกครอง', 'job'], ['parent_relation', 'ความเกี่ยวข้อง', 'relation'], ['parent_income', 'รายได้ผู้ปกครอง/ปี', 'number'], ['parent_phone', 'โทรศัพท์ผู้ปกครอง']]
  },
  {
    t: '8. ผลการตรวจสอบ (เจ้าหน้าที่)', f: [['exam_room', 'ห้องสอบที่'], ['exam_seat', 'ลำดับที่นั่งสอบ'], ['student_code', 'เลขประจำตัวผู้เข้าสอบ'], ['exam_result', 'ผลสอบวัดความรู้', 'select', [['', 'ยังไม่ประกาศ'], ['PASS', 'ผ่าน'], ['FAIL', 'ไม่ผ่าน'], ['RESERVE', 'สำรอง']]],
    ['reserve_no', 'สำรองลำดับที่ (เมื่อผลสอบ = สำรอง)', 'number'], ['confirm_status', 'การยืนยันสิทธิ์ (ผู้สมัครกดเอง)', 'select', [['', 'ยังไม่ดำเนินการ'], ['CONFIRMED', 'ยืนยันสิทธิ์'], ['WAIVED', 'สละสิทธิ์']]]]
  },
];
const FILE_FIELDS = [
  ['photo_url', 'รูปนักเรียน', 'fa-user'], ['id_card_url', 'รูปบัตรประชาชน', 'fa-id-card'],
  ['transcript_url', 'ใบรับรองผลการเรียน', 'fa-file-lines'], ['pdf_url', 'ใบสมัคร PDF', 'fa-file-pdf'],
  ['card_pdf_url', 'บัตรประจำตัวผู้เข้าสอบ PDF', 'fa-id-card'], // 🆕
];
const NUM_FIELDS = ['reserve_no', 'gpa_total', 'gpa_math', 'gpa_science', 'gpa_english', 'father_income', 'mother_income', 'parent_income'];
const escH = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const INP = 'w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all';

const LOCKED_BEFORE_APPROVE = ['student_code', 'exam_room', 'exam_seat', 'exam_result', 'reserve_no', 'confirm_status'];
const isLockedField = (key, d) => LOCKED_BEFORE_APPROVE.includes(key) && d.status !== 'APPROVED';

function fieldHTML([key, label, type = 'text', opts], d) {
  let val = d[key] == null ? '' : d[key];
  const locked = isLockedField(key, d);
  if (type === 'date' && val) val = String(val).slice(0, 10);
  let input;
  if (type === 'job' || type === 'relation') {
    input = `<select id="f_${key}"></select>`;
  } else if (type === 'select') {
    const list = opts.map(o => Array.isArray(o) ? o : [o, o]);
    if (val !== '' && !list.some(([v]) => v === val)) list.push([val, val]);
    input = `<select id="f_${key}" class="${INP}${locked ? ' !bg-gray-100 !text-gray-400 cursor-not-allowed' : ''}"${locked ? ' disabled' : ''}>${list.map(([v, l]) => `<option value="${escH(v)}" ${v === val ? 'selected' : ''}>${v === '' && l === '' ? '-- ไม่ระบุ --' : escH(l)}</option>`).join('')}</select>`;
  } else if (locked) {
    input = `<input id="f_${key}" type="text" disabled class="${INP} !bg-gray-100 !text-gray-400 cursor-not-allowed" value="${escH(val)}" placeholder="${key === 'student_code' ? 'ออกอัตโนมัติเมื่อกดอนุมัติ' : 'อนุมัติก่อนจึงจะกรอกได้'}">`;
  } else {
    input = `<input id="f_${key}" type="${type === 'date' ? 'text' : type}" ${type === 'number' ? (key === 'reserve_no' ? 'step="1" min="1"' : 'step="0.01"') : ''} class="${INP}" value="${escH(val)}">`;
  }
  const hide = key === 'zone_type' && d.grade_level === 'ม.4';   // ม.4 ไม่ใช้เขตพื้นที่
  return `<div data-field="${key}"${hide ? ' class="hidden"' : ''}><label class="block text-xs font-bold text-gray-500 mb-1">${label}${locked ? ' <span class="font-normal text-gray-400">(ต้องอนุมัติใบสมัครก่อน)</span>' : ''}</label>${input}</div>`;
}

function fileLinksHTML(d) {
  return FILE_FIELDS.map(([k, label, ic]) => {
    const url = d[k];
    const ok = url && /^https:\/\//.test(url);

    let actionBtn = '';
    if (ok) {
      actionBtn = `<a href="${encodeURI(url)}" target="_blank" rel="noopener" class="text-xs text-blue-600 hover:underline"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i>เปิดไฟล์</a>`;
    } else if (k === 'pdf_url') {
      actionBtn = `<button type="button" onclick="printApp('${escH(d.app_id)}', 'application')" class="text-xs text-rose-600 hover:underline"><i class="fa-solid fa-file-pdf mr-1"></i>ยังไม่มีไฟล์ — กดเพื่อสร้าง PDF</button>`;
    } else if (k === 'card_pdf_url') {
      actionBtn = (d.status === 'APPROVED' && d.student_code)
        ? `<button type="button" onclick="printApp('${escH(d.app_id)}', 'card')" class="text-xs text-rose-600 hover:underline"><i class="fa-solid fa-file-pdf mr-1"></i>ยังไม่มีไฟล์ — กดเพื่อสร้าง PDF</button>`
        : `<p class="text-xs text-gray-400">ต้องอนุมัติก่อน</p>`;
    } else {
      actionBtn = '<p class="text-xs text-gray-400">ไม่มีไฟล์</p>';
    }

    return `<div class="border ${ok ? 'border-blue-200 bg-blue-50/40' : 'border-gray-200 bg-gray-50'} rounded-xl p-3 flex items-center gap-3">
      <div class="w-10 h-10 rounded-lg ${ok ? 'bg-blue-100 text-blue-600' : 'bg-gray-100 text-gray-400'} flex items-center justify-center shrink-0"><i class="fa-solid ${ic}"></i></div>
      <div class="min-w-0 flex-1"><p class="text-sm font-bold text-gray-700">${label}</p>${actionBtn}</div>
    </div>`;
  }).join('');
}

function buildModalHTML(d = {}) {
  const sec = t => `<div class="col-span-full border-b border-gray-100 pb-2 mt-4 first:mt-0"><h6 class="text-blue-600 font-bold">${t}</h6></div>`;
  const statusTxt = { APPROVED: 'อนุมัติแล้ว', REJECTED: 'ไม่อนุมัติ', PENDING: 'รอตรวจสอบ' }[d.status] || '-';
  let h = '<div class="grid grid-cols-2 md:grid-cols-4 gap-4">';
  FIELD_GROUPS.slice(0, 6).forEach(g => { h += sec(g.t) + g.f.map(f => fieldHTML(f, d)).join(''); });
  h += sec('7. เอกสารที่ผู้สมัครอัปโหลด') + `<div class="col-span-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">${fileLinksHTML(d)}</div>`;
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

// ---------- วิดเจ็ตใน modal: ปฏิทิน พ.ศ. / Autocomplete ที่อยู่ / TomSelect อาชีพ ----------
let modalTS = {};
const JOB_KEYS = ['father_job', 'mother_job', 'parent_job'];
let jobOptionsCache = null;

async function getJobOptions() {
  if (!jobOptionsCache) {
    try {
      const jobs = await App.getSettings('job');
      jobOptionsCache = jobs.map(j => ({ value: j.value, text: j.label || j.value }));
    } catch (e) { console.warn('โหลดอาชีพไม่สำเร็จ', e); jobOptionsCache = []; }
  }
  return jobOptionsCache;
}

async function initModalWidgets(d) {
  // 1) ปฏิทิน พ.ศ. (ใช้ตัวเดียวกับฟอร์มสมัคร)
  FormHelpers.initThaiDatePicker('#f_dob');

  // 2) Autocomplete ที่อยู่ 3 จุด
  FormHelpers.bindThailand({ sub: 'f_sub_district', dist: 'f_district', prov: 'f_province', zip: 'f_zipcode' });
  FormHelpers.bindThailand({ sub: 'f_current_sub_district', dist: 'f_current_district', prov: 'f_current_province', zip: 'f_current_zipcode' });
  FormHelpers.bindThailand({ sub: 'f_old_school_sub_district', dist: 'f_old_school_district', prov: 'f_old_school_province', zip: 'f_old_school_zipcode' });

  // 3) อาชีพ → Tom Select (ตัวเลือกจากตั้งค่าระบบ, พิมพ์เพิ่มเองได้)
  const opts = await getJobOptions();
  let relOpts = [];
  try { relOpts = (await App.getSettings('relation')).map(s => ({ value: s.value, text: s.label || s.value })); }
  catch (e) { console.warn('โหลดความเกี่ยวข้องไม่สำเร็จ', e); }
  if (!relOpts.length) relOpts = ['บิดา', 'มารดา', 'อื่นๆ'].map(v => ({ value: v, text: v }));
  Object.values(modalTS).forEach(t => { try { t.destroy(); } catch (_) { } });
  modalTS = {};
  [...JOB_KEYS, 'parent_relation'].forEach(k => {
    const el = document.getElementById('f_' + k);
    if (!el) return;
    const ts = new TomSelect(el, {
      options: (k === 'parent_relation' ? relOpts : opts).map(o => ({ ...o })), create: true, dropdownParent: 'body',
      sortField: { field: 'text', direction: 'asc' }, placeholder: k === 'parent_relation' ? 'เลือกหรือพิมพ์ความเกี่ยวข้อง...' : 'เลือกหรือพิมพ์อาชีพ...'
    });
    const v = d[k];
    if (v) { if (!ts.options[v]) ts.addOption({ value: v, text: v }); ts.setValue(v, true); }
    modalTS[k] = ts;
  });
}

async function openView(appId) {
  const d = allData.find(a => a.app_id === appId);
  if (!d) return;
  currentApp = d;
  Object.values(modalTS).forEach(t => { try { t.destroy(); } catch (_) { } });
  modalTS = {};

  document.getElementById('appModalTitle').textContent = `ใบสมัคร ${appId} (${d.grade_level || 'ม.1'})`;
  document.getElementById('appModalBody').innerHTML = buildModalHTML(d);

  const actions = document.getElementById('appModalActions');
  // เฉพาะ SUPERUSER: ปุ่มรีเซ็ตรหัสผ่านของผู้สมัครรายนี้
  const resetBtn = user.role === 'SUPERUSER'
    ? `<button class="px-5 py-2.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-sm font-bold transition-colors mr-auto" onclick="resetApplicantPw()"><i class="fa-solid fa-key mr-1"></i> รีเซ็ตรหัสผ่าน</button>`
    : '';
  let h = `${resetBtn}<button class="px-5 py-2.5 bg-white border border-gray-300 hover:bg-gray-50 rounded-xl text-sm font-bold text-gray-700 transition-colors" onclick="closeAppModal()">ปิด</button>
           <button class="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold transition-colors" onclick="saveApp()"><i class="fa-solid fa-save mr-1"></i> บันทึกการแก้ไข</button>`;
  // ตรวจสอบสิทธิ์: ถ้าเป็น SUPERUSER ให้แก้สถานะได้ตลอดเวลา
  const canEditStatus = (d.status === 'PENDING') || (user.role === 'SUPERUSER');
  if (canEditStatus) {
    h += `<button class="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-bold transition-colors" onclick="rejectApp('${appId}')"><i class="fa-solid fa-xmark mr-1"></i> ไม่อนุมัติ</button>
          <button class="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold transition-colors" onclick="approveModal('${appId}')"><i class="fa-solid fa-check mr-1"></i> อนุมัติ</button>`;
  }
  // อนุมัติไปแล้ว → ยกเลิกอนุมัติเพื่อพิจารณาใหม่ได้
  if (d.status === 'APPROVED') {
    h += `<button class="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-sm font-bold transition-colors" onclick="cancelApproval('${appId}')"><i class="fa-solid fa-rotate-left mr-1"></i> ยกเลิกอนุมัติ</button>`;
  }
  actions.innerHTML = h;
  await initModalWidgets(d);
  const gSel = document.getElementById('f_grade_level');
  if (gSel) gSel.addEventListener('change', () => {
    const z = document.querySelector('#appModalBody [data-field="zone_type"]');
    if (z) z.classList.toggle('hidden', gSel.value === 'ม.4');
  });
  document.getElementById('appModal').classList.remove('hidden');
}

// SUPERUSER: รีเซ็ตรหัสผ่านของผู้สมัครในใบสมัครที่เปิดอยู่
async function resetApplicantPw() {
  if (user.role !== 'SUPERUSER' || !currentApp) return;
  const cid = currentApp.citizen_id;
  Swal.fire({ title: 'กำลังค้นหาบัญชีผู้สมัคร...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    const rows = await Auth.searchUsers(cid);
    const p = rows.find(r => r.citizen_id === cid);
    if (!p) { Swal.fire('ไม่พบบัญชี', 'ไม่พบบัญชีผู้ใช้ของผู้สมัครรายนี้', 'warning'); return; }
    Swal.close();
    await Auth.resetPasswordDialog(p);
  } catch (e) { Swal.fire('ผิดพลาด', e.message, 'error'); }
}

function closeAppModal() { document.getElementById('appModal').classList.add('hidden'); }

function collectForm() {
  const out = {};
  FIELD_GROUPS.forEach(g => g.f.forEach(([key]) => {
    const el = document.getElementById('f_' + key);
    if (!el) return;
    if (isLockedField(key, currentApp)) return;
    let v = String(modalTS[key] ? modalTS[key].getValue() : el.value).trim();
    out[key] = v === '' ? null : (NUM_FIELDS.includes(key) ? parseFloat(v) : v);
  }));
  if (out.grade_level === 'ม.4') out.zone_type = null;
  return out;
}

async function saveApp() {
  const data = collectForm();
  if (!data.first_name || !data.last_name || !data.citizen_id) return Swal.fire('ข้อมูลไม่ครบ', 'กรุณากรอกชื่อ นามสกุล และเลขบัตรประชาชน', 'warning');
  if (data.exam_result && currentApp.status !== 'APPROVED') return Swal.fire('บันทึกผลสอบไม่ได้', 'ต้องอนุมัติใบสมัครก่อน จึงจะบันทึกผลสอบได้', 'warning');
  if (data.exam_result && !(data.student_code || currentApp.student_code)) return Swal.fire('บันทึกผลสอบไม่ได้', 'ผู้สมัครยังไม่มีเลขประจำตัวผู้เข้าสอบ', 'warning');

  if (currentApp.status === 'APPROVED') {
    if (data.exam_result === 'RESERVE') {
      if (!Number.isInteger(data.reserve_no) || data.reserve_no < 1) return Swal.fire('ข้อมูลไม่ครบ', 'ผลสอบ "สำรอง" ต้องระบุลำดับสำรองเป็นจำนวนเต็มตั้งแต่ 1', 'warning');
      const g = data.grade_level || currentApp.grade_level || 'ม.1';
      const dup = allData.find(a => a.app_id !== currentApp.app_id && gradeOf(a) === g && a.exam_result === 'RESERVE' && Number(a.reserve_no) === data.reserve_no);
      if (dup) return Swal.fire('ลำดับสำรองซ้ำ', `สำรองลำดับที่ ${data.reserve_no} ของ ${g} ถูกใช้แล้ว (${dup.student_code || dup.app_id})`, 'warning');
    } else data.reserve_no = null;
    if (data.exam_result !== 'PASS') data.confirm_status = null;
    if ((data.confirm_status || null) !== (currentApp.confirm_status || null)) data.confirm_at = data.confirm_status ? new Date().toISOString() : null;
    if ((data.exam_result || null) !== (currentApp.exam_result || null)) data.exam_result_at = data.exam_result ? new Date().toISOString() : null;
  }

  if (data.student_code && !(await Swal.fire({ title: 'ยืนยันบันทึก?', text: 'บันทึกการแก้ไขข้อมูลใบสมัครนี้', icon: 'question', showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก' })).isConfirmed) return;

  Swal.fire({ title: 'กำลังบันทึก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await App.update(currentApp.app_id, data, user.name);
    Swal.close(); closeAppModal(); await loadAll();
    Swal.fire({ icon: 'success', title: 'บันทึกแล้ว', timer: 1200, showConfirmButton: false });
  } catch (e) { Swal.fire('ผิดพลาด', e.message, 'error'); }
}

async function approveModal(appId) {
  const d = allData.find(a => a.app_id === appId);
  if (!d) return;
  const grade = d.grade_level || 'ม.1';
  // ออกเลขอัตโนมัติ
  let code = d.student_code || '';
  if (!code) {
    try { code = await App.nextStudentCode(grade); }
    catch (e) { return Swal.fire('ผิดพลาด', 'ออกเลขประจำตัวผู้เข้าสอบไม่สำเร็จ: ' + e.message, 'error'); }
  }

  const r = await Swal.fire({
    title: 'อนุมัติใบสมัคร',
    html: `
      <div class="text-left mt-4">
        <label class="block text-sm font-bold mb-2">เลขประจำตัวผู้เข้าสอบ <span class="text-xs font-normal text-gray-500">(ออกอัตโนมัติ)</span></label>
        <div class="bg-blue-50 text-blue-700 border border-blue-200 px-4 py-3 rounded-xl font-bold text-xl text-center">${escH(code)}</div>
        <div class="grid grid-cols-2 gap-3 mt-4">
          <div><label class="block text-sm font-bold mb-2">ห้องสอบที่</label>
            <input id="swal-room" class="w-full px-4 py-2.5 border rounded-xl focus:ring-2 focus:ring-blue-500 outline-none" placeholder="เช่น 1, 2" value="${escH(d.exam_room || '')}"></div>
          <div><label class="block text-sm font-bold mb-2">ลำดับที่นั่งสอบ</label>
            <input id="swal-seat" class="w-full px-4 py-2.5 border rounded-xl focus:ring-2 focus:ring-blue-500 outline-none" placeholder="เช่น 1, 2, 3" value="${escH(d.exam_seat || '')}"></div>
        </div>
        <p class="text-xs text-gray-500 mt-2">ไม่บังคับกรอก — แก้ไขภายหลังได้ที่หน้าแก้ไขใบสมัคร</p>
      </div>`,
    showCancelButton: true, confirmButtonColor: '#10b981', confirmButtonText: 'ยืนยันอนุมัติ', cancelButtonText: 'ยกเลิก',
    preConfirm: () => {
      return { room: document.getElementById('swal-room').value.trim(), seat: document.getElementById('swal-seat').value.trim() };
    }
  });
  if (!r.isConfirmed) return;

  Swal.fire({ title: 'กำลังอนุมัติ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    for (let i = 0; ; i++) {
      try { await App.updateStatus(appId, 'APPROVED', code, user.name, null, { exam_room: r.value.room || null, exam_seat: r.value.seat || null }); break; }
      catch (e) {
        if (d.student_code || i >= 2 || !/ถูกใช้งานไปแล้ว/.test(e.message)) throw e;
        code = await App.nextStudentCode(grade);
      }
    }
    closeAppModal(); await loadAll();
    Swal.fire({ icon: 'success', title: 'อนุมัติแล้ว', html: `เลขประจำตัวผู้เข้าสอบ: <b class="text-blue-600">${escH(code)}</b>`, timer: 2000, showConfirmButton: false });
  } catch (e) { Swal.fire('ผิดพลาด', e.message, 'error'); }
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
    await App.updateStatus(appId, 'REJECTED', '', user.name, reason);
    closeAppModal();
    await loadAll();
    Swal.fire({ icon: 'success', title: 'บันทึกผลการไม่อนุมัติแล้ว', timer: 1500, showConfirmButton: false });
  } catch (e) { Swal.fire('ผิดพลาด', e.message, 'error'); }
}

async function cancelApproval(appId) {
  const d = allData.find(a => a.app_id === appId);
  if (!d || d.status !== 'APPROVED') return;
  // มีผลสอบแล้ว ให้เฉพาะ SUPERUSER ยกเลิก (ข้อมูลผลสอบจะถูกล้าง)
  if (d.exam_result && user.role !== 'SUPERUSER') {
    return Swal.fire('ยกเลิกอนุมัติไม่ได้', 'ใบสมัครนี้บันทึกผลสอบแล้ว กรุณาติดต่อ Super Admin', 'warning');
  }

  const { value: reason } = await Swal.fire({
    title: 'ยกเลิกการอนุมัติ',
    html: 'สถานะจะกลับเป็น <b>รอตรวจสอบ</b> และผู้สมัครจะแก้ไขใบสมัครได้อีกครั้ง<br>เลขประจำตัวผู้เข้าสอบ ห้องสอบ และที่นั่งยังคงเดิม'
      + (d.exam_result ? '<br><b class="text-rose-600">ผลสอบและการยืนยันสิทธิ์จะถูกล้าง</b>' : '')
      + '<br><span class="text-xs text-gray-500">ข้อมูลในฟอร์มที่ยังไม่กดบันทึกจะไม่ถูกเก็บ</span>',
    input: 'textarea',
    inputPlaceholder: 'ระบุเหตุผลที่ยกเลิกอนุมัติ',
    showCancelButton: true,
    confirmButtonColor: '#f59e0b',
    confirmButtonText: 'ยืนยันยกเลิกอนุมัติ',
    cancelButtonText: 'ปิด',
    inputValidator: (v) => { if (!v || !v.trim()) return 'กรุณากรอกเหตุผล'; }
  });
  if (!reason) return;

  Swal.fire({ title: 'กำลังบันทึก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await App.updateStatus(appId, 'PENDING', null, user.name, null, { cancel_reason: reason.trim() });
    await loadAll();
    Swal.close();
    openView(appId);   // เปิดใบสมัครเดิมต่อ เพื่อพิจารณาแก้ไขได้ทันที
  } catch (e) { Swal.fire('ผิดพลาด', e.message, 'error'); }
}

async function removeApp(appId) {
  const r = await Swal.fire({ title: 'ลบใบสมัครถาวร?', icon: 'warning', showCancelButton: true, confirmButtonColor: '#e11d48', confirmButtonText: 'ลบ', cancelButtonText: 'ยกเลิก' });
  if (!r.isConfirmed) return;
  try { await App.delete(appId, user.name); await loadAll(); }
  catch (e) { Swal.fire('ผิดพลาด', e.message, 'error'); }
}

// ============================================================
// ติ๊กเลือกหลายรายการ + บันทึกผลสอบพร้อมกัน
// ============================================================
const isEligible = a => a && a.status === 'APPROVED' && !!a.student_code;
const RESULT_TH = { PASS: 'ผ่าน', FAIL: 'ไม่ผ่าน', RESERVE: 'สำรอง' };

function bindBulkEvents() {
  const tbody = document.querySelector('#appsTable tbody');
  tbody.addEventListener('change', e => {
    const c = e.target.closest('.row-chk');
    if (!c) return;
    c.checked ? selected.add(c.dataset.id) : selected.delete(c.dataset.id);
    syncBulkUI();
  });
  document.getElementById('chkAll').addEventListener('change', e => {
    const ids = dt.rows({ search: 'applied' }).data().toArray().map(r => r.app_id);
    ids.forEach(id => e.target.checked ? selected.add(id) : selected.delete(id));
    document.querySelectorAll('.row-chk').forEach(c => { c.checked = selected.has(c.dataset.id); });
    syncBulkUI();
  });
  dt.on('draw', syncBulkUI);
  syncBulkUI();
}

function syncBulkUI() {
  const bar = document.getElementById('bulkBar'); if (!bar) return;
  const n = selected.size;
  const ok = [...selected].filter(id => isEligible(allData.find(a => a.app_id === id))).length;
  bar.classList.toggle('hidden', n === 0);
  bar.classList.toggle('flex', n > 0);
  document.getElementById('bulkInfo').textContent = `เลือกแล้ว ${n} รายการ` + (ok < n ? ` (บันทึกผลสอบได้ ${ok} รายการ)` : '');
  const chk = document.getElementById('chkAll');
  const vis = dt ? dt.rows({ search: 'applied' }).data().toArray().map(r => r.app_id) : [];
  const inSel = vis.filter(id => selected.has(id)).length;
  chk.checked = vis.length > 0 && inSel === vis.length;
  chk.indeterminate = inSel > 0 && inSel < vis.length;
  document.querySelectorAll('.row-chk').forEach(c => { c.checked = selected.has(c.dataset.id); });
}

function clearSelection() { selected.clear(); syncBulkUI(); }

async function runBulkUpdate(groups) {
  Swal.fire({ title: 'กำลังบันทึกผลสอบ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    for (const g of groups) if (g.ids.length) await App.setExamResults(g.ids, g.result, user.name, g.reserve);
    selected.clear();
    await loadAll();
    const total = groups.reduce((n, g) => n + g.ids.length, 0);
    Swal.fire({ icon: 'success', title: 'บันทึกผลสอบแล้ว', text: `${total} รายการ`, timer: 1800, showConfirmButton: false });
  } catch (e) { Swal.fire('ผิดพลาด', e.message, 'error'); }
}

async function bulkSetResult(result) {
  const list = [...selected].map(id => allData.find(a => a.app_id === id)).filter(Boolean);
  const ok = list.filter(isEligible), skipped = list.length - ok.length;
  if (!ok.length) return Swal.fire('ไม่มีรายการที่บันทึกผลสอบได้', 'ต้องเป็นใบสมัครที่อนุมัติแล้วและมีเลขประจำตัวผู้เข้าสอบ', 'warning');
  const label = result ? RESULT_TH[result] : 'ล้างผลสอบ';
  const r = await Swal.fire({
    icon: 'question', title: `บันทึกผลสอบ: ${label}`,
    html: `จำนวน <b>${ok.length}</b> รายการ` + (skipped ? `<br><span class="text-sm text-amber-600">ข้าม ${skipped} รายการ (ยังไม่อนุมัติ/ไม่มีเลขประจำตัวผู้เข้าสอบ)</span>` : ''),
    showCancelButton: true, confirmButtonText: 'ยืนยัน', cancelButtonText: 'ยกเลิก',
    confirmButtonColor: result === 'FAIL' ? '#e11d48' : '#059669'
  });
  if (r.isConfirmed) runBulkUpdate([{ result, ids: ok.map(a => a.app_id) }]);
}

async function bulkReserve() {
  const list = [...selected].map(id => allData.find(a => a.app_id === id)).filter(Boolean);
  const ok = list.filter(a => isEligible(a) && gradeOf(a) === currentGradeFilter)
    .sort((a, b) => String(a.student_code).localeCompare(String(b.student_code)));
  const skipped = list.length - ok.length;
  if (!ok.length) return Swal.fire('ไม่มีรายการที่บันทึกผลสอบได้', `ต้องเป็นใบสมัคร ${currentGradeFilter} ที่อนุมัติแล้วและมีเลขประจำตัวผู้เข้าสอบ`, 'warning');
  const okIds = new Set(ok.map(a => a.app_id));
  const others = allData.filter(a => gradeOf(a) === currentGradeFilter && a.exam_result === 'RESERVE' && !okIds.has(a.app_id));
  const used = new Set(others.map(a => Number(a.reserve_no)));
  const start0 = Math.max(0, ...used) + 1;
  const r = await Swal.fire({
    icon: 'question', title: 'บันทึกผลสอบ: สำรอง',
    html: `จำนวน <b>${ok.length}</b> รายการ (เรียงตามเลขประจำตัวผู้เข้าสอบ)` + (skipped ? `<br><span class="text-sm text-amber-600">ข้าม ${skipped} รายการ (ไม่ใช่ ${currentGradeFilter} / ยังไม่อนุมัติ / ไม่มีเลขประจำตัวผู้เข้าสอบ)</span>` : '') +
      `<br><span class="text-sm">เริ่มที่สำรองลำดับที่</span>`,
    input: 'number', inputValue: start0, inputAttributes: { min: 1, step: 1 },
    showCancelButton: true, confirmButtonText: 'ยืนยัน', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#d97706',
    preConfirm: v => {
      const s = parseInt(v, 10);
      if (!s || s < 1) { Swal.showValidationMessage('กรอกลำดับเริ่มต้นเป็นจำนวนเต็มตั้งแต่ 1'); return false; }
      for (let i = 0; i < ok.length; i++) if (used.has(s + i)) { Swal.showValidationMessage(`สำรองลำดับที่ ${s + i} ถูกใช้แล้ว`); return false; }
      return s;
    }
  });
  if (!r.isConfirmed) return;
  const reserve = {}; ok.forEach((a, i) => { reserve[a.app_id] = r.value + i; });
  runBulkUpdate([{ result: 'RESERVE', ids: ok.map(a => a.app_id), reserve }]);
}

// ============================================================
// นำเข้าผลสอบจาก Excel / CSV
// ============================================================
async function downloadTemplate() {
  await loadXLSX();
  const rows = allData
    .filter(a => isEligible(a) && (a.grade_level || 'ม.1') === currentGradeFilter)
    .sort((a, b) => String(a.student_code).localeCompare(String(b.student_code)))
    .map(a => [a.student_code, `${a.prefix || ''}${a.first_name || ''} ${a.last_name || ''}`.trim(), Utils.resultText(a)]);
  if (!rows.length) return Swal.fire('ไม่มีรายชื่อ', `ยังไม่มีผู้สมัคร ${currentGradeFilter} ที่อนุมัติและมีเลขประจำตัวผู้เข้าสอบ`, 'info');
  const ws = XLSX.utils.aoa_to_sheet([['เลขประจำตัวผู้เข้าสอบ', 'ชื่อ-สกุล', 'ผลสอบ (ผ่าน / ไม่ผ่าน / สำรองลำดับที่ N)'], ...rows]);
  ws['!cols'] = [{ wch: 22 }, { wch: 34 }, { wch: 34 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'ผลสอบ');
  XLSX.writeFile(wb, `ผลสอบ_${currentGradeFilter.replace('.', '')}.xlsx`);
}

function parseResult(v) {
  const t = String(v == null ? '' : v).replace(/\s+/g, '').toLowerCase();
  if (!t) return { res: '' };
  if (t.startsWith('ไม่ผ่าน') || ['fail', 'f', 'n', 'no', '0', 'ตก'].includes(t)) return { res: 'FAIL' };
  const m = t.match(/^(?:สำรอง|reserve|r)(?:ลำดับที่|ลำดับ|ที่|no\.?|#|-)?(\d+)$/);
  if (m && parseInt(m[1], 10) >= 1) return { res: 'RESERVE', no: parseInt(m[1], 10) };
  if (t.startsWith('ผ่าน') || ['pass', 'p', 'y', 'yes', '1', 'ใช่', 'มีสิทธิ์'].includes(t)) return { res: 'PASS' };
  return { res: 'INVALID' };
}

async function handleImportFile(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  try {
    Swal.fire({ title: 'กำลังอ่านไฟล์...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    await loadXLSX();
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: false });
    if (rows.length < 2) return Swal.fire('ไม่พบข้อมูล', 'ไฟล์ต้องมีหัวตารางและข้อมูลอย่างน้อย 1 แถว', 'warning');

    const head = rows[0].map(h => String(h).replace(/\s+/g, ''));
    const find = re => head.findIndex(h => re.test(h));
    let cCode = head.findIndex(h => /เลขประจำตัว|เลขที่สอบ|เลขสอบ|student_?code|รหัสสอบ/i.test(h) && !/ประชาชน|ปชช|บัตร|citizen/i.test(h));
    const cCid = find(/ปชช|บัตร|citizen/i);
    let cRes = find(/ผลสอบ|result|ผล/i);
    if (cRes < 0) cRes = cCode >= 0 && cCode !== 1 ? 1 : 2;
    if (cCode < 0 && cCid < 0) cCode = 0;

    const byCode = new Map(), byNum = new Map(), byCid = new Map();
    allData.forEach(a => {
      if (a.student_code) {
        byCode.set(String(a.student_code).trim(), a);
        const m = String(a.student_code).match(/(\d{3})$/);
        if (m && gradeOf(a) === currentGradeFilter) { const n = String(parseInt(m[1], 10)); if (!byNum.has(n)) byNum.set(n, a); }
      }
      if (a.citizen_id) byCid.set(String(a.citizen_id).trim().toUpperCase(), a);
    });

    const groups = { PASS: [], FAIL: [], RESERVE: [] }, reserveMap = {}, seenNo = new Set(), seen = new Set();
    const bad = { notFound: [], notEligible: [], invalid: [], dup: [] };
    let blank = 0;
    rows.slice(1).forEach((r, i) => {
      const line = i + 2;
      const code = cCode >= 0 ? String(r[cCode]).trim() : '';
      const cid = cCid >= 0 ? String(r[cCid]).trim().toUpperCase() : '';
      const { res, no } = parseResult(r[cRes]);
      if (!code && !cid) return;
      if (!res) { blank++; return; }
      const app = (code && (byCode.get(code) || (/^\d+$/.test(code) && byNum.get(String(parseInt(code, 10)))))) || (cid && byCid.get(cid));
      const ref = code || cid;
      if (res === 'INVALID') return bad.invalid.push(`แถว ${line}: ${ref} = "${r[cRes]}"`);
      if (!app) return bad.notFound.push(`แถว ${line}: ${ref}`);
      if (!isEligible(app)) return bad.notEligible.push(`แถว ${line}: ${ref} (${app.status === 'APPROVED' ? 'ไม่มีเลขประจำตัวผู้เข้าสอบ' : 'ยังไม่อนุมัติ'})`);
      if (seen.has(app.app_id)) return bad.dup.push(`แถว ${line}: ${ref}`);
      if (res === 'RESERVE') {
        const k = gradeOf(app) + '#' + no;
        if (seenNo.has(k)) return bad.dup.push(`แถว ${line}: ${ref} (สำรองลำดับที่ ${no} ซ้ำ)`);
        seenNo.add(k); reserveMap[app.app_id] = no;
      }
      seen.add(app.app_id);
      groups[res].push(app.app_id);
    });

    const total = groups.PASS.length + groups.FAIL.length + groups.RESERVE.length;
    const list = (t, arr, color) => arr.length ? `<div class="mt-2 text-left"><b class="${color}">${t} (${arr.length})</b><div class="text-xs text-gray-500 max-h-24 overflow-y-auto">${arr.slice(0, 8).map(escH).join('<br>')}${arr.length > 8 ? '<br>...' : ''}</div></div>` : '';
    const r = await Swal.fire({
      icon: total ? 'question' : 'warning', title: 'ตรวจสอบก่อนนำเข้าผลสอบ',
      html: `<div class="text-left">
          <p>จะบันทึก <b class="text-blue-600">${total}</b> รายการ &nbsp;→&nbsp; <span class="text-emerald-600 font-bold">ผ่าน ${groups.PASS.length}</span> / <span class="text-rose-600 font-bold">ไม่ผ่าน ${groups.FAIL.length}</span> / <span class="text-amber-600 font-bold">สำรอง ${groups.RESERVE.length}</span></p>
          ${blank ? `<p class="text-xs text-gray-500">ข้าม ${blank} แถวที่ไม่ได้กรอกผลสอบ</p>` : ''}</div>` +
        list('ไม่พบในระบบ', bad.notFound, 'text-rose-600') + list('บันทึกไม่ได้ (ยังไม่อนุมัติ/ไม่มีเลขประจำตัวผู้เข้าสอบ)', bad.notEligible, 'text-amber-600') +
        list('ค่าผลสอบไม่ถูกต้อง (ใช้ ผ่าน / ไม่ผ่าน / สำรองลำดับที่ N)', bad.invalid, 'text-rose-600') + list('ซ้ำในไฟล์ (ใช้แถวแรก)', bad.dup, 'text-amber-600'),
      showConfirmButton: total > 0, confirmButtonText: `นำเข้า ${total} รายการ`, confirmButtonColor: '#059669',
      showCancelButton: true, cancelButtonText: total ? 'ยกเลิก' : 'ปิด'
    });
    if (r.isConfirmed) runBulkUpdate([{ result: 'PASS', ids: groups.PASS }, { result: 'FAIL', ids: groups.FAIL }, { result: 'RESERVE', ids: groups.RESERVE, reserve: reserveMap }]);
  } catch (e) { Swal.fire('ผิดพลาด', e.message, 'error'); }
}