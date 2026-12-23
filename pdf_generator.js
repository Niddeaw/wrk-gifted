// ============================================================
// pdf_generator.js — สร้าง PDF ใบสมัคร / บัตรประจำตัวผู้เข้าสอบ ผ่าน GAS
// ============================================================
// ใช้:
//   generateAdmissionPDF(appId, type)              → เปิด PDF ในแท็บใหม่ (applicant flow)
//   generateAdmissionPDF(appId, type, { silent, returnUrl })  → admin flow
//     silent: true    → ไม่แสดง SweetAlert
//     returnUrl: true → คืน { ok, url } / { ok: false, error }
// ============================================================

window.generateAdmissionPDF = async function (appId, type = 'application', options = {}) {
  const Swal = window.Swal;
  const silent    = options.silent === true;
  const returnUrl = options.returnUrl === true;
  const isCard    = type === 'card';
  const docLabel  = isCard ? 'บัตรประจำตัวผู้เข้าสอบ' : 'ใบสมัคร';

  const fail = (msg, icon = 'error') => {
    if (!silent) Swal.fire('ผิดพลาด', msg, icon);
    return returnUrl ? { ok: false, error: msg } : false;
  };

  // ---------- 1. ดึงข้อมูลใบสมัคร ----------
  const { data: app, error: appError } = await sb.from('applications').select('*').eq('app_id', appId).single();
  if (appError || !app) return fail('ไม่พบข้อมูลใบสมัคร');

  // ---------- ตรวจสิทธิ์ก่อนพิมพ์บัตร ----------
  if (isCard) {
    if (app.status !== 'APPROVED' || !app.student_code) {
      return fail('ใบสมัครยังไม่ได้รับการอนุมัติ หรือยังไม่มีเลขประจำตัวผู้เข้าสอบ', 'warning');
    }
    // เตือนถ้ายังไม่มีห้องสอบ/ที่นั่ง — เฉพาะ non-silent mode (admin ดู preview ได้เอง)
    if (!silent && (!app.exam_room || !app.exam_seat)) {
      const r = await Swal.fire({
        icon: 'warning',
        title: 'ยังไม่มีข้อมูลห้องสอบ',
        html: 'ยังไม่มีการกำหนดห้องสอบหรือลำดับที่นั่งสอบ<br>บัตรที่พิมพ์อาจไม่มีข้อมูลครบถ้วน',
        showCancelButton: true,
        confirmButtonText: 'พิมพ์ต่อ',
        cancelButtonText: 'ยกเลิก',
      });
      if (!r.isConfirmed) return returnUrl ? { ok: false, error: 'ผู้ใช้ยกเลิก' } : false;
    }
  }

  const isM1 = (app.grade_level || 'ม.1') === 'ม.1';
  const gradeKey = isM1 ? 'M1' : 'M4';

  // ---------- 2. ดึงการตั้งค่า GAS (พร้อม fallback folder สำหรับบัตร) ----------
  const gasKeys = [
    'GAS_URL',
    `${gradeKey}_PDF_TEMPLATE`, `${gradeKey}_PDF_FOLDER`,
    `${gradeKey}_CARD_TEMPLATE`, `${gradeKey}_CARD_FOLDER`,
  ];
  const { data: configData, error: configError } = await sb.from('system_config')
    .select('key, value').in('key', gasKeys);

  if (configError) return fail('ไม่สามารถดึงการตั้งค่าระบบได้');

  const settings = configData.reduce((acc, r) => ({ ...acc, [r.key]: (r.value || '').trim() }), {});
  const gasUrl     = settings['GAS_URL'];
  const pdfTpl     = settings[`${gradeKey}_PDF_TEMPLATE`];
  const pdfFolder  = settings[`${gradeKey}_PDF_FOLDER`];
  const cardTpl    = settings[`${gradeKey}_CARD_TEMPLATE`];
  const cardFolder = settings[`${gradeKey}_CARD_FOLDER`];

  let templateId, folderId, folderFallback = false;
  if (isCard) {
    templateId = cardTpl;
    if (cardFolder)        folderId = cardFolder;
    else if (pdfFolder)  { folderId = pdfFolder; folderFallback = true; }
  } else {
    templateId = pdfTpl;
    folderId   = pdfFolder;
  }

  const missing = [];
  if (!gasUrl)     missing.push('URL GAS');
  if (!templateId) missing.push(isCard
    ? `Template บัตร ${isM1 ? 'ม.1' : 'ม.4'} (${gradeKey}_CARD_TEMPLATE)`
    : `Template ใบสมัคร ${isM1 ? 'ม.1' : 'ม.4'} (${gradeKey}_PDF_TEMPLATE)`);
  if (!folderId)   missing.push(isCard
    ? `โฟลเดอร์เก็บบัตร ${isM1 ? 'ม.1' : 'ม.4'} (${gradeKey}_CARD_FOLDER หรือ ${gradeKey}_PDF_FOLDER)`
    : `โฟลเดอร์เก็บใบสมัคร ${isM1 ? 'ม.1' : 'ม.4'} (${gradeKey}_PDF_FOLDER)`);

  if (missing.length) {
    return fail(`กรุณาตั้งค่า ${missing.join(', ')} ในเมนู "ตั้งค่าระบบ" ก่อนพิมพ์`, 'warning');
  }

  if (folderFallback) {
    console.info(`[pdf_generator] ยังไม่ได้ตั้งค่า ${gradeKey}_CARD_FOLDER → ใช้ ${gradeKey}_PDF_FOLDER (${folderId})`);
  }

  // ---------- 3. Loading (ยกเว้น silent) ----------
  if (!silent) {
    Swal.fire({
      title: `กำลังสร้าง${docLabel}...`,
      html: 'ระบบกำลังดึงข้อมูลและประมวลผลผ่านระบบส่วนกลาง<br><span class="text-xs text-gray-400">อาจใช้เวลา 5-10 วินาที</span>',
      didOpen: () => Swal.showLoading(),
      allowOutsideClick: false,
      showConfirmButton: false,
    });
  }

  try {
    // ---------- 4. เตรียม Replacements ----------
    const thMonths = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
    const formatThaiDate = (dateStr) => {
      if (!dateStr) return '-';
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return '-';
      return `${d.getDate()} ${thMonths[d.getMonth()]} ${d.getFullYear() + 543}`;
    };

    const today = new Date();
    const printDate = `${today.getDate()} ${thMonths[today.getMonth()]} ${today.getFullYear() + 543}`;

    let dobDay = '-', dobMonth = '-', dobYear = '-';
    if (app.dob) {
      const dObj = new Date(app.dob);
      if (!isNaN(dObj.getTime())) {
        dobDay   = dObj.getDate().toString();
        dobMonth = thMonths[dObj.getMonth()];
        dobYear  = (dObj.getFullYear() + 543).toString();
      }
    }

    const fullName = `${app.prefix || ''}${app.first_name} ${app.last_name}`;

    const replacements = {
      '{{APP_ID}}': app.app_id,
      '{{STUDENT_CODE}}': app.student_code || '-',
      '{{PRINT_DATE}}': printDate,
      '{{SCHOOL_NAME}}': (typeof CONFIG !== 'undefined' && CONFIG.SCHOOL_NAME) || '',
      '{{SCHOOL_YEAR}}': (typeof CONFIG !== 'undefined' && CONFIG.SCHOOL_YEAR) || '',
      '{{FULL_NAME}}': fullName,
      '{{PREFIX}}': app.prefix || '',
      '{{FIRST_NAME}}': app.first_name || '',
      '{{LAST_NAME}}': app.last_name || '',
      '{{CITIZEN_ID}}': app.citizen_id || '-',
      '{{DOB}}': formatThaiDate(app.dob),
      '{{DOB_D}}': dobDay, '{{DOB_M}}': dobMonth, '{{DOB_Y}}': dobYear,
      '{{RACE}}': app.race || 'ไทย',
      '{{NATIONALITY}}': app.nationality || 'ไทย',
      '{{RELIGION}}': app.religion || 'พุทธ',
      '{{HOUSE_NO}}': app.house_no || '-',
      '{{MOO}}': app.moo || '-',
      '{{SOI}}': app.soi || '-',
      '{{SUB_DISTRICT}}': app.sub_district || '-',
      '{{DISTRICT}}': app.district || '-',
      '{{PROVINCE}}': app.province || '-',
      '{{ZIPCODE}}': app.zipcode || '-',
      '{{STUDENT_PHONE}}': app.student_phone || '-',
      '{{CUR_HOUSE_NO}}': app.current_house_no || '-',
      '{{CUR_MOO}}': app.current_moo || '-',
      '{{CUR_SOI}}': app.current_soi || '-',
      '{{CUR_SUB_DISTRICT}}': app.current_sub_district || '-',
      '{{CUR_DISTRICT}}': app.current_district || '-',
      '{{CUR_PROVINCE}}': app.current_province || '-',
      '{{CUR_ZIPCODE}}': app.current_zipcode || '-',
      '{{OLD_SCHOOL}}': app.old_school || '-',
      '{{OLD_SCHOOL_TYPE}}': app.old_school_type || '-',
      '{{OLD_SUB_DISTRICT}}': app.old_school_sub_district || '-',
      '{{OLD_DISTRICT}}': app.old_school_district || '-',
      '{{OLD_PROVINCE}}': app.old_school_province || '-',
      '{{OLD_ZIPCODE}}': app.old_school_zipcode || '-',
      '{{GPA_TOTAL}}': app.gpa_total || '-',
      '{{GPA_MATH}}': app.gpa_math || '-',
      '{{GPA_SCIENCE}}': app.gpa_science || '-',
      '{{GPA_ENGLISH}}': app.gpa_english || '-',
      '{{FATHER_NAME}}': app.father_name || '-',
      '{{FATHER_JOB}}': app.father_job || '-',
      '{{FATHER_INCOME}}': app.father_income ? Number(app.father_income).toLocaleString('th-TH') : '-',
      '{{FATHER_PHONE}}': app.father_phone || '-',
      '{{MOTHER_NAME}}': app.mother_name || '-',
      '{{MOTHER_JOB}}': app.mother_job || '-',
      '{{MOTHER_INCOME}}': app.mother_income ? Number(app.mother_income).toLocaleString('th-TH') : '-',
      '{{MOTHER_PHONE}}': app.mother_phone || '-',
      '{{PARENT_NAME}}': app.parent_name || '-',
      '{{PARENT_JOB}}': app.parent_job || '-',
      '{{PARENT_RELATION}}': app.parent_relation || '-',
      '{{PARENT_INCOME}}': app.parent_income ? Number(app.parent_income).toLocaleString('th-TH') : '-',
      '{{PARENT_PHONE}}': app.parent_phone || '-',
      '{{GRADE_LEVEL}}': app.grade_level || '-',
      '{{ZONE_TYPE}}': app.zone_type || '-',
      '{{EXAM_ROOM}}': app.exam_room || '-',
      '{{EXAM_SEAT}}': app.exam_seat || '-',
      '{{READING_EVAL}}': '',
      '{{PHOTO_IMAGE}}': app.photo_url || '',
      '{{ID_CARD_IMAGE}}': app.id_card_url || '',
      '{{TRANSCRIPT_IMAGE}}': app.transcript_url || '',
    };

    // ---------- 5. Payload ----------
    const urlField = isCard ? 'card_pdf_url' : 'pdf_url';
    const fileName = isCard
      ? `บัตรประจำตัวผู้เข้าสอบ_${app.grade_level || 'ม.1'}_${app.student_code}_${app.first_name}_${app.last_name}`
      : `ใบสมัคร_${app.grade_level || 'ม.1'}_${app.first_name}_${app.last_name}`;

    const payload = {
      action: 'generate_pdf',
      templateId, pdfFolderId: folderId, fileName,
      existingPdfUrl: app[urlField] || null,
      replacements,
    };

    // ---------- 6. เรียก GAS ----------
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    const response = await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);
    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);

    const rawText = await response.text();
    let result;
    try { result = JSON.parse(rawText); }
    catch (e) { throw new Error('GAS ตอบกลับไม่ใช่ JSON: ' + rawText.substring(0, 200)); }

    if (result && result.status === 'success' && result.url) {
      // บันทึก URL
      try {
        const { error: saveErr } = await sb.from('applications').update({ [urlField]: result.url }).eq('app_id', appId);
        if (saveErr) console.warn(`บันทึก ${urlField} ไม่สำเร็จ:`, saveErr.message);
      } catch (e) { console.warn(`บันทึก ${urlField} ไม่สำเร็จ`, e); }

      if (!silent) Swal.close();

      if (returnUrl) return { ok: true, url: result.url };

      const w = window.open(result.url, '_blank');
      window.lastPdfUrl = result.url;
      window.lastPdfOpened = !!w;
      return true;
    } else {
      throw new Error(result.message || `ประมวลผล${docLabel}ไม่สำเร็จ`);
    }

  } catch (err) {
    console.error('generateAdmissionPDF Error:', err);
    let errorMsg = err.message;
    if (err.name === 'AbortError') errorMsg = 'การเชื่อมต่อหมดเวลา (30 วินาที) กรุณาลองใหม่อีกครั้ง';
    if (silent) return returnUrl ? { ok: false, error: errorMsg } : false;
    Swal.fire('ผิดพลาด', errorMsg, 'error');
    return false;
  }
};