const CONFIG = {
  SUPABASE_URL: 'https://mnqsclqhsawiptnmlrin.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_IgHxysi3CJcy0CdHYDluqQ_LAsgmUcA',
  SCHOOL_YEAR: '2570', 
  SCHOOL_NAME: 'โรงเรียนวัดไร่ขิงวิทยา', // 👈 แก้ตรงนี้
  EMAIL_DOMAIN: 'wrk.ac.th',            // แอดมิน/เจ้าหน้าที่: username@wrk.ac.th
  APPLICANT_EMAIL_DOMAIN: 'gmail.com',  // ผู้สมัคร/Walk-in: เลขบัตร13หลัก@โดเมนนี้ (อีเมลสมมติ ไม่มีการส่งเมลจริง)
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
