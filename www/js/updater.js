/* EVIL DARK — OTA updater (يعمل فقط داخل تطبيق الأندرويد).
   القيم __GAME_VERSION__ و __REPO__ يعوّضها سكريبت البناء في GitHub Actions. */
const GAME_VERSION = "__GAME_VERSION__", GAME_REPO = "__REPO__";
function initUpdater() {
  const ver = document.getElementById('ver');
  if (ver) ver.textContent = GAME_VERSION.indexOf('__') < 0 ? 'v' + GAME_VERSION : 'dev';
  const C = window.Capacitor; if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  const U = C.Plugins && C.Plugins.CapacitorUpdater; if (!U) return;
  setTimeout(() => { try { U.notifyAppReady(); } catch (e) { } }, 3000);   // اللعبة اشتغلت بنجاح → لا تراجع للنسخة القديمة
  const gt = (a, b) => { a = String(a).split('.').map(Number); b = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const x = a[i] || 0, y = b[i] || 0; if (x !== y) return x > y; } return false; };
  let ov = null;
  const show = (t, p) => {
    if (!ov) {
      ov = document.createElement('div');
      ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#0b0c10;color:#eadfc6;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;font-family:Georgia,serif;letter-spacing:.14em';
      ov.innerHTML = '<div style="font-size:clamp(30px,8vw,60px);letter-spacing:.28em">EVIL <span style="color:#e0752b">DARK</span></div><div id="uptxt" style="font-size:15px;text-transform:uppercase"></div><div style="width:min(70vw,380px);height:6px;border-radius:3px;background:rgba(255,255,255,.14);overflow:hidden"><i id="upbar" style="display:block;height:100%;width:0;background:linear-gradient(90deg,#8c2a12,#ffb04a)"></i></div>';
      document.body.appendChild(ov);
    }
    document.getElementById('uptxt').textContent = t; document.getElementById('upbar').style.width = (p || 0) + '%';
  };
  const hide = () => { if (ov) { ov.remove(); ov = null; } };
  (async () => {
    try {
      const r = await fetch('https://github.com/' + GAME_REPO + '/releases/latest/download/version.json?t=' + Date.now(), { cache: 'no-store' });
      const j = await r.json();
      if (!j || !j.version || !j.url || !gt(j.version, GAME_VERSION)) return;
      show('Update ' + j.version + ' — downloading…', 0);
      await U.addListener('download', e => show('Downloading update… ' + (e.percent | 0) + '%', e.percent | 0));
      const b = await U.download({ url: j.url, version: j.version });
      show('Installing…', 100);
      await U.set({ id: b.id });
    } catch (e) { console.warn('update', e); hide(); }
  })();
}
