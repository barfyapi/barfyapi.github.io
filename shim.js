// Barf Yapı – Firebase katmanı.
// Uygulama kodu Claude'daki sürümle aynı kalsın diye claude.use('db' | 'user' | 'downloads')
// arayüzünü Firebase (Firestore + Google girişi) ile sağlar.
(function () {
  'use strict';
  const CFG = window.BARF_CONFIG;
  const ALLOWED = CFG.allowed.map(e => e.toLowerCase());
  const V = '10.12.2', B = 'https://www.gstatic.com/firebasejs/' + V + '/';
  const clean = d => JSON.parse(JSON.stringify(d, (k, v) => (v === undefined ? null : v)));
  let ready = null, mods = null;

  // ---- Giriş ekranı ----
  const GATE_CSS = `#gate{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:#151515;color:#fff;font:16px/1.5 Archivo,system-ui,sans-serif;padding:24px}
#gate[hidden]{display:none}
#gate .box{width:100%;max-width:360px;text-align:center;display:flex;flex-direction:column;gap:16px;align-items:center}
#gate h1{margin:0;font-size:40px;font-weight:800}#gate h1 span{color:#ff3b30}
#gate .stripe{height:10px;width:100%;background:repeating-linear-gradient(-45deg,#ffc400 0 16px,#151515 16px 32px);border-radius:3px}
#gate p{margin:0;color:#bbb;font-size:14px}
#gate button{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:52px;border:0;border-radius:12px;background:#ffc400;color:#151515;font:inherit;font-weight:800;font-size:17px;cursor:pointer}
#gate button.alt{background:transparent;color:#fff;border:2px solid #444;font-weight:600;font-size:15px;min-height:44px}
#gate .err{color:#ff7466;font-size:14px;min-height:1.5em}`;
  function gateEl() {
    let g = document.getElementById('gate');
    if (g) return g;
    const st = document.createElement('style'); st.textContent = GATE_CSS; document.head.appendChild(st);
    g = document.createElement('div'); g.id = 'gate'; g.hidden = true;
    g.innerHTML = `<div class="box"><h1>B<span>a</span>rf Y<span>a</span>pı</h1><div class="stripe"></div>
<p id="gateTxt">Devam etmek için Google hesabınla giriş yap.</p>
<button type="button" id="gateBtn"><svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>Google ile giriş yap</button>
<button type="button" class="alt" id="gateOut" hidden>Başka hesapla gir</button>
<div class="err" id="gateErr" role="status"></div></div>`;
    (document.body || document.documentElement).appendChild(g);
    g.querySelector('#gateBtn').onclick = signIn;
    g.querySelector('#gateOut').onclick = async () => { const { A, auth } = mods; await A.signOut(auth); showGate(null); };
    return g;
  }
  function showGate(state, u) {
    const g = gateEl(); g.hidden = false;
    const txt = g.querySelector('#gateTxt'), out = g.querySelector('#gateOut'), err = g.querySelector('#gateErr');
    if (state === 'notallowed') {
      txt.textContent = (u && u.email ? u.email + ' hesabının ' : 'Bu hesabın ') + 'bu uygulamaya erişimi yok.';
      out.hidden = false; g.querySelector('#gateBtn').hidden = true;
    } else {
      txt.textContent = 'Devam etmek için Google hesabınla giriş yap.';
      out.hidden = true; g.querySelector('#gateBtn').hidden = false;
    }
    err.textContent = state && state !== 'notallowed' ? state : '';
  }
  function hideGate() { const g = document.getElementById('gate'); if (g) g.hidden = true; }
  async function signIn() {
    const { A, auth } = mods, p = new A.GoogleAuthProvider();
    p.setCustomParameters({ prompt: 'select_account' });
    const err = document.getElementById('gateErr'); err.textContent = '';
    try { await A.signInWithPopup(auth, p); }
    catch (e) {
      if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment' || e.code === 'auth/cancelled-popup-request')) {
        try { await A.signInWithRedirect(auth, p); } catch (e2) { err.textContent = 'Giriş yapılamadı: ' + (e2.code || e2.message); }
      } else if (e && e.code !== 'auth/popup-closed-by-user') {
        err.textContent = 'Giriş yapılamadı: ' + (e.code || e.message);
      }
    }
  }

  // ---- Firebase başlatma ----
  function boot() {
    if (ready) return ready;
    ready = (async () => {
      const [App, A, F] = await Promise.all([
        import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')
      ]);
      const app = App.initializeApp(CFG.firebase);
      const auth = A.getAuth(app);
      let fs;
      try { fs = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); }
      catch (e) { fs = F.getFirestore(app); }
      mods = { app, A, F, auth, fs };
      if (document.readyState === 'loading') await new Promise(r => document.addEventListener('DOMContentLoaded', r, { once: true }));
      try { await A.getRedirectResult(auth); } catch (e) { showGate('Giriş yapılamadı: ' + (e.code || e.message)); }
      const u = await new Promise(res => {
        A.onAuthStateChanged(auth, x => {
          if (x && ALLOWED.includes((x.email || '').toLowerCase())) { hideGate(); res(x); }
          else if (x) showGate('notallowed', x);
          else showGate(null);
        });
      });
      mods.u = u;
      mods.me = u.email.toLowerCase();
      F.setDoc(F.doc(fs, 'users', mods.me), { name: u.displayName || u.email, email: mods.me, at: Date.now() }, { merge: true }).catch(() => {});
      // İzin daha önce verildiyse bildirim kaydını sessizce tazele
      if (window.Notification && Notification.permission === 'granted') setTimeout(() => window.barfPush.enable(false).catch(() => {}), 1500);
      return mods;
    })();
    return ready;
  }

  // ---- claude.use('db') benzeri arayüz ----
  const wrapDoc = s => ({ id: s.id, exists: s.exists(), data: () => s.data(), metadata: { fromCache: s.metadata.fromCache } });
  function docApi(path) {
    return {
      async set(d) { const { F, fs } = await boot(); return F.setDoc(F.doc(fs, path), clean(d)); },
      async update(d) { const { F, fs } = await boot(); return F.updateDoc(F.doc(fs, path), clean(d)); },
      async delete() { const { F, fs } = await boot(); return F.deleteDoc(F.doc(fs, path)); },
      async get() { const { F, fs } = await boot(); return wrapDoc(await F.getDoc(F.doc(fs, path))); },
      onSnapshot(cb, err) {
        let off = null, dead = false;
        boot().then(({ F, fs }) => { if (!dead) off = F.onSnapshot(F.doc(fs, path), s => cb(wrapDoc(s)), err || (() => {})); });
        return () => { dead = true; off && off(); };
      }
    };
  }
  function colApi(path) {
    return {
      onSnapshot(cb, err) {
        let off = null, dead = false;
        boot().then(({ F, fs }) => {
          if (dead) return;
          off = F.onSnapshot(F.collection(fs, path), s => cb({ docs: s.docs.map(d => ({ id: d.id, data: () => d.data() })), metadata: { fromCache: s.metadata.fromCache } }), err || (() => {}));
        });
        return () => { dead = true; off && off(); };
      },
      async getAll() { const { F, fs } = await boot(); const s = await F.getDocs(F.collection(fs, path)); return s.docs.map(d => ({ id: d.id, data: d.data() })); }
    };
  }
  const dbApi = { doc: docApi, collection: colApi };
  const userApi = {
    async id() { return (await boot()).me; },
    async profiles(ids) {
      const { F, fs } = await boot(), out = {};
      await Promise.all([...new Set(ids)].map(async id => {
        try { const s = await F.getDoc(F.doc(fs, 'users', id)); if (s.exists()) { const n = String(s.data().name || ''); out[id] = { name: n.split(' ')[0] || n }; } } catch (e) {}
      }));
      return out;
    }
  };
  const dlApi = {
    async save({ filename, data }) {
      const blob = data instanceof Blob ? data : new Blob([data]);
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename || 'dosya';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    }
  };
  window.claude = {
    async use(name) {
      await boot();
      if (name === 'db') return dbApi;
      if (name === 'user') return userApi;
      if (name === 'downloads') return dlApi;
      return null;
    }
  };

  // ---- Bildirimler (Firebase Cloud Messaging) ----
  window.barfPush = {
    isOn() { return !!(window.Notification && Notification.permission === 'granted' && localStorage.getItem('barfPushTok')); },
    async enable(ask) {
      const { app, F, fs, me } = await boot();
      if (!('Notification' in window) || !('serviceWorker' in navigator)) throw new Error('Bu tarayıcı bildirimleri desteklemiyor. Chrome ile açıp tekrar dene.');
      if (!CFG.vapidKey) throw new Error('Bildirim ayarı henüz tamamlanmadı.');
      const M = await import(B + 'firebase-messaging.js');
      if (!(await M.isSupported())) throw new Error('Bu tarayıcı bildirimleri desteklemiyor. Chrome ile açıp tekrar dene.');
      let p = Notification.permission;
      if (p !== 'granted') { if (!ask) return false; p = await Notification.requestPermission(); }
      if (p !== 'granted') throw new Error('Bildirim izni verilmedi. Telefon ayarlarından Chrome / Barf Yapı için bildirimlere izin ver.');
      const reg = await navigator.serviceWorker.register('sw.js');
      await navigator.serviceWorker.ready;
      const tok = await M.getToken(M.getMessaging(app), { vapidKey: CFG.vapidKey, serviceWorkerRegistration: reg });
      if (!tok) throw new Error('Bildirim kaydı alınamadı.');
      const old = localStorage.getItem('barfPushTok');
      const upd = { tokens: F.arrayUnion(tok) };
      await F.setDoc(F.doc(fs, 'users', me), upd, { merge: true });
      if (old && old !== tok) F.updateDoc(F.doc(fs, 'users', me), { tokens: F.arrayRemove(old) }).catch(() => {});
      localStorage.setItem('barfPushTok', tok);
      return true;
    }
  };

  // ---- Çıkış ----
  window.barfSignOut = async () => { const { A, F, fs, me, auth } = await boot(); const t = localStorage.getItem('barfPushTok'); if (t) { await F.updateDoc(F.doc(fs, 'users', me), { tokens: F.arrayRemove(t) }).catch(() => {}); localStorage.removeItem('barfPushTok'); } await A.signOut(auth); location.reload(); };

  // ---- Claude sürümünden alınan yedeği içeri aktarma ----
  // Yedekteki eski kullanıcı kimlikleri e-posta adresleriyle değiştirilir:
  // yedeği alan kişi = şu an giriş yapan kişi, diğer kişi = izinli diğer hesap.
  window.barfImport = async (json, onProgress) => {
    const { F, fs, me } = await boot();
    const other = ALLOWED.find(e => e !== me) || me;
    const map = {};
    if (json.me) map[json.me] = me;
    const idOf = v => { if (!v) return v; if (ALLOWED.includes(String(v).toLowerCase())) return String(v).toLowerCase(); if (!(v in map)) map[v] = other; return map[v]; };
    const ops = [];
    for (const col of ['expenses', 'repay', 'deals']) {
      for (const it of json[col] || []) {
        const d = { ...it.data };
        if ('by' in d) d.by = idOf(d.by);
        if ('to' in d) d.to = idOf(d.to);
        ops.push([col + '/' + it.id, d]);
      }
    }
    if (json.meta && json.meta.sites) ops.push(['meta/sites', json.meta.sites]);
    for (const [oldId, p] of Object.entries(json.profiles || {})) {
      const em = idOf(oldId);
      if (em && p && p.name && em !== me) ops.push(['users/' + em, { name: p.name, email: em, at: Date.now() }]);
    }
    let done = 0;
    for (let i = 0; i < ops.length; i += 400) {
      const b = F.writeBatch(fs);
      for (const [path, d] of ops.slice(i, i + 400)) b.set(F.doc(fs, path), clean(d));
      await b.commit();
      done += Math.min(400, ops.length - i);
      onProgress && onProgress(done, ops.length);
    }
    return ops.length;
  };

  boot().catch(e => { try { showGate('Bağlanılamadı. İnternet bağlantını kontrol et. (' + (e.code || e.message) + ')'); } catch (_) {} });
})();
