const CONFIG = {
  SUPABASE_URL: 'https://wrujfdzeiisffhnsnrce.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_gtlnHJSf-BdYvp8jeusW6g_xi-kV4Wv',
  SCHOOL_YEAR: '2570', 
  SCHOOL_NAME: 'โรงเรียนวัดไร่ขิงวิทยา', // 👈 แก้ตรงนี้
  EMAIL_DOMAIN: 'wrk.ac.th',            // แอดมิน/เจ้าหน้าที่: username@wrk.ac.th
  APPLICANT_EMAIL_DOMAIN: 'gmail.com',  // ผู้สมัคร/Walk-in: เลขบัตร13หลัก@โดเมนนี้ (อีเมลสมมติ ไม่มีการส่งเมลจริง)

  // 👇 รายการเอกสารที่ต้องนำมาในวันมอบตัว (แสดงใน SweetAlert หลังผู้สมัครกด "ยืนยันสิทธิ์") — ตัวอย่าง กรุณาแก้ไขให้ตรงกับประกาศของโรงเรียน
  REPORT_DATE_TEXT: '',   // เช่น 'วันที่ 20 มีนาคม 2570 เวลา 08.30 - 12.00 น.' (เว้นว่างได้)
  REPORT_DOCS: {
    'ม.1': [
      'ใบสมัครที่พิมพ์จากระบบ (PDF)',
      'ใบแสดงผลการเรียน (ปพ.1) หรือเอกสารรับรองผลการเรียน ฉบับจริง พร้อมสำเนา 1 ฉบับ',
      'สำเนาทะเบียนบ้านของนักเรียน 1 ฉบับ',
      'สำเนาสูติบัตร หรือสำเนาบัตรประจำตัวประชาชนของนักเรียน 1 ฉบับ',
      'รูปถ่ายชุดนักเรียน ขนาด 1.5 นิ้ว จำนวน 3 รูป',
      'สำเนาบัตรประจำตัวประชาชนของผู้ปกครอง 1 ฉบับ',
    ],
    'ม.4': [
      'ใบสมัครที่พิมพ์จากระบบ (PDF)',
      'ใบแสดงผลการเรียน (ปพ.1) หรือเอกสารรับรองผลการเรียน ฉบับจริง พร้อมสำเนา 1 ฉบับ',
      'สำเนาทะเบียนบ้านของนักเรียน 1 ฉบับ',
      'สำเนาบัตรประจำตัวประชาชนของนักเรียน 1 ฉบับ',
      'รูปถ่ายชุดนักเรียน ขนาด 1.5 นิ้ว จำนวน 3 รูป',
      'สำเนาบัตรประจำตัวประชาชนของผู้ปกครอง 1 ฉบับ',
    ],
  },
  REPORT_NOTE: '',        // หมายเหตุเพิ่มเติม (เว้นว่างได้)
};

const sb = supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true }
});

// อีเมลสมมติสำหรับแอดมิน/เจ้าหน้าที่
function staffEmail(username) {
  return `${username}@${CONFIG.EMAIL_DOMAIN}`;
}

// อีเมลสมมติสำหรับผู้สมัคร/Walk-in (username = เลขบัตรประชาชน 13 หลัก)
function applicantEmail(citizenId) {
  return `${citizenId}@${CONFIG.APPLICANT_EMAIL_DOMAIN}`;
}
