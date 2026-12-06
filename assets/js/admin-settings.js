// ============================================================
// admin-settings.js
// ============================================================

const user = Auth.requireAuth(['ADMIN','SUPERUSER']);
if (user) {
  const nameEl = document.getElementById('adminName');
  if (nameEl) nameEl.textContent = user.name || user.citizen_id;
  const roleEl = document.getElementById('adminRole');
  if (roleEl) roleEl.textContent = user.role === 'SUPERUSER' ? 'Super Admin' : 'ผู้ดูแลระบบ';
  
  initSettings();
}

let currentTab = 'system';
let currentCategory = 'job';
let optionsCache = [];
let sortableInstance = null;

// ============================================================
// Init
// ============================================================
function initSettings() {
  // Tab switching
  document.querySelectorAll('.setting-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const t = tab.dataset.tab;
      switchTab(t);
    });
  });

  loadSystemStatus();
  loadOptions('job');
}

function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.setting-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.tab === tab);
  });

  const sysPanel = document.getElementById('panel-system');
  const optPanel = document.getElementById('panel-options');

  if (tab === 'system') {
    sysPanel.classList.remove('d-none');
    optPanel.classList.add('d-none');
    loadSystemStatus();
  } else {
    sysPanel.classList.add('d-none');
    optPanel.classList.remove('d-none');
    currentCategory = tab;
    loadOptions(tab);
  }
}

// ============================================================
// System status toggle
// ============================================================
async function loadSystemStatus() {
  const isOpen = await Utils.getSystemStatus();
  const toggle = document.getElementById('sysToggle');
  const text = document.getElementById('sysStatusText');
  const desc = document.getElementById('sysStatusDesc');

  toggle.classList.toggle('on', isOpen);
  if (isOpen) {
    text.innerHTML = '<span class="text-success"><i class="bi bi-check-circle-fill"></i> ระบบเปิดรับสมัคร</span>';
    desc.textContent = 'นักเรียนสามารถส่งใบสมัครผ่านหน้าเว็บได้';
  } else {
    text.innerHTML = '<span class="text-danger"><i class="bi bi-x-circle-fill"></i> ระบบปิดรับสมัคร</span>';
    desc.textContent = 'นักเรียนไม่สามารถส่งใบสมัครออนไลน์ได้';
  }
}

async function toggleSystem() {
  const currentIsOpen = await Utils.getSystemStatus();
  const nextIsOpen = !currentIsOpen;
  const word = nextIsOpen ? 'เปิด' : 'ปิด';
  const color = nextIsOpen ? '#0d6efd' : '#dc2626';

  const r = await Swal.fire({
    icon: 'warning',
    title: 'ยืนยันการเปลี่ยนแปลง?',
    html: `คุณต้องการ <b>${word}รับสมัคร</b> ใช่หรือไม่?`,
    showCancelButton: true,
    confirmButtonColor: color,
    confirmButtonText: `ใช่, ${word}รับสมัคร`,
    cancelButtonText: 'ยกเลิก',
  });
  if (!r.isConfirmed) return;

  try {
    await Utils.setSystemStatus(nextIsOpen);
    await Utils.logAction(`เปลี่ยนสถานะระบบ`, user.name, `ตั้งค่า: ${word}รับสมัคร`);
    await loadSystemStatus();
    Swal.fire({ icon:'success', title:'บันทึกแล้ว', timer:1200, showConfirmButton:false });
  } catch (e) {
    Swal.fire('ผิดพลาด', e.message, 'error');
  }
}

// ============================================================
// Options CRUD
// ============================================================
async function loadOptions(category) {
  const tbody = document.getElementById('optionsTableBody');
  tbody.innerHTML = '<tr><td colspan="5" class="text-center py-4"><span class="spinner-border spinner-border-sm"></span> กำลังโหลด...</td></tr>';

  const { data, error } = await sb
    .from('settings')
    .select('*')
    .eq('category', category)
    .order('sort_order', { ascending: true });

  if (error) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center py-4 text-danger">${error.message}</td></tr>`;
    return;
  }

  optionsCache = data || [];
  renderOptionsTable();
}

function renderOptionsTable() {
  const tbody = document.getElementById('optionsTableBody');
  if (!optionsCache.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="text-center py-4 text-muted">ยังไม่มีรายการ — เพิ่มใหม่ได้ที่ด้านบน</td></tr>';
    return;
  }

  tbody.innerHTML = optionsCache.map(o => `
    <tr data-id="${o.id}">
      <td class="text-center"><i class="bi bi-grip-vertical drag-handle fs-5"></i></td>
      <td>
        <input class="form-control form-control-sm" value="${escapeHtml(o.value)}"
               onchange="updateField(${o.id}, 'value', this.value)">
      </td>
      <td>
        <input class="form-control form-control-sm" value="${escapeHtml(o.label || '')}"
               onchange="updateField(${o.id}, 'label', this.value)"
               placeholder="เหมือน value">
      </td>
      <td class="text-center">
        <div class="form-check form-switch d-inline-block">
          <input class="form-check-input" type="checkbox" ${o.is_active ? 'checked' : ''}
                 onchange="toggleActive(${o.id}, this.checked)">
        </div>
      </td>
      <td class="text-center">
        <button class="btn btn-sm btn-outline-danger" onclick="deleteOption(${o.id})" title="ลบ">
          <i class="bi bi-trash"></i>
        </button>
      </td>
    </tr>
  `).join('');

  // Sortable
  if (sortableInstance) sortableInstance.destroy();
  sortableInstance = Sortable.create(tbody, {
    handle: '.drag-handle',
    animation: 150,
    ghostClass: 'sortable-ghost',
    onEnd: async () => {
      const order = Array.from(tbody.querySelectorAll('tr')).map((tr, idx) => ({
        id: parseInt(tr.dataset.id),
        sort_order: idx + 1,
      }));
      // อัปเดต sort_order
      for (const item of order) {
        await sb.from('settings').update({ sort_order: item.sort_order }).eq('id', item.id);
      }
    }
  });
}

async function addOption() {
  const value = document.getElementById('newValue').value.trim();
  const label = document.getElementById('newLabel').value.trim();

  if (!value) return Swal.fire('กรอกไม่ครบ', 'กรุณากรอกค่า (value)', 'warning');

  Swal.fire({ title:'กำลังเพิ่ม...', allowOutsideClick:false, didOpen:()=>Swal.showLoading() });
  try {
    const maxOrder = optionsCache.reduce((m, o) => Math.max(m, o.sort_order || 0), 0);
    const { error } = await sb.from('settings').insert({
      category: currentCategory,
      value: value,
      label: label || value,
      sort_order: maxOrder + 1,
      is_active: true,
    });
    if (error) throw new Error(error.message);

    await Utils.logAction('เพิ่มตัวเลือก', user.name, `หมวด: ${currentCategory}, ค่า: ${value}`);
    document.getElementById('newValue').value = '';
    document.getElementById('newLabel').value = '';
    await loadOptions(currentCategory);
    Swal.fire({ icon:'success', title:'เพิ่มแล้ว', timer:1200, showConfirmButton:false });
  } catch (e) {
    Swal.fire('ผิดพลาด', e.message, 'error');
  }
}

async function updateField(id, field, value) {
  const { error } = await sb.from('settings').update({ [field]: value }).eq('id', id);
  if (error) {
    Swal.fire('ผิดพลาด', error.message, 'error');
    await loadOptions(currentCategory);
    return;
  }
  // update local cache
  const opt = optionsCache.find(o => o.id === id);
  if (opt) opt[field] = value;
}

async function toggleActive(id, isActive) {
  const { error } = await sb.from('settings').update({ is_active: isActive }).eq('id', id);
  if (error) {
    Swal.fire('ผิดพลาด', error.message, 'error');
    await loadOptions(currentCategory);
    return;
  }
  const opt = optionsCache.find(o => o.id === id);
  if (opt) opt.is_active = isActive;
}

async function deleteOption(id) {
  const opt = optionsCache.find(o => o.id === id);
  if (!opt) return;

  const r = await Swal.fire({
    title: 'ยืนยันการลบ?',
    html: `ลบรายการ <b>"${escapeHtml(opt.label || opt.value)}"</b>?<br>
           <span class="text-danger small">ข้อมูลที่เคยใช้ในใบสมัครเก่าจะไม่หาย แต่จะไม่มีใน dropdown อีก</span>`,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    confirmButtonText: 'ลบ',
    cancelButtonText: 'ยกเลิก',
  });
  if (!r.isConfirmed) return;

  const { error } = await sb.from('settings').delete().eq('id', id);
  if (error) return Swal.fire('ผิดพลาด', error.message, 'error');

  await Utils.logAction('ลบตัวเลือก', user.name, `หมวด: ${currentCategory}, ค่า: ${opt.value}`);
  await loadOptions(currentCategory);
  Swal.fire({ icon:'success', title:'ลบแล้ว', timer:1000, showConfirmButton:false });
}

// ============================================================
// Helpers
// ============================================================
function escapeHtml(s) {
  if (!s) return '';
  return s.toString()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}