// ============================================================
// Application CRUD
// ============================================================
const App = {
  async checkDuplicate(citizenId, excludeAppId = null) {
    let q = sb.from('applications').select('app_id').eq('citizen_id', citizenId);
    if (excludeAppId) q = q.neq('app_id', excludeAppId);
    const { data, error } = await q;
    if (error) throw error;
    return data.length > 0;
  },

  // ---------- ตัวเลือก dropdown จากตาราง settings ----------
  async getSettings(category) {
    const { data, error } = await sb.from('settings').select('*')
      .eq('category', category).eq('is_active', true).order('sort_order', { ascending: true });
    if (error) throw error;
    return data || [];
  },

  // ---------- ตั้งค่า GAS (เก็บใน system_config) ----------
  GAS_KEYS: ['GAS_URL',
    'M1_UPLOAD_FOLDER', 'M1_PDF_TEMPLATE', 'M1_PDF_FOLDER',
    'M4_UPLOAD_FOLDER', 'M4_PDF_TEMPLATE', 'M4_PDF_FOLDER'],

  async getGasConfigAll() {
    const { data, error } = await sb.from('system_config').select('key,value').in('key', this.GAS_KEYS);
    if (error) throw error;
    const m = {};
    (data || []).forEach(r => { m[r.key] = (r.value || '').trim(); });
    return m;
  },

  // grade: 'ม.1' | 'ม.4'  → { url, folderId, templateId, pdfFolderId }
  async getGasConfig(grade) {
    const p = grade === 'ม.4' ? 'M4' : 'M1';
    const m = await this.getGasConfigAll();
    return {
      url: m.GAS_URL || '',
      folderId: m[p + '_UPLOAD_FOLDER'] || '',
      templateId: m[p + '_PDF_TEMPLATE'] || '',
      pdfFolderId: m[p + '_PDF_FOLDER'] || '',
    };
  },

  // ---------- บีบอัดรูปก่อนอัปโหลด (ลดขนาด/กัน GAS timeout) ----------
  compressImage(file, maxSize = 1600, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        let { width: w, height: h } = img;
        const scale = Math.min(1, maxSize / Math.max(w, h));
        w = Math.round(w * scale); h = Math.round(h * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);   // กันพื้นหลังดำเมื่อเป็น PNG โปร่งใส
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve({ base64: dataUrl.split(',')[1], mimeType: 'image/jpeg' });
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้')); };
      img.src = url;
    });
  },

  // ---------- เรียก GAS ----------
  // ใช้ text/plain เพื่อเลี่ยง CORS preflight (GAS ไม่รองรับ OPTIONS)
  async callGas(gasUrl, payload) {
    const res = await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error('เชื่อมต่อ GAS ไม่สำเร็จ (HTTP ' + res.status + ')');
    const json = await res.json();
    if (json.status !== 'success') throw new Error(json.message || 'GAS ตอบกลับผิดพลาด');
    return json;
  },

  // files = { photo, id_card, transcript } (File) — ส่งมาเฉพาะรูปที่ต้องการอัปโหลดก็ได้
  // คืนค่าเฉพาะ URL ของรูปที่อัปโหลด เช่น { photo_url, id_card_url, transcript_url }
  async uploadDocuments(citizenId, files, gas) {
    const defs = [
      { key: 'photo',      suffix: 'photo',      col: 'photo_url' },
      { key: 'id_card',    suffix: 'idcard',     col: 'id_card_url' },
      { key: 'transcript', suffix: 'transcript', col: 'transcript_url' },
    ];
    const todo = defs.filter(d => files && files[d.key]);
    const results = await Promise.all(todo.map(async d => {
      const { base64, mimeType } = await this.compressImage(files[d.key]);
      const r = await this.callGas(gas.url, {
        action: 'upload',
        folderId: gas.folderId,
        fileName: `${citizenId}_${d.suffix}.jpg`,   // ชื่อซ้ำ = GAS ลบไฟล์เก่าให้เอง
        mimeType, base64,
      });
      return [d.col, r.url];
    }));
    return Object.fromEntries(results);
  },

  // ---------- สร้าง PDF จาก Google Slide Template ----------
  // Placeholder ใน Template:  {{FIRST_NAME}} {{APP_ID}} ... (ชื่อคอลัมน์ตัวพิมพ์ใหญ่)
  //   รูปภาพ: ใส่กล่องรูป/ข้อความ {{PHOTO_IMAGE}}  {{ID_CARD_IMAGE}}  {{TRANSCRIPT_IMAGE}}
  buildPdfReplacements(d) {
    const r = {};
    Object.entries(d).forEach(([k, v]) => { r[`{{${k.toUpperCase()}}}`] = v == null ? '' : String(v); });
    const addr = (a) => `${a.h || '-'} ม.${a.m || '-'} ซ.${a.s || '-'} ต.${a.sd || '-'} อ.${a.d || '-'} จ.${a.p || '-'} ${a.z || ''}`.trim();
    r['{{FULL_NAME}}'] = `${d.prefix || ''}${d.first_name || ''} ${d.last_name || ''}`.trim();
    r['{{DOB_THAI}}'] = d.dob ? Utils.formatThaiDate(d.dob) : '-';
    r['{{CREATED_THAI}}'] = Utils.formatThaiDate(d.created_at || new Date().toISOString());
    r['{{ADDRESS}}'] = addr({ h: d.house_no, m: d.moo, s: d.soi, sd: d.sub_district, d: d.district, p: d.province, z: d.zipcode });
    r['{{CURRENT_ADDRESS}}'] = addr({ h: d.current_house_no, m: d.current_moo, s: d.current_soi, sd: d.current_sub_district, d: d.current_district, p: d.current_province, z: d.current_zipcode });
    r['{{PHOTO_IMAGE}}'] = d.photo_url || '';
    r['{{ID_CARD_IMAGE}}'] = d.id_card_url || '';
    r['{{TRANSCRIPT_IMAGE}}'] = d.transcript_url || '';
    return r;
  },

  async generatePdf(appData, gas) {
    return this.callGas(gas.url, {
      action: 'generate_pdf',
      templateId: gas.templateId,
      pdfFolderId: gas.pdfFolderId,
      fileName: appData.app_id,
      replacements: this.buildPdfReplacements(appData),
    });
  },

  // ---------- สร้างใบสมัคร ----------
  // files + gas : ถ้าส่งมา จะอัปโหลดรูป 3 ใบก่อนบันทึก และสร้าง PDF หลังบันทึก
  async create(formData, files = null, gas = null, onProgress = null) {
    const say = (m) => { try { if (onProgress) onProgress(m); } catch (_) {} };
    const user = Auth.getUser();
    const fullName = `${formData.prefix||''}${formData.first_name} ${formData.last_name}`.trim();

    // 1. ถ้ายังไม่ได้ล็อกอิน (สมัครจากหน้า public)
    if (!user) {
      try {
        const authData = await Auth.register(formData.citizen_id, formData.citizen_id, fullName);
        // ถ้าระบบมี session กลับมา (ปิด confirm email) ให้ล็อกอินเข้าไปเลย
        if (authData.session) {
          await Auth.login(formData.citizen_id, formData.citizen_id);
        }
      } catch (err) {
        // ถ้าสร้าง user ไม่สำเร็จ (เช่น email ซ้ำ) ให้ข้ามไปแล้วบันทึกใบสมัครต่อ
        console.warn('Auth Register warning:', err.message);
      }
    }

    // 2. อัปโหลดรูป 3 ใบไปที่ Google Drive (ผ่าน GAS) ก่อนบันทึก
    //    ถ้าอัปโหลดไม่สำเร็จ จะหยุดและไม่บันทึกใบสมัคร (กันใบสมัครที่ไม่มีเอกสาร)
    let urls = {};
    if (files && gas) {
      if (!gas.url || !gas.folderId) throw new Error('ยังไม่ได้ตั้งค่า URL GAS หรือโฟลเดอร์อัปโหลด');
      say('กำลังอัปโหลดเอกสาร...');
      urls = await this.uploadDocuments(formData.citizen_id, files, gas);
    }

    // 3. insert application (RLS อนุญาตให้ anon บันทึกได้)
    say('กำลังบันทึกใบสมัคร...');
    const payload = { ...formData, ...urls, status: 'PENDING', recorded_by: fullName };
    delete payload.role;

    const { data, error } = await sb.from('applications').insert(payload).select().single();
    if (error) throw new Error(error.message);

    await Utils.logAction('สมัครเรียนใหม่ (ออนไลน์)', fullName, `สร้างใบสมัคร: ${data.app_id}`);
    return data;
  },

  // ---------- ผู้สมัครแก้ไขใบสมัครของตัวเอง (ได้จนกว่าจะอนุมัติ) ----------
  // files: { photo, id_card, transcript } เลือกมาเฉพาะรูปที่ต้องการเปลี่ยน (ไม่ใส่ = ใช้ไฟล์เดิม)
  async updateOwn(appId, formData, files = null, gas = null, onProgress = null) {
    const say = (m) => { try { if (onProgress) onProgress(m); } catch (_) {} };
    const user = Auth.getUser();
    if (!user) throw new Error('กรุณาเข้าสู่ระบบก่อน');

    // ตรวจสถานะล่าสุดจากฐานข้อมูลทุกครั้ง (ไม่เชื่อค่าที่ค้างในหน้าเว็บ)
    const current = await this.getByAppId(appId);
    if (!current) throw new Error('ไม่พบใบสมัคร');
    if (current.citizen_id !== user.citizen_id) throw new Error('ไม่มีสิทธิ์แก้ไขใบสมัครนี้');
    if (current.status === 'APPROVED') throw new Error('ใบสมัครได้รับการอนุมัติแล้ว ไม่สามารถแก้ไขได้');

    let urls = {};
    if (files && Object.values(files).some(Boolean)) {
      if (!gas || !gas.url || !gas.folderId) throw new Error('ยังไม่ได้ตั้งค่า URL GAS หรือโฟลเดอร์อัปโหลด');
      say('กำลังอัปโหลดเอกสาร...');
      urls = await this.uploadDocuments(current.citizen_id, files, gas);
    }

    const updates = { ...formData, ...urls, updated_at: new Date().toISOString() };
    // ฟิลด์ที่ผู้สมัครแก้เองไม่ได้
    ['id','app_id','created_at','role','citizen_id','grade_level','student_code','reading_eval',
     'reject_reason','exam_room','recorded_by','status'].forEach(k => delete updates[k]);
    // ถ้าเคยถูกปฏิเสธ แล้วผู้สมัครแก้ไข → ส่งกลับไปรอตรวจสอบใหม่
    if (current.status === 'REJECTED') updates.status = 'PENDING';

    say('กำลังบันทึกการแก้ไข...');
    const { data, error } = await sb.from('applications').update(updates).eq('app_id', appId).select().single();
    if (error) throw new Error(error.message);

    const fullName = `${data.prefix || ''}${data.first_name || ''} ${data.last_name || ''}`.trim();
    await Utils.logAction('แก้ไขใบสมัคร (ผู้สมัคร)', fullName, `อัปเดต: ${appId}`);
    return data;
  },

  async getByCitizen(citizenId) {
    const { data, error } = await sb.from('applications').select('*').eq('citizen_id', citizenId).maybeSingle();
    if (error) throw error;
    return data;
  },

  async getByAppId(appId) {
    const { data, error } = await sb.from('applications').select('*').eq('app_id', appId).maybeSingle();
    if (error) throw error;
    return data;
  },

  async getAll() {
    const { data, error } = await sb.from('applications').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },

  async update(appId, formData, adminName) {
    const updates = { ...formData, updated_at: new Date().toISOString() };
    delete updates.id; delete updates.app_id; delete updates.created_at; delete updates.role;
    if (adminName) updates.recorded_by = adminName;

    const { data, error } = await sb.from('applications').update(updates).eq('app_id', appId).select().single();
    if (error) throw new Error(error.message);

    await Utils.logAction('แก้ไขใบสมัคร', adminName || 'SELF', `อัปเดต: ${appId}`);
    return data;
  },

  async updateStatus(appId, status, studentCode, readingEval, adminName, rejectReason = null) {
    const updates = { status, updated_at: new Date().toISOString() };
    if (adminName) updates.recorded_by = adminName;
    if (studentCode) updates.student_code = studentCode;
    if (readingEval) updates.reading_eval = readingEval;
    
    // อัปเดตเหตุผล (ถ้าไม่ผ่าน) หรือล้างค่า (ถ้าผ่าน)
    if (status === 'REJECTED' && rejectReason) {
      updates.reject_reason = rejectReason;
    } else if (status === 'APPROVED') {
      updates.reject_reason = null;
    }

    if (studentCode) {
      const { data: dup } = await sb.from('applications').select('app_id').eq('student_code', studentCode).neq('app_id', appId);
      if (dup && dup.length > 0) throw new Error(`เลขประจำตัวผู้เข้าสอบ "${studentCode}" ถูกใช้งานไปแล้ว`);
    }

    const { data, error } = await sb.from('applications').update(updates).eq('app_id', appId).select().single();
    if (error) throw new Error(error.message);

    const logDetail = status === 'REJECTED' ? `${appId} → ${status} (เหตุผล: ${rejectReason})` : `${appId} → ${status}`;
    await Utils.logAction('เปลี่ยนสถานะใบสมัคร', adminName || 'SYSTEM', logDetail);
    return data;
  },

  async delete(appId, adminName) {
    const { error } = await sb.from('applications').delete().eq('app_id', appId);
    if (error) throw new Error(error.message);
    await Utils.logAction('ลบใบสมัคร', adminName || 'SUPERUSER', `ลบ: ${appId}`);
  }
};