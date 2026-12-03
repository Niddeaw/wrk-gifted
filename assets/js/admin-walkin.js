// ============================================================
// admin-walkin.js — Logic สำหรับ Walk-in form
// ============================================================

const user = Auth.requireAuth(['ADMIN','SUPERUSER']);
if (user) {
  document.getElementById('adminName').textContent = user.name || user.citizen_id;
  initWalkin();
}

async function initWalkin() {
  // ---------- 1. flatpickr วันเกิด ----------
  flatpickr('#dobPicker', {
    dateFormat: 'Y-m-d',
    locale: 'th',
    maxDate: 'today',
    allowInput: true,
    altInput: true,
    altFormat: 'd/m/Y',
  });

  // ---------- 2. jquery.Thailand.js (auto-complete ที่อยู่) ----------
  $.Thailand({
    database: 'https://earthchie.github.io/jquery.Thailand.js/jquery.Thailand.js/database/db.json',
    $district: $('#subDistrict'),
    $amphoe: $('#district'),
    $province: $('#province'),
    $zipcode: $('#zipcode'),
    onDataFill: function (data) {
      // auto-fill zipcode ถ้ามี
      if (data.zipcode) $('#zipcode').val(data.zipcode);
    }
  });

  // ---------- 3. โหลด Options (jobs, schools, exam rooms) ----------
  await loadOptionsIntoForm();

  // ---------- 4. ตรวจสอบ ปชช. ซ้ำ (debounce) ----------
  let debounce;
  document.getElementById('citizenId').addEventListener('input', function () {
    const v = this.value.replace(/[^0-9]/g, '').slice(0, 13);
    this.value = v;
    const status = document.getElementById('citizenStatus');
    const hint = document.getElementById('citizenHint');
    if (v.length !== 13) {
      status.innerHTML = '<i class="bi bi-question-circle text-muted"></i>';
      hint.textContent = v.length ? `กรอกอีก ${13 - v.length} หลัก` : '';
      return;
    }
    clearTimeout(debounce);
    debounce = setTimeout(async () => {
      status.innerHTML = '<span class="spinner-border spinner-border-sm"></span>';
      try {
        const dup = await App.checkDuplicate(v);
        if (dup) {
          status.innerHTML = '<i class="bi bi-x-circle-fill text-danger"></i>';
          hint.innerHTML = '<span class="text-danger fw-bold">เลขนี้สมัครในระบบแล้ว!</span>';
        } else {
          status.innerHTML = '<i class="bi bi-check-circle-fill text-success"></i>';
          hint.innerHTML = '<span class="text-success">พร้อมใช้งาน</span>';
        }
      } catch (e) {
        status.innerHTML = '<i class="bi bi-exclamation-triangle text-warning"></i>';
      }
    }, 500);
  });

  // ---------- 5. อัปเดต prefix เลขสอบอัตโนมัติ ----------
  ['select[name="zone_type"]', 'select[name="applicant_type"]', 'select[name="room_type"]']
    .forEach(sel => {
      document.querySelector(sel).addEventListener('change', updateCodePrefix);
    });
  document.getElementById('codeSeq').addEventListener('input', updateCodePrefix);
  updateCodePrefix();
}

// ============================================================
// โหลด options ลงฟอร์ม
// ============================================================
async function loadOptionsIntoForm() {
  try {
    const [jobs, schools, examRooms] = await Promise.all([
      App.getSettings('job'),
      App.getSettings('school'),
      App.getSettings('exam_room'),
    ]);

    // Jobs → datalist
    const jobList = document.getElementById('jobList');
    jobList.innerHTML = jobs.map(j => `<option value="${j.value}">`).join('');

    // Schools → select
    const schoolSelect = document.getElementById('oldSchoolSelect');
    if (schools.length) {
      schools.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s.value;
        opt.textContent = s.label || s.value;
        schoolSelect.appendChild(opt);
      });
      // ทำให้เป็น searchable ด้วย tom-select ก็ได้ แต่ที่ GAS เดิมใช้ dropdown ธรรมดา → ใช้ native
      // เพิ่ม "อื่นๆ" ที่พิมพ์เองได้
      const other = document.createElement('option');
      other.value = '__other__';
      other.textContent = 'อื่นๆ (พิมพ์เอง)';
      schoolSelect.appendChild(other);

      schoolSelect.addEventListener('change', () => {
        if (schoolSelect.value === '__other__') {
          const custom = prompt('กรอกชื่อโรงเรียน:');
          schoolSelect.value = custom || '';
          if (!custom) schoolSelect.value = '';
        }
      });
    } else {
      schoolSelect.outerHTML = '<input type="text" class="form-control" name="old_school" placeholder="กรอกชื่อโรงเรียน">';
    }

    // Exam Rooms → select
    const examSelect = document.getElementById('examRoomSelect');
    examRooms.forEach(r => {
      const opt = document.createElement('option');
      opt.value = r.value;
      opt.textContent = r.label || r.value;
      examSelect.appendChild(opt);
    });
    if (!examRooms.length) {
      // fallback: ให้กรอกเอง
      examSelect.outerHTML = '<input type="text" class="form-control" id="examRoomSelect" placeholder="เช่น 1, 2, A101">';
    }
  } catch (e) {
    console.warn('loadOptions error:', e);
  }
}

// ============================================================
// อัปเดต prefix เลขสอบ
// ============================================================
function updateCodePrefix() {
  const zone = document.querySelector('select[name="zone_type"]').value;
  const applicant = document.querySelector('select[name="applicant_type"]').value;
  const room = document.querySelector('select[name="room_type"]').value;

  let prefix = '';
  if (room.includes('วิทยาศาสตร์พลังสิบ')) prefix = '13';
  else if (applicant.includes('ความสามารถพิเศษ')) prefix = '22';
  else if (zone.includes('ในเขต')) prefix = '11';
  else if (zone.includes('นอกเขต')) prefix = '12';

  const prefixEl = document.getElementById('codePrefix');
  prefixEl.textContent = prefix || '--';

  const seq = document.getElementById('codeSeq').value;
  const preview = document.getElementById('previewCode');
  preview.textContent = (prefix && seq.length === 3) ? `→ เลขประจำตัว: ${prefix}${seq}` : '';
}

// ============================================================
// Submit
// ============================================================
document.getElementById('walkinForm').onsubmit = async (e) => {
  e.preventDefault();

  const formData = Object.fromEntries(new FormData(e.target).entries());
  Object.keys(formData).forEach(k => { if (!formData[k]) delete formData[k]; });

  // ----- ตรวจสอบ -----
  const prefix = document.getElementById('codePrefix').textContent;
  const seq = document.getElementById('codeSeq').value.trim();
  const reading = document.getElementById('readingEval').value;
  const verify = document.getElementById('verifyCheck').checked;

  if (!formData.citizen_id || formData.citizen_id.length !== 13) {
    return Swal.fire('ข้อมูลไม่ครบ', 'กรุณากรอกเลข ปชช. ให้ครบ 13 หลัก', 'warning');
  }
  if (!reading) return Swal.fire('ข้อมูลไม่ครบ', 'กรุณาเลือกผลการประเมินการอ่าน', 'warning');
  if (!verify) return Swal.fire('ยังไม่ได้ยืนยัน', 'กรุณาติ๊กยืนยันตรวจสอบเอกสาร', 'warning');
  if (prefix === '--') return Swal.fire('ข้อมูลไม่ครบ', 'กรุณาเลือกเขต/ประเภท/ห้องเรียน', 'warning');
  if (seq.length !== 3) return Swal.fire('ข้อมูลไม่ครบ', 'กรุณากรอกเลข 3 หลักท้าย', 'warning');

  const studentCode = prefix + seq;

  // ----- numeric -----
  ['gpa_total','gpa_math','gpa_science'].forEach(k => {
    if (formData[k]) formData[k] = parseFloat(formData[k]);
  });

  // ----- Payload -----
  const payload = {
    ...formData,
    reading_eval: reading,
    student_code: studentCode,
    exam_room: document.getElementById('examRoomSelect').value || null,
    status: 'APPROVED',  // Walk-in = อนุมัติทันที
    recorded_by: user.name || user.citizen_id,
  };

  // ----- Confirm -----
  const confirmRes = await Swal.fire({
    title: 'ยืนยันบันทึกผู้สมัคร?',
    html: `
      <div class="text-start">
        <p><b>ชื่อ:</b> ${formData.prefix || ''}${formData.first_name} ${formData.last_name}</p>
        <p><b>เลข ปชช.:</b> ${formData.citizen_id}</p>
        <p><b>เลขประจำตัวสอบ:</b> <span class="text-primary fw-bold fs-5">${studentCode}</span></p>
        <p><b>ผลการอ่าน:</b> ${reading}</p>
      </div>`,
    icon: 'question',
    showCancelButton: true,
    confirmButtonColor: '#198754',
    confirmButtonText: 'ยืนยัน บันทึก',
    cancelButtonText: 'กลับไปแก้ไข',
  });
  if (!confirmRes.isConfirmed) return;

  // ----- Save -----
  Swal.fire({ title:'กำลังบันทึก...', allowOutsideClick:false, didOpen:()=>Swal.showLoading() });
  const submitBtn = document.getElementById('submitBtn');
  submitBtn.disabled = true;

  try {
    // ตรวจสอบซ้ำอีกครั้งก่อน insert (กัน race condition)
    const dup = await App.checkDuplicate(formData.citizen_id);
    if (dup) throw new Error('เลขบัตรประชาชนนี้ถูกใช้ไปแล้ว (อาจมีผู้บันทึกพร้อมกัน)');

    const { data, error } = await sb.from('applications').insert(payload).select().single();
    if (error) throw new Error(error.message);

    // สร้างบัญชีล็อกอินให้ผู้สมัคร (username/password = เลขบัตร 13 หลัก)
    let accountNote = '';
    try {
      await Auth.createApplicantAccount(
        formData.citizen_id,
        `${formData.prefix || ''}${formData.first_name || ''} ${formData.last_name || ''}`.trim()
      );
    } catch (accErr) {
      console.warn('Create applicant account warning:', accErr.message);
      accountNote = '<p class="text-warning small mt-3">บันทึกใบสมัครแล้ว แต่สร้างบัญชีล็อกอินให้ผู้สมัครไม่สำเร็จ (ดูสาเหตุใน Console)</p>';
    }

    await Utils.logAction(
      'เพิ่มผู้สมัคร (Walk-in)',
      user.name || user.citizen_id,
      `สร้างใบสมัคร: ${data.app_id} — เลขสอบ: ${studentCode}`
    );

    await Swal.fire({
      icon: 'success',
      title: 'บันทึกสำเร็จ!',
      html: `
        <div class="text-center">
          <p class="mb-1">รหัสใบสมัคร</p>
          <p class="fs-4 fw-bold text-primary">${data.app_id}</p>
          <p class="mt-3 mb-1">เลขประจำตัวผู้เข้าสอบ</p>
          <p class="fs-4 fw-bold text-success">${studentCode}</p>
          ${accountNote}
        </div>`,
      showCancelButton: true,
      confirmButtonText: '<i class="bi bi-plus-circle"></i> เพิ่มคนต่อไป',
      cancelButtonText: '<i class="bi bi-arrow-left"></i> กลับ Dashboard',
      confirmButtonColor: '#0d6efd',
      cancelButtonColor: '#6c757d',
    }).then(r => {
      if (r.isConfirmed) {
        window.location.reload();
      } else {
        window.location.href = 'admin.html';
      }
    });

  } catch (err) {
    Swal.fire('ผิดพลาด', err.message, 'error');
    submitBtn.disabled = false;
  }
};