// อัปเดตโปรแกรม: อัตโนมัติเมื่อไม่มีคนใช้ หรือทันทีเมื่อผู้ดูแลกดปุ่ม
const IDLE = 5 * 60000;
// u = autoUpdater, on() เปิดอัตโนมัติไหม, lastUse() เวลาที่มีคนใช้ล่าสุด, install() สำรองข้อมูลแล้วติดตั้ง คืน false ถ้าสำรองไม่ได้
module.exports = function updates({ u, on, lastUse, install, idle = IDLE, retry = 20000, tries = 45, delay = 1500 }) {
  u.autoDownload = true; u.autoInstallOnAppQuit = false; u.logger = null; let msg = '', ver = '', ready = false, loading = false, manual = false, want = false, left = 0, gone = false, t;
  const go = () => { if (gone) return; gone = true; msg = `กำลังติดตั้งเวอร์ชัน ${ver} โปรแกรมจะปิดแล้วเปิดใหม่เอง`; setTimeout(() => { if (install()) return; gone = want = false; msg = 'สำรองข้อมูลก่อนอัปเดตไม่สำเร็จ จึงยังไม่ติดตั้ง ดูว่าพื้นที่ในเครื่องพอไหม แล้วลองใหม่'; }, delay); };
  const look = async () => { try { await u.checkForUpdates(); } catch { } }; // ความผิดพลาดแจ้งผ่านเหตุการณ์ error
  u.on('update-not-available', () => { msg = 'เป็นเวอร์ชันล่าสุดแล้ว'; want = false; });
  u.on('update-available', i => { ver = i.version; loading = true; msg = `กำลังดาวน์โหลดเวอร์ชัน ${ver}`; });
  u.on('download-progress', p => { if (loading) msg = `กำลังดาวน์โหลดเวอร์ชัน ${ver} ${Math.floor(p.percent)}%`; });
  u.on('update-downloaded', i => { ver = i.version; ready = true; loading = false; if (want) go(); else msg = `เวอร์ชัน ${ver} พร้อมแล้ว กดอัปเดตทันที หรือรอให้ติดตั้งเองเมื่อไม่มีคนใช้งาน 5 นาที`; });
  u.on('error', e => {
    console.error('update', e.message); loading = false; if (!want) { msg = 'ตรวจอัปเดตไม่สำเร็จ จะลองใหม่ภายหลัง'; return; }
    if (left-- <= 0) { want = false; msg = 'ยังอัปเดตไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่ภายหลัง'; return; }
    msg = e.code === 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND' ? 'ไฟล์ของเวอร์ชันใหม่ยังเตรียมไม่เสร็จ โปรแกรมจะรอแล้วติดตั้งให้เอง' : 'ยังดาวน์โหลดไม่ได้ โปรแกรมกำลังลองใหม่เอง'; clearTimeout(t); t = setTimeout(() => want && !loading && !ready && look(), retry);
  });
  const check = async force => { if (!force && !on() || ready || loading || want) return; manual = !!force; msg = 'กำลังตรวจอัปเดต'; await look(); };
  return {
    auto: () => check(false), check: () => check(true), state: () => ({ msg, busy: want || loading || gone }),
    tick: () => { if (ready && !gone && (on() || manual) && Date.now() - lastUse() >= idle) go(); },
    now: () => { if (gone) return; if (ready) { want = true; return go(); } const was = want; want = true; left = tries; if (!loading && !was) { msg = 'กำลังตรวจอัปเดต'; look(); } }
  };
};
