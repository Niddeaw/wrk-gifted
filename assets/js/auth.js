// ============================================================
// Auth
// ============================================================
const Auth = {
  async login(username, password) {
    username = String(username || '').trim();
    // เลขบัตร 13 หลัก → ลองบัญชีผู้สมัครก่อน ไม่เจอค่อยลองบัญชีเจ้าหน้าที่ / อย่างอื่น → บัญชีเจ้าหน้าที่
    const emails = /^\d{13}$/.test(username)
      ? [applicantEmail(username), staffEmail(username)]
      : [staffEmail(username)];

    let data = null, lastError = null;
    for (const email of emails) {
      const res = await sb.auth.signInWithPassword({ email, password });
      if (!res.error) { data = res.data; break; }
      lastError = res.error;
    }
    if (!data) {
      console.error('Login error:', lastError && lastError.status, lastError && lastError.code, lastError && lastError.message);
      throw new Error('เลขบัตรหรือรหัสผ่านไม่ถูกต้อง');
    }

    const { data: profile, error: pErr } = await sb.from('profiles')
      .select('*').eq('id', data.user.id).single();
    if (pErr || !profile) throw new Error('ไม่พบข้อมูลโปรไฟล์');
    
    // 👇 เพิ่มบรรทัดนี้ เพื่อบล็อกการเข้าสู่ระบบของผู้ที่ถูกระงับ 👇
    if (profile.status === 'INACTIVE') {
      throw new Error('บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ');
    }

    await sb.from('profiles').update({ last_login: new Date().toISOString() }).eq('id', data.user.id);

    sessionStorage.setItem('wrk_user', JSON.stringify({
      id: data.user.id,
      citizen_id: profile.citizen_id,
      role: profile.role,
      name: profile.full_name,
    }));
    return profile;
  },

  // สมัครด้วยตัวเอง (public): username = password = เลขบัตร 13 หลัก
  async register(citizenId, password, fullName) {
    const { data, error } = await sb.auth.signUp({
      email: applicantEmail(citizenId), password,
      options: { data: { citizen_id: citizenId, role: 'USER', full_name: fullName } }
    });
    if (error) throw new Error('ลงทะเบียนไม่สำเร็จ: ' + error.message);
    return data;   // { user, session }
  },

  // แอดมินสร้างบัญชีให้ผู้สมัคร (Walk-in) โดยไม่ทำให้ session ของแอดมินหลุด
  async createApplicantAccount(citizenId, fullName) {
    const { data: { session: adminSession } } = await sb.auth.getSession();
    try {
      const { error } = await sb.auth.signUp({
        email: applicantEmail(citizenId), password: citizenId,
        options: { data: { citizen_id: citizenId, role: 'USER', full_name: fullName } }
      });
      if (error) throw new Error(error.message);
    } finally {
      if (adminSession) {
        await sb.auth.setSession({
          access_token: adminSession.access_token,
          refresh_token: adminSession.refresh_token
        });
      }
    }
  },

  async logout() {
    const result = await Swal.fire({
      title: 'ยืนยันการออกจากระบบ?',
      text: "คุณต้องการออกจากระบบใช่หรือไม่",
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#e11d48',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'ออกจากระบบ',
      cancelButtonText: 'ยกเลิก'
    });

    if (result.isConfirmed) {
      await sb.auth.signOut();
      sessionStorage.removeItem('wrk_user');
      window.location.href = 'index.html';
    }
  },

  getUser() {
    try { return JSON.parse(sessionStorage.getItem('wrk_user')); }
    catch { return null; }
  },

  requireAuth(roles = null) {
    const u = this.getUser();
    if (!u) { window.location.href = 'index.html'; return null; }
    if (roles && !roles.includes(u.role)) {
      Swal.fire('ไม่มีสิทธิ์', 'คุณไม่มีสิทธิ์เข้าถึงหน้านี้', 'error')
        .then(() => window.location.href = 'index.html');
      return null;
    }
    return u;
  },

  isAdmin(u) { return u && (u.role === 'ADMIN' || u.role === 'SUPERUSER'); },
  isSuper(u) { return u && u.role === 'SUPERUSER'; }
};

// ซ่อนเมนู/ปุ่มที่เฉพาะ Super Admin (ใส่ attribute data-super-only ที่ element นั้น)
(function () {
  const run = () => {
    const u = Auth.getUser();
    if (u && u.role === 'SUPERUSER') return;
    document.querySelectorAll('[data-super-only]').forEach(el => el.remove());
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
