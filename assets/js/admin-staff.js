const user = Auth.requireAuth(['SUPERUSER']);

const userCache = new Map();   // id → โปรไฟล์ (ใช้ตอนรีเซ็ตรหัสผ่าน)
const escHtml = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

if (user) {
  const nameEl = document.getElementById('adminName');
  if (nameEl) nameEl.textContent = user.name || user.citizen_id;
  
  loadStaffList();
}

// ============================================================
// 1. โหลดรายชื่อเจ้าหน้าที่
// ============================================================
async function loadStaffList() {
  const tbody = document.getElementById('staffTableBody');
  try {
    const { data, error } = await sb.from('profiles')
      .select('*')
      .in('role', ['ADMIN', 'SUPERUSER'])
      .order('created_at', { ascending: true });

    if (error) throw error;

    if (!data || data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-center py-6 text-gray-400">ไม่พบข้อมูลเจ้าหน้าที่</td></tr>';
      return;
    }

    tbody.innerHTML = data.map(staff => {
      const isSuper = staff.role === 'SUPERUSER';
      const roleBadge = isSuper 
        ? '<span class="px-2 py-1 bg-purple-100 text-purple-700 rounded-lg text-xs font-bold border border-purple-200"><i class="fa-solid fa-crown mr-1"></i> Super Admin</span>'
        : '<span class="px-2 py-1 bg-blue-100 text-blue-700 rounded-lg text-xs font-bold border border-blue-200"><i class="fa-solid fa-user-shield mr-1"></i> เจ้าหน้าที่</span>';
      
      const isActive = staff.status !== 'INACTIVE';
      const statusBadge = isActive 
        ? '<span class="text-emerald-600 font-bold text-xs"><i class="fa-solid fa-circle-check"></i> ใช้งาน</span>'
        : '<span class="text-rose-600 font-bold text-xs"><i class="fa-solid fa-circle-xmark"></i> ระงับ</span>';

      const isSelf = staff.id === user.id;
      
      // ปุ่มจัดการ (ถ้าเป็นตัวเองจะไม่แสดงปุ่มลบและปุ่มระงับ)
      let actionButtons = '';
      if (isSelf) {
        actionButtons = '<span class="text-xs text-gray-400 italic font-medium">(บัญชีของคุณ)</span>';
      } else {
        const toggleBtn = isActive 
          ? `<button class="w-8 h-8 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-600 transition-colors" onclick="toggleStaffStatus('${staff.id}', 'ACTIVE')" title="ระงับการใช้งาน"><i class="fa-solid fa-lock"></i></button>`
          : `<button class="w-8 h-8 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-600 transition-colors" onclick="toggleStaffStatus('${staff.id}', 'INACTIVE')" title="เปิดใช้งาน"><i class="fa-solid fa-unlock"></i></button>`;
        
        const deleteBtn = `<button class="w-8 h-8 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-500 hover:text-rose-700 transition-colors" onclick="deleteStaff('${staff.id}', '${staff.full_name}')" title="ลบบัญชี"><i class="fa-solid fa-trash"></i></button>`;
        
        const resetBtn = `<button class="w-8 h-8 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 transition-colors" onclick="resetPw('${staff.id}')" title="รีเซ็ตรหัสผ่าน"><i class="fa-solid fa-key"></i></button>`;
        actionButtons = `<div class="flex gap-2 justify-center">${resetBtn} ${toggleBtn} ${deleteBtn}</div>`;
      }

      userCache.set(staff.id, staff);
      return `
        <tr class="hover:bg-gray-50 transition-colors">
          <td class="px-6 py-3 font-bold text-gray-800">${staff.full_name || '-'}</td>
          <td class="px-6 py-3 font-mono text-gray-600">${staff.citizen_id}</td>
          <td class="px-6 py-3 text-center">${roleBadge}</td>
          <td class="px-6 py-3 text-center">${statusBadge}</td>
          <td class="px-6 py-3 text-center">${actionButtons}</td>
        </tr>
      `;
    }).join('');

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center py-4 text-rose-500">Error: ${err.message}</td></tr>`;
  }
}

// ============================================================
// 2. เปิด/ปิด (ระงับ) การใช้งาน
// ============================================================
async function toggleStaffStatus(id, currentStatus) {
  const isDeactivating = currentStatus === 'ACTIVE';
  const newStatus = isDeactivating ? 'INACTIVE' : 'ACTIVE';
  const titleText = isDeactivating ? 'ระงับการใช้งาน?' : 'เปิดใช้งานอีกครั้ง?';
  const htmlText = isDeactivating 
    ? 'เจ้าหน้าที่ท่านนี้จะไม่สามารถเข้าสู่ระบบได้ จนกว่าจะถูกเปิดใช้งานอีกครั้ง'
    : 'เจ้าหน้าที่ท่านนี้จะสามารถเข้าสู่ระบบได้ตามปกติ';

  const r = await Swal.fire({
    icon: 'warning',
    title: titleText,
    text: htmlText,
    showCancelButton: true,
    confirmButtonColor: isDeactivating ? '#f59e0b' : '#10b981',
    confirmButtonText: isDeactivating ? 'ระงับการใช้งาน' : 'เปิดใช้งาน',
    cancelButtonText: 'ยกเลิก'
  });

  if (!r.isConfirmed) return;

  try {
    const { error } = await sb.from('profiles').update({ status: newStatus }).eq('id', id);
    if (error) throw error;
    
    await Utils.logAction('เปลี่ยนสถานะเจ้าหน้าที่', user.name, `ID: ${id} เป็น ${newStatus}`);
    Swal.fire({ icon: 'success', title: 'บันทึกแล้ว', timer: 1200, showConfirmButton: false });
    loadStaffList();
  } catch (err) {
    Swal.fire('ผิดพลาด', err.message, 'error');
  }
}

// ============================================================
// 3. ลบเจ้าหน้าที่
// ============================================================
async function deleteStaff(id, name) {
  const r = await Swal.fire({
    icon: 'error',
    title: 'ยืนยันการลบ?',
    html: `คุณต้องการลบบัญชีของ <b>${name}</b> ใช่หรือไม่?<br><span class="text-xs text-rose-500 mt-2 block">ข้อมูลโปรไฟล์จะหายไป และไม่สามารถกู้คืนได้</span>`,
    showCancelButton: true,
    confirmButtonColor: '#e11d48',
    confirmButtonText: '<i class="fa-solid fa-trash"></i> ลบถาวร',
    cancelButtonText: 'ยกเลิก'
  });

  if (!r.isConfirmed) return;

  try {
    // ลบข้อมูลในตาราง Profiles
    const { error } = await sb.from('profiles').delete().eq('id', id);
    if (error) throw error;

    // *หมายเหตุ: การลบ Auth User แบบสมบูรณ์需要通过 Backend (Edge Function) 
    // แต่การลบแค่ Profile ก็เพียงพอที่จะทำให้บัญชีนั้นไม่สามารถล็อกอินได้แล้ว
    
    await Utils.logAction('ลบเจ้าหน้าที่', user.name, `ลบ ID: ${id} (${name})`);
    Swal.fire({ icon: 'success', title: 'ลบสำเร็จ', timer: 1500, showConfirmButton: false });
    loadStaffList();
  } catch (err) {
    Swal.fire('ผิดพลาด', err.message, 'error');
  }
}

// ============================================================
// 4. เพิ่มเจ้าหน้าที่
// ============================================================
function openAddModal() { document.getElementById('addStaffModal').classList.remove('hidden'); }
function closeAddModal() { document.getElementById('addStaffModal').classList.add('hidden'); }

document.getElementById('addStaffForm').onsubmit = async (e) => {
  e.preventDefault();
  const fullName = document.getElementById('staffName').value.trim();
  const username = document.getElementById('staffUsername').value.trim();
  const password = document.getElementById('staffPassword').value;

  Swal.fire({ title: 'กำลังสร้างบัญชี...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

  try {
    const { data: { session: adminSession } } = await sb.auth.getSession();
    if (!adminSession) throw new Error('ไม่พบ Session ของแอดมิน');

    const { data: newUser, error: signUpError } = await sb.auth.signUp({
      email: `${username}@${CONFIG.EMAIL_DOMAIN}`,
      password: password,
      options: {
        data: { citizen_id: username, role: 'ADMIN', full_name: fullName }
      }
    });

    if (signUpError) throw new Error('สร้างบัญชีไม่สำเร็จ: ' + signUpError.message);

    // คืนค่า Session แอดมินคนเดิม
    await sb.auth.setSession({
      access_token: adminSession.access_token,
      refresh_token: adminSession.refresh_token
    });

    await Utils.logAction('สร้างบัญชีเจ้าหน้าที่', user.name, `Username: ${username} (${fullName})`);

    Swal.fire({ icon: 'success', title: 'สร้างบัญชีสำเร็จ!', text: `เพิ่มเจ้าหน้าที่ ${fullName} เรียบร้อยแล้ว` });
    closeAddModal();
    document.getElementById('addStaffForm').reset();
    loadStaffList();

  } catch (err) {
    Swal.fire('ผิดพลาด', err.message, 'error');
  }
};

// ============================================================
// 5. รีเซ็ตรหัสผ่านผู้ใช้ทุกคน (ผู้สมัคร / เจ้าหน้าที่) — เฉพาะ Super Admin
// ============================================================
function randomPassword(n = 8) {
  const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // ตัดตัวที่อ่านสับสน (l, I, O, 0, 1)
  const a = new Uint32Array(n);
  crypto.getRandomValues(a);
  return Array.from(a, x => chars[x % chars.length]).join('');
}

async function resetPw(id) {
  const u = userCache.get(id);
  if (!u) return;
  const isApplicant = u.role === 'USER';
  const r = await Swal.fire({
    title: 'รีเซ็ตรหัสผ่าน',
    html: `<div class="text-left text-sm">
        <p class="mb-3">ผู้ใช้: <b>${escHtml(u.full_name || '-')}</b> <span class="font-mono text-gray-500">(${escHtml(u.citizen_id)})</span></p>
        <label class="block font-bold mb-1">รหัสผ่านใหม่</label>
        <div class="flex gap-2">
          <input id="rp-new" type="text" autocomplete="off" class="swal2-input !m-0 flex-1" value="${isApplicant ? escHtml(u.citizen_id) : ''}" placeholder="อย่างน้อย 6 ตัวอักษร">
          <button type="button" id="rp-gen" class="px-4 rounded-lg bg-gray-100 hover:bg-gray-200 font-bold">สุ่ม</button>
        </div>
        <p class="text-xs text-gray-500 mt-2">${isApplicant ? 'ค่าเริ่มต้นคือเลขบัตรประชาชน (รหัสผ่านตอนสมัคร)' : 'แจ้งรหัสนี้ให้เจ้าหน้าที่ และแนะนำให้เปลี่ยนรหัสผ่านเองหลังเข้าสู่ระบบ'} · ผู้ใช้จะถูกออกจากระบบทุกอุปกรณ์</p>
      </div>`,
    didOpen: () => { document.getElementById('rp-gen').onclick = () => { document.getElementById('rp-new').value = randomPassword(); }; },
    showCancelButton: true, confirmButtonColor: '#2563eb', confirmButtonText: 'รีเซ็ตรหัสผ่าน', cancelButtonText: 'ยกเลิก',
    preConfirm: () => {
      const v = document.getElementById('rp-new').value.trim();
      if (v.length < 6) { Swal.showValidationMessage('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร'); return false; }
      return v;
    }
  });
  if (!r.isConfirmed) return;

  Swal.fire({ title: 'กำลังรีเซ็ต...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await Auth.resetPassword(id, r.value);
    await Utils.logAction('รีเซ็ตรหัสผ่านผู้ใช้', user.name, `ผู้ใช้: ${u.citizen_id} (${u.full_name || '-'})`);   // ไม่บันทึกรหัสผ่านลง log
    Swal.fire({ icon: 'success', title: 'รีเซ็ตรหัสผ่านแล้ว', confirmButtonColor: '#2563eb',
      html: `รหัสผ่านใหม่ของ <b>${escHtml(u.full_name || u.citizen_id)}</b><br><span class="font-mono text-xl font-bold select-all">${escHtml(r.value)}</span>` });
  } catch (e) {
    Swal.fire('ผิดพลาด', e.message, 'error');
  }
}

async function searchUsersForReset() {
  const term = document.getElementById('userSearch').value.trim();
  const tbody = document.getElementById('userResultBody');
  if (term.length < 2) { tbody.innerHTML = '<tr><td colspan="4" class="text-center py-6 text-gray-400">พิมพ์อย่างน้อย 2 ตัวอักษร (เลขบัตรประชาชน / Username / ชื่อ)</td></tr>'; return; }
  tbody.innerHTML = '<tr><td colspan="4" class="text-center py-6 text-gray-400"><i class="fa-solid fa-spinner fa-spin mr-2"></i> กำลังค้นหา...</td></tr>';
  try {
    const rows = await Auth.searchUsers(term);
    if (!rows.length) { tbody.innerHTML = '<tr><td colspan="4" class="text-center py-6 text-gray-400">ไม่พบผู้ใช้</td></tr>'; return; }
    const ROLE = { USER: 'ผู้สมัคร', ADMIN: 'เจ้าหน้าที่', SUPERUSER: 'Super Admin' };
    tbody.innerHTML = rows.map(p => {
      userCache.set(p.id, p);
      const btn = p.id === user.id
        ? '<span class="text-xs text-gray-400 italic">(บัญชีของคุณ)</span>'
        : `<button class="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 font-bold text-xs" onclick="resetPw('${escHtml(p.id)}')"><i class="fa-solid fa-key mr-1"></i> รีเซ็ตรหัสผ่าน</button>`;
      return `<tr class="hover:bg-gray-50">
        <td class="px-6 py-3 font-bold text-gray-800">${escHtml(p.full_name || '-')}</td>
        <td class="px-6 py-3 font-mono text-gray-600">${escHtml(p.citizen_id)}</td>
        <td class="px-6 py-3 text-center text-xs font-bold">${escHtml(ROLE[p.role] || p.role)}${p.status === 'INACTIVE' ? ' <span class="text-rose-600">(ระงับ)</span>' : ''}</td>
        <td class="px-6 py-3 text-center">${btn}</td></tr>`;
    }).join('');
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="4" class="text-center py-4 text-rose-500">Error: ${escHtml(e.message)}</td></tr>`;
  }
}

document.getElementById('userSearch').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); searchUsersForReset(); } });
