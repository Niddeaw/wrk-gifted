// ============================================================
// form-helpers.js — ตัวช่วยที่ใช้ร่วมกันในฟอร์ม register.html และ admin-walkin.html
//  - ปฏิทินวันเกิดแบบ พ.ศ.
//  - Autocomplete ที่อยู่ (Thailand.js)
//  - คัดลอกที่อยู่ตามทะเบียนบ้าน → ที่อยู่ปัจจุบัน
//  - คัดลอกข้อมูลบิดา/มารดา → ผู้ปกครอง (เลือกได้อย่างใดอย่างหนึ่ง)
// ต้องโหลดหลัง jQuery, flatpickr, Thailand.js
// ============================================================
const FormHelpers = {
  TH_MONTHS: ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน',
              'กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'],

  TH_DB: 'https://earthchie.github.io/jquery.Thailand.js/jquery.Thailand.js/database/db.json',

  _injectStyle() {
    if (document.getElementById('form-helpers-style')) return;
    const s = document.createElement('style');
    s.id = 'form-helpers-style';
    s.textContent = `
      .twitter-typeahead { display:block !important; width:100%; }
      .tt-menu { z-index: 70 !important; }
      .flatpickr-calendar .be-year-select {
        appearance:auto; background:transparent; border:0; outline:0; cursor:pointer;
        font:inherit; font-weight:400; color:inherit; padding:0 4px; margin-left:6px;
      }
      .flatpickr-calendar .be-year-select:hover { background: rgba(0,0,0,.06); }
    `;
    document.head.appendChild(s);
  },

  // ----------------------------------------------------------
  // 1) ปฏิทิน พ.ศ.
  //    - ค่าที่ส่งเข้า DB ยังเป็น ค.ศ. (Y-m-d) เหมือนเดิม
  //    - ช่องที่แสดงให้ผู้ใช้ และตัวเลือกปี แสดงเป็น พ.ศ.
  // ----------------------------------------------------------
  initThaiDatePicker(selector, { yearsBack = 30 } = {}) {
    this._injectStyle();
    const pad = n => String(n).padStart(2, '0');
    const months = this.TH_MONTHS;

    const buildYearSelect = (inst) => {
      const numWrap = inst.currentYearElement.parentNode;   // กล่องช่องปี ค.ศ. เดิม
      numWrap.style.display = 'none';
      const sel = document.createElement('select');
      sel.className = 'be-year-select';
      const nowBE = new Date().getFullYear() + 543;
      for (let y = nowBE; y >= nowBE - yearsBack; y--) {
        const o = document.createElement('option');
        o.value = y; o.textContent = y;
        sel.appendChild(o);
      }
      sel.addEventListener('change', () => inst.changeYear(parseInt(sel.value, 10) - 543));
      numWrap.parentNode.appendChild(sel);
      inst._beYearSelect = sel;
      sync(inst);
    };

    const sync = (inst) => {
      const sel = inst._beYearSelect;
      if (!sel) return;
      const be = inst.currentYear + 543;
      if (![...sel.options].some(o => +o.value === be)) {
        const o = document.createElement('option'); o.value = be; o.textContent = be; sel.appendChild(o);
      }
      sel.value = be;
    };

    return flatpickr(selector, {
      locale: 'th',
      altInput: true,
      altFormat: 'j F Y',
      dateFormat: 'Y-m-d',
      maxDate: 'today',
      disableMobile: true,
      // ค่าจริง (Y-m-d) เป็น ค.ศ. / ช่องแสดงผลเป็น พ.ศ.
      formatDate: (d, format) => {
        if (format === 'Y-m-d') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear() + 543}`;
      },
      onReady: (_s, _str, inst) => buildYearSelect(inst),
      onOpen: (_s, _str, inst) => sync(inst),
      onMonthChange: (_s, _str, inst) => sync(inst),
      onYearChange: (_s, _str, inst) => sync(inst),
      onValueUpdate: (_s, _str, inst) => sync(inst),
    });
  },

  // ----------------------------------------------------------
  // 2) Autocomplete ที่อยู่ (ตำบล/อำเภอ/จังหวัด/รหัสไปรษณีย์)
  //    ids = { sub, dist, prov, zip? }  → id ของ input
  // ----------------------------------------------------------
  bindThailand(ids, onFill) {
    this._injectStyle();
    const cfg = {
      database: this.TH_DB,
      $district: $('#' + ids.sub),
      $amphoe: $('#' + ids.dist),
      $province: $('#' + ids.prov),
      onDataFill: () => { if (onFill) onFill(); },
    };
    if (ids.zip) cfg.$zipcode = $('#' + ids.zip);
    $.Thailand(cfg);
  },

  // ----------------------------------------------------------
  // 2.1) ช่องค้นหาโรงเรียนเดิม (TomSelect + ค้นจากตาราง schools)
  //      เลือกแล้วเติม ตำบล/อำเภอ/จังหวัด/รหัสไปรษณีย์ ให้อัตโนมัติ
  //      ids = { sub, dist, prov, zip } → id ของ input ปลายทาง
  //      พิมพ์ชื่อที่ไม่มีในรายการได้ (create) แล้วกรอกที่อยู่เอง
  // ----------------------------------------------------------
  initSchoolSelect(selector, ids) {
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g,
      c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fill = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || '-'; };
    const ts = new TomSelect(selector, {
      valueField: 'value', labelField: 'text', searchField: ['text', 'addr'],
      maxItems: 1, create: true, persist: false,
      loadThrottle: 300, shouldLoad: q => q.trim().length >= 2,
      score: () => () => 1,                       // กรองที่ฐานข้อมูลแล้ว ไม่กรองซ้ำในเบราว์เซอร์
      sortField: [{ field: '$order' }],
      load: (q, cb) => {
        App.searchSchools(q)
          .then(rows => { ts.clearOptions(); cb(rows); })   // clearOptions คงตัวเลือกที่เลือกไว้
          .catch(err => { console.warn('ค้นหาโรงเรียนไม่สำเร็จ', err); cb(); });
      },
      render: {
        option: d => `<div><div>${esc(d.text)}</div>${d.addr ? `<div class="text-xs text-gray-500">${esc(d.addr)}</div>` : ''}</div>`,
        item: d => `<div>${esc(d.text)}</div>`,
        option_create: (d, e) => `<div class="create">ไม่พบในรายการ? ใช้ชื่อ "<strong>${e(d.input)}</strong>" แล้วกรอกที่อยู่เอง</div>`,
      },
      onChange: v => {
        const o = v && ts.options[v];
        if (!o || o.sub_district === undefined) return;   // ชื่อที่พิมพ์เอง → ไม่เติมที่อยู่
        fill(ids.sub, o.sub_district); fill(ids.dist, o.district);
        fill(ids.prov, o.province); fill(ids.zip, o.zipcode);
      },
    });
    return ts;
  },

  // ชื่อโรงเรียนที่จะบันทึก (ตัวเลือกจากฐานข้อมูลใช้รหัสเป็น value จึงต้องแปลงกลับเป็นชื่อ)
  schoolName(ts) {
    const v = ts && ts.getValue();
    if (!v) return '';
    const o = ts.options[v];
    return (o && o.name) || v;
  },

  // ----------------------------------------------------------
  // 3) คัดลอกที่อยู่ตามทะเบียนบ้าน → ที่อยู่ปัจจุบัน
  //    คืนค่าฟังก์ชัน sync() ไว้เรียกเมื่อต้นทางเปลี่ยน
  // ----------------------------------------------------------
  initCopyAddress(checkboxId) {
    const map = {
      house_no: 'current_house_no', moo: 'current_moo', soi: 'current_soi',
      sub_district: 'current_sub_district', district: 'current_district',
      province: 'current_province', zipcode: 'current_zipcode',
    };
    const cb = document.getElementById(checkboxId);
    const q = n => document.querySelector(`[name="${n}"]`);
    const lock = (el, on) => {
      el.readOnly = on;
      el.classList.toggle('bg-gray-100', on);
      el.classList.toggle('cursor-not-allowed', on);
    };
    const sync = () => {
      if (!cb.checked) return;
      for (const [s, t] of Object.entries(map)) { q(t).value = q(s).value; lock(q(t), true); }
    };
    cb.addEventListener('change', () => {
      if (cb.checked) sync();
      else for (const t of Object.values(map)) { q(t).value = ''; lock(q(t), false); }
    });
    // ถ้าแก้ที่อยู่ทะเบียนบ้านหลังติ๊กแล้ว ให้ตามไปอัปเดตด้วย
    Object.keys(map).forEach(s => {
      q(s).addEventListener('input', sync);
      q(s).addEventListener('change', sync);
    });
    return sync;
  },

  // ----------------------------------------------------------
  // 4) คัดลอกข้อมูลผู้ปกครองจากบิดา "หรือ" มารดา (เลือกได้อย่างใดอย่างหนึ่ง)
  //    ไม่ติ๊กเลย = กรอกเอง
  // ----------------------------------------------------------
  initParentCopy({ fatherCheckboxId, motherCheckboxId, getRelationTS }) {
    const fCb = document.getElementById(fatherCheckboxId);
    const mCb = document.getElementById(motherCheckboxId);
    const q = n => document.querySelector(`[name="${n}"]`);
    const parts = ['name', 'job', 'income', 'phone'];
    let locked = false;

    const lock = (el, on) => {
      el.readOnly = on;
      el.classList.toggle('bg-gray-100', on);
      el.classList.toggle('cursor-not-allowed', on);
    };

    const apply = () => {
      const src = fCb.checked ? 'father' : (mCb.checked ? 'mother' : null);
      const ts = getRelationTS ? getRelationTS() : null;

      if (src) {
        parts.forEach(p => { q('parent_' + p).value = q(`${src}_${p}`).value; lock(q('parent_' + p), true); });
        if (ts) {
          const rel = src === 'father' ? 'บิดา' : 'มารดา';
          if (!ts.options[rel]) ts.addOption({ value: rel, text: rel });
          ts.setValue(rel, true);
          ts.lock();
        }
        locked = true;
      } else if (locked) {
        parts.forEach(p => { q('parent_' + p).value = ''; lock(q('parent_' + p), false); });
        if (ts) { ts.unlock(); ts.clear(true); }
        locked = false;
      }
    };

    fCb.addEventListener('change', () => { if (fCb.checked) mCb.checked = false; apply(); });
    mCb.addEventListener('change', () => { if (mCb.checked) fCb.checked = false; apply(); });

    // แก้ข้อมูลบิดา/มารดาหลังติ๊กแล้ว ให้ตามไปอัปเดตช่องผู้ปกครอง
    ['father', 'mother'].forEach(src => parts.forEach(p => {
      q(`${src}_${p}`).addEventListener('input', () => {
        if ((src === 'father' && fCb.checked) || (src === 'mother' && mCb.checked)) apply();
      });
    }));
    return apply;
  },
};
