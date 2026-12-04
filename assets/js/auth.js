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

  // ---------- เปลี่ยนรหัสผ่านของตัวเอง (ผู้สมัคร / เจ้าหน้าที่) ----------
  async changePassword(currentPw, newPw) {
    const { data: { user: au } } = await sb.auth.getUser();
    if (!au || !au.email) throw new Error('ไม่พบข้อมูลบัญชี กรุณาเข้าสู่ระบบใหม่');
    // ยืนยันตัวตนด้วยรหัสผ่านเดิมก่อน
    const { error: e1 } = await sb.auth.signInWithPassword({ email: au.email, password: currentPw });
    if (e1) throw new Error('รหัสผ่านปัจจุบันไม่ถูกต้อง');
    const { error } = await sb.auth.updateUser({ password: newPw });
    if (error) {
      if (/different|same/i.test(error.message)) throw new Error('รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม');
      throw new Error('เปลี่ยนรหัสผ่านไม่สำเร็จ: ' + error.message);
    }
  },

  async changePasswordDialog() {
    const u = this.getUser();
    if (!u) return;
    const inp = 'class="swal2-input !w-full !m-0 !mb-3" autocomplete="off"';
    const r = await Swal.fire({
      title: 'เปลี่ยนรหัสผ่าน',
      html: `<div class="text-left text-sm font-bold">
          <label>รหัสผ่านปัจจุบัน</label><input id="cp-cur" type="password" ${inp}>
          <label>รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)</label><input id="cp-new" type="password" ${inp}>
          <label>ยืนยันรหัสผ่านใหม่</label><input id="cp-new2" type="password" ${inp}>
        </div>`,
      focusConfirm: false, showCancelButton: true, confirmButtonColor: '#2563eb',
      confirmButtonText: 'บันทึกรหัสผ่านใหม่', cancelButtonText: 'ยกเลิก',
      preConfirm: () => {
        const cur = document.getElementById('cp-cur').value;
        const nw = document.getElementById('cp-new').value;
        const nw2 = document.getElementById('cp-new2').value;
        if (!cur || !nw || !nw2) { Swal.showValidationMessage('กรุณากรอกให้ครบทุกช่อง'); return false; }
        if (nw.length < 6) { Swal.showValidationMessage('รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร'); return false; }
        if (nw !== nw2) { Swal.showValidationMessage('ยืนยันรหัสผ่านใหม่ไม่ตรงกัน'); return false; }
        if (nw === cur) { Swal.showValidationMessage('รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม'); return false; }
        return { cur, nw };
      }
    });
    if (!r.isConfirmed) return;
    Swal.fire({ title: 'กำลังบันทึก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
      await this.changePassword(r.value.cur, r.value.nw);
      await Utils.logAction('เปลี่ยนรหัสผ่าน', u.name, `ผู้ใช้: ${u.citizen_id}`);
      Swal.fire({ icon: 'success', title: 'เปลี่ยนรหัสผ่านเรียบร้อย', text: 'ใช้รหัสผ่านใหม่ในการเข้าสู่ระบบครั้งต่อไป', confirmButtonColor: '#2563eb' });
    } catch (e) { Swal.fire('ผิดพลาด', e.message, 'error'); }
  },

  // ---------- Super Admin: รีเซ็ตรหัสผ่านผู้ใช้ทุกคน (เรียกผ่าน SQL function ใน Supabase) ----------
  async searchUsers(term) {
    const { data, error } = await sb.rpc('admin_search_users', { term: String(term || '').trim() });
    if (error) throw new Error(error.message);
    return data || [];
  },

  async resetPassword(targetId, newPw) {
    const { error } = await sb.rpc('admin_reset_password', { target_id: targetId, new_password: newPw });
    if (error) throw new Error(error.message);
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
