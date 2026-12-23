// ============================================================
// Auth
// ============================================================
const Auth = {
  async login(username, password) {
    username = String(username || '').trim();
    // เจ้าหน้าที่ / Super Admin กรอกได้ทั้ง username และ username@wrk.ac.th → ตัดโดเมนออกก่อน
    const suffix = '@' + CONFIG.EMAIL_DOMAIN.toLowerCase();
    if (username.toLowerCase().endsWith(suffix)) username = username.slice(0, -suffix.length);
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
      throw new Error('ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง');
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
    // ช่องรหัสผ่านพร้อมไอคอนดวงตา (กดเพื่อแสดง/ซ่อนรหัส) — ใช้ inline style + SVG เพื่อให้แสดงแน่นอนในทุกหน้า
    const EYE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
    const EYE_OFF = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
    const field = (id, label) => `<label style="display:block;margin-bottom:4px">${label}</label>
        <div style="position:relative;margin-bottom:14px">
          <input id="${id}" type="password" class="swal2-input" autocomplete="off"
            style="width:100%;max-width:100%;margin:0;box-sizing:border-box;padding-right:48px">
          <button type="button" data-eye="${id}" tabindex="-1" title="แสดง/ซ่อนรหัสผ่าน"
            style="position:absolute;right:8px;top:50%;transform:translateY(-50%);width:36px;height:36px;display:flex;align-items:center;justify-content:center;background:transparent;border:0;cursor:pointer;color:#6b7280">${EYE}</button>
        </div>`;
    const r = await Swal.fire({
      title: 'เปลี่ยนรหัสผ่าน',
      html: `<div class="text-left text-sm font-bold">
          ${field('cp-cur', 'รหัสผ่านปัจจุบัน')}
          ${field('cp-new', 'รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)')}
          ${field('cp-new2', 'ยืนยันรหัสผ่านใหม่')}
        </div>`,
      didOpen: () => {
        document.querySelectorAll('[data-eye]').forEach(btn => {
          btn.onclick = () => {
            const el = document.getElementById(btn.dataset.eye);
            const show = el.type === 'password';
            el.type = show ? 'text' : 'password';
            btn.innerHTML = show ? EYE_OFF : EYE;
          };
        });
      },
      focusConfirm: false, showCancelButton: true, 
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
      Swal.fire({ icon: 'success', title: 'เปลี่ยนรหัสผ่านเรียบร้อย', text: 'ใช้รหัสผ่านใหม่ในการเข้าสู่ระบบครั้งต่อไป', });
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

  // กล่องโต้ตอบรีเซ็ตรหัสผ่าน (ใช้ร่วมกันทั้งหน้าจัดการเจ้าหน้าที่และหน้ารายละเอียดผู้สมัคร)
  // u = { id, citizen_id, full_name, role }
  async resetPasswordDialog(u) {
    const actor = this.getUser();
    if (!u || !actor || actor.role !== 'SUPERUSER') return;
    const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const rand = (n = 8) => {
      const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // ตัดตัวที่อ่านสับสน (l, I, O, 0, 1)
      const a = new Uint32Array(n); crypto.getRandomValues(a);
      return Array.from(a, x => chars[x % chars.length]).join('');
    };
    const isApplicant = u.role === 'USER';
    const r = await Swal.fire({
      title: 'รีเซ็ตรหัสผ่าน',
      html: `<div style="text-align:left;font-size:14px">
          <p style="margin-bottom:12px">ผู้ใช้: <b>${esc(u.full_name || '-')}</b> <span style="font-family:monospace;color:#6b7280">(${esc(u.citizen_id)})</span></p>
          <label style="display:block;font-weight:700;margin-bottom:4px">รหัสผ่านใหม่</label>
          <div style="display:flex;gap:8px">
            <input id="rp-new" type="text" autocomplete="off" class="swal2-input" style="margin:0;flex:1;min-width:0" value="${isApplicant ? esc(u.citizen_id) : ''}" placeholder="อย่างน้อย 6 ตัวอักษร">
            <button type="button" id="rp-gen" style="padding:0 16px;border-radius:8px;border:0;background:#f3f4f6;font-weight:700;cursor:pointer">สุ่ม</button>
          </div>
          <p style="font-size:12px;color:#6b7280;margin-top:8px">${isApplicant ? 'ค่าเริ่มต้นคือเลขบัตรประชาชน (รหัสผ่านตอนสมัคร)' : 'แจ้งรหัสนี้ให้เจ้าหน้าที่ และแนะนำให้เปลี่ยนรหัสผ่านเองหลังเข้าสู่ระบบ'} · ผู้ใช้จะถูกออกจากระบบทุกอุปกรณ์</p>
        </div>`,
      didOpen: () => { document.getElementById('rp-gen').onclick = () => { document.getElementById('rp-new').value = rand(); }; },
      showCancelButton: true, confirmButtonText: 'รีเซ็ตรหัสผ่าน', cancelButtonText: 'ยกเลิก',
      preConfirm: () => {
        const v = document.getElementById('rp-new').value.trim();
        if (v.length < 6) { Swal.showValidationMessage('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร'); return false; }
        return v;
      }
    });
    if (!r.isConfirmed) return;
    Swal.fire({ title: 'กำลังรีเซ็ต...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
      await this.resetPassword(u.id, r.value);
      await Utils.logAction('รีเซ็ตรหัสผ่านผู้ใช้', actor.name, `ผู้ใช้: ${u.citizen_id} (${u.full_name || '-'})`);   // ไม่บันทึกรหัสผ่านลง log
      Swal.fire({ icon: 'success', title: 'รีเซ็ตรหัสผ่านแล้ว', 
        html: `รหัสผ่านใหม่ของ <b>${esc(u.full_name || u.citizen_id)}</b><br><span style="font-family:monospace;font-size:20px;font-weight:700;user-select:all">${esc(r.value)}</span>` });
    } catch (e) {
      Swal.fire('ผิดพลาด', e.message, 'error');
    }
  },

  // ---------- แสดงชื่อผู้ใช้ใกล้ปุ่มออกจากระบบ (ใช้ในหน้าของ Admin ทุกหน้า) ----------
  displayUserNearLogout() {
    const u = this.getUser();
    if (!u) return;
    const displayName = u.name || u.citizen_id || '';
    const roleLabel = u.role === 'SUPERUSER' ? 'Super Admin'
                    : u.role === 'ADMIN'     ? 'เจ้าหน้าที่'
                    : 'ผู้ใช้';

    const findLogout = () => {
      const sels = [
        '[onclick*="Auth.logout"]', '[onclick*="logout"]',
        'button[id*="logout" i]', 'a[id*="logout" i]', '[data-logout]'
      ];
      for (const s of sels) { const el = document.querySelector(s); if (el) return el; }
      return Array.from(document.querySelectorAll('button, a'))
        .find(el => /ออกจากระบบ/i.test((el.textContent || '').trim()));
    };

    const run = () => {
      const btn = findLogout();
      if (!btn || !btn.parentElement) return;
      const parent = btn.parentElement;
      if (parent.querySelector('.header-user-name')) return;

      // ✅ กันซ้ำ: ถ้ามี #adminName ที่ถูกเติมค่าแล้ว (แสดงชื่ออยู่แล้ว) ให้ข้าม
      const existingName = document.getElementById('adminName');
      if (existingName && existingName.textContent.trim() && existingName.textContent.trim() !== '-') return;

      const el = document.createElement('span');
      el.className = 'header-user-name';
      el.style.cssText = 'display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;color:#344054;margin-right:8px;white-space:nowrap';
      el.innerHTML =
        `<i class="fa-solid fa-circle-user" style="color:rgb(var(--p-600));font-size:16px"></i>` +
        `<span>${displayName}</span>` +
        `<span style="font-size:11px;font-weight:700;color:rgb(var(--p-600));background:rgb(var(--p-50));border:1px solid rgb(var(--p-200));padding:1px 6px;border-radius:6px">${roleLabel}</span>`;
      parent.insertBefore(el, btn);
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
    else run();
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