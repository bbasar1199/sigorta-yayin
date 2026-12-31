// bismillahirrahmanirrahim ya allah
'use strict';
/* cep-bas.js — SİGORTA TAKİP CEP: programın sunucusu telefonun içinde (cep-sunucu.js). Ekran paketinden ÖNCE yüklenir.
   /api/ istekleri ağa gitmez, burada karşılanır. Kayıtlar IndexedDB 'sigorta-cep' içinde ŞİFRELİ durur; internete hiçbir kayıt gönderilmez.
   ŞİFRE DÜZENİ: rastgele bir veri anahtarı (AES-256-GCM) her dosyayı şifreler; bu anahtar PIN ve KURTARMA KODU ile ayrı ayrı sarılıdır.
   İkisi de kaybolursa kayıtlar açılamaz. Kurtarma kodu telefon yedeğinin de parolasıdır. Yanlış PIN silmez, bekletir. */
(() => {
  const DB_AD = 'sigorta-cep', TUR = 600000, DENEME_GUN = 30, YEDEK_BAS = 'SIGORTA-CEP-YEDEK-1', KILIT_MS = 5 * 60000;
  const ACIK_ANAHTAR = 'MCowBQYDK2VwAyEAD9LkbpZW64MXXNHAY7M6VgI4gsTusjOMR0KierH8StU='; // server/src/lib/lisans.ts'teki açık anahtar (derle.mjs koyar)
  const HARF = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const enc = new TextEncoder(), dec = new TextDecoder();
  const rast = (n) => crypto.getRandomValues(new Uint8Array(n));
  const asilFetch = window.fetch.bind(window);
  const S = () => window.CepSunucu;
  const CEP = (window.CEP = { surum: '26.12.311834' });
  let ANAHTAR = null, KOD = '', CIHAZ = null, acildi;
  const hazir = new Promise((c) => (acildi = c));

  /* ---------- IndexedDB ---------- */
  let _db = null;
  const dbAc = () => _db || (_db = new Promise((coz, hata) => {
    const a = indexedDB.open(DB_AD, 1);
    a.onupgradeneeded = () => a.result.createObjectStore('k');
    a.onerror = () => { _db = null; hata(a.error); };
    a.onsuccess = () => { a.result.onclose = () => { _db = null; }; coz(a.result); };
  }));
  async function idb(kip, is) {
    const db = await dbAc();
    return new Promise((coz, hata) => {
      let tx;
      try { tx = db.transaction('k', kip, { durability: 'strict' }); } catch (e) { _db = null; hata(e); return; }
      const i = is(tx.objectStore('k'));
      tx.oncomplete = () => coz(i && i.result);
      tx.onerror = tx.onabort = () => hata(tx.error && tx.error.name === 'QuotaExceededError' ? new Error('Telefonda yer kalmadı, kayıt yazılamadı') : tx.error || new Error('Kayıt yazılamadı'));
    });
  }
  const oku = (k) => idb('readonly', (s) => s.get(k));

  /* ---------- şifreleme ---------- */
  const akis = async (v, a) => new Uint8Array(await new Response(new Blob([v]).stream().pipeThrough(a)).arrayBuffer());
  const sikistir = (v) => akis(v, new CompressionStream('gzip')), ac = (v) => akis(v, new DecompressionStream('gzip'));
  async function turet(gizli, tuz) {
    const h = await crypto.subtle.importKey('raw', enc.encode(gizli), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: tuz, iterations: TUR, hash: 'SHA-256' }, h, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const aesIle = async (a, v) => { const iv = rast(12); return { iv, v: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, a, v)) }; };
  const aesAc = async (a, p) => new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: p.iv }, a, p.v));
  const sarGizli = async (gizli, ham) => { const tuz = rast(16); return { tuz, ...(await aesIle(await turet(gizli, tuz), ham)) }; };
  const cozGizli = async (gizli, p) => aesAc(await turet(gizli, p.tuz), p);
  const anahtarAl = (ham) => crypto.subtle.importKey('raw', ham, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const kodSade = (k) => String(k || '').toUpperCase().replace(/[^A-Z2-9]/g, '');
  const harfli = (n) => [...rast(n)].map((b) => HARF[b % 32]).join('');
  const gruplu = (k) => k.replace(/(.{4})(?=.)/g, '$1-');
  const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
  const b64Coz = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
  const gun = () => new Date().toLocaleDateString('sv-SE');
  const gunFark = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  function pinDenetle(p) {
    if (!/^\d{6,12}$/.test(p)) throw new Error('PIN 6-12 rakam olmalı');
    if (/^(\d)\1+$/.test(p) || '01234567890123'.includes(p) || '98765432109876'.includes(p)) throw new Error('Bu PIN kolay tahmin edilir, başka bir PIN seçin');
  }

  /* ---------- kasa ---------- */
  async function kasaKur(pin, kod) {
    const ham = rast(32);
    ANAHTAR = await anahtarAl(ham);
    KOD = kodSade(kod);
    await idb('readwrite', (s) => { s.clear(); });
    const kasa = { surum: 1, pin: await sarGizli(pin, ham), kod: await sarGizli(KOD, ham), kodSakli: await aesIle(ANAHTAR, enc.encode(KOD)) };
    await idb('readwrite', (s) => s.put(kasa, 'kasa'));
    try { if (navigator.storage?.persist) await navigator.storage.persist(); } catch { /* */ }
  }
  async function kasaAc(gizli, yol) {
    const kasa = await oku('kasa'), ham = await cozGizli(gizli, kasa[yol]);
    ANAHTAR = await anahtarAl(ham);
    KOD = dec.decode(await aesAc(ANAHTAR, kasa.kodSakli));
    return ham;
  }
  async function pinDegistir(eski, yeni) {
    pinDenetle(yeni);
    const kasa = await oku('kasa');
    let ham;
    try { ham = await cozGizli(eski, kasa.pin); } catch { throw new Error('PIN yanlış'); }
    kasa.pin = await sarGizli(yeni, ham);
    await idb('readwrite', (s) => s.put(kasa, 'kasa'));
  }

  /* ---------- kayıtlar ---------- */
  let sira = Promise.resolve();
  const siraya = (f) => { const p = sira.then(f, f); sira = p.catch(() => {}); return p; };
  const cihazYaz = (d) => idb('readwrite', (s) => s.put((CIHAZ = { ...CIHAZ, ...d }), 'cihaz'));
  /** Sunucunun değiştirdiği dosyalar tek işlemde yazılır; yazılamazsa "kirli" kalır, sonraki istekte yeniden denenir. */
  const kaydet = () => siraya(async () => {
    const liste = await S().degisenler();
    if (!liste.length) return;
    const hazirlar = [];
    for (const [ad, v] of liste) hazirlar.push([ad, v ? await aesIle(ANAHTAR, await sikistir(v)) : null]);
    await idb('readwrite', (s) => { for (const [ad, p] of hazirlar) p ? s.put(p, 'd:' + ad) : s.delete('d:' + ad); });
    S().onaylandi();
  });
  async function yukle() {
    const liste = [];
    for (const k of await idb('readonly', (s) => s.getAllKeys())) if (k.startsWith('d:')) liste.push([k.slice(2), await ac(await aesAc(ANAHTAR, await oku(k)))]);
    CIHAZ = await oku('cihaz');
    if (!CIHAZ) await cihazYaz({ kod: gruplu(harfli(16)), ilk: gun(), son: gun() });
    else if (gun() > CIHAZ.son) await cihazYaz({ son: gun() });
    await S().baslat(liste);
    await kaydet();
  }
  /** Bütün kayıtları verilen dosya kümesiyle değiştirir (yedekten / bilgisayardan yükleme). */
  async function degistir(dosyalar) {
    const hazirlar = [];
    for (const [ad, v] of dosyalar) hazirlar.push([ad, await aesIle(ANAHTAR, await sikistir(v))]);
    await siraya(async () => {
      const eski = (await idb('readonly', (s) => s.getAllKeys())).filter((k) => k.startsWith('d:'));
      await idb('readwrite', (s) => { for (const k of eski) s.delete(k); for (const [ad, p] of hazirlar) s.put(p, 'd:' + ad); });
    });
  }

  /* ---------- lisans: bilgisayardaki Lisans Üretici'nin kodu; makine kodu yerine telefonun CİHAZ KODU ---------- */
  async function lisansGecerli(kod) {
    const L = S().lisans, imza = L.koddanImza(L.kodSadelestir(kod));
    if (!imza) return false;
    const der = b64Coz(ACIK_ANAHTAR);
    let anahtar;
    try { anahtar = await crypto.subtle.importKey('spki', der, { name: 'Ed25519' }, false, ['verify']); }
    catch { throw new Error('Bu telefonun tarayıcısı lisans kodunu doğrulayamıyor; tarayıcıyı güncelleyin'); }
    return crypto.subtle.verify({ name: 'Ed25519' }, anahtar, imza, enc.encode(L.kodGovdesi(CIHAZ.kod)));
  }
  async function lisansDurumu() {
    if (CIHAZ.lisans && (await lisansGecerli(CIHAZ.lisans))) return { lisansli: true, yazabilir: true };
    const bugun = gun() > CIHAZ.son ? gun() : CIHAZ.son; // telefonun tarihi geri alınsa da süre uzamaz
    const kalan = Math.max(0, DENEME_GUN - gunFark(CIHAZ.ilk, bugun));
    return { lisansli: false, yazabilir: kalan > 0, kalan };
  }

  /* ---------- yedek ve bilgisayarla taşıma ---------- */
  const damga = () => new Date().toLocaleString('sv-SE').replace(/[-:]/g, '').replace(' ', '-').slice(0, 13);
  async function telefonYedegi() {
    await kaydet();
    const zip = S().zipSync(Object.fromEntries(S().hepsi()), { level: 6 });
    const p = await sarGizli(KOD, zip);
    return new File([[YEDEK_BAS, gun(), b64(p.tuz), b64(p.iv), b64(p.v)].join('\n')], `SigortaCep-Yedek-${damga()}.txt`, { type: 'text/plain' });
  }
  async function telefonYedegiOku(metin, kod) {
    const [bas, , tuz, iv, v] = metin.split('\n');
    if (bas !== YEDEK_BAS) throw new Error('Bu dosya bir Sigorta Cep yedeği değil');
    let zip;
    try { zip = await cozGizli(kodSade(kod), { tuz: b64Coz(tuz), iv: b64Coz(iv), v: b64Coz(v) }); } catch { throw new Error('Kurtarma kodu yanlış ya da dosya bozuk'); }
    return Object.entries(S().unzipSync(zip));
  }
  /** Bilgisayarla alışverişte geçen dosyalar. Belge ekleri (pdf/, belgeler/, gelen/), kullanıcılar ve anahtarlar GEÇMEZ. */
  const ORTAK = /^(policeler\/\d{4}\.json|gecmis\/\d{4}-\d{2}\.jsonl|acente-logo\.(png|jpg|webp)|(meta|tanimlar|ajanda|gelirgider|teklifler|mutabakat|musteriler|denetim|cop|finans|hesap-kesimi)\.json)$/;
  const gizliSil = (o) => {
    if (o && typeof o === 'object') for (const k of Object.keys(o)) /sifre|parola|password|secret|token|anahtar$/i.test(k) && typeof o[k] === 'string' ? (o[k] = '') : gizliSil(o[k]);
    return o;
  };
  // Bilgisayarın yedek parolası kabı (server/src/store/jsonStore.ts): "SGRTYDK1" + salt16 + iv12 + tag16 + AES-GCM(zip); anahtar scrypt N=16384 r=8 p=1
  async function scrypt(parola, tuz) {
    const h = await crypto.subtle.importKey('raw', enc.encode(parola.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    const pb = async (s, bayt) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: s, iterations: 1, hash: 'SHA-256' }, h, bayt * 8));
    const N = 16384, r = 8, W = 32 * r;
    const B = new Uint32Array((await pb(tuz, 128 * r)).buffer);
    const V = new Uint32Array(N * W), X = B.slice(), Y = new Uint32Array(W), T = new Uint32Array(16), x = new Uint32Array(16);
    const R = (a, b) => (a << b) | (a >>> (32 - b));
    const salsa = () => {
      x.set(T);
      for (let i = 0; i < 8; i += 2) {
        for (const [a, b, c, d] of CEYREK) {
          x[b] ^= R((x[a] + x[d]) | 0, 7); x[c] ^= R((x[b] + x[a]) | 0, 9);
          x[d] ^= R((x[c] + x[b]) | 0, 13); x[a] ^= R((x[d] + x[c]) | 0, 18);
        }
      }
      for (let i = 0; i < 16; i++) T[i] = (T[i] + x[i]) | 0;
    };
    const karistir = () => {
      T.set(X.subarray(W - 16));
      for (let i = 0; i < 2 * r; i++) {
        for (let k = 0; k < 16; k++) T[k] ^= X[i * 16 + k];
        salsa();
        Y.set(T, ((i >> 1) + (i & 1) * r) * 16);
      }
      X.set(Y);
    };
    for (let i = 0; i < N; i++) { V.set(X, i * W); karistir(); }
    for (let i = 0; i < N; i++) { const j = X[W - 16] & (N - 1); for (let k = 0; k < W; k++) X[k] ^= V[j * W + k]; karistir(); }
    return pb(new Uint8Array(X.buffer), 32);
  }
  const CEYREK = [[0, 4, 8, 12], [5, 9, 13, 1], [10, 14, 2, 6], [15, 3, 7, 11], [0, 1, 2, 3], [5, 6, 7, 4], [10, 11, 8, 9], [15, 12, 13, 14]];
  async function pcYedegiOku(bayt, parola) {
    if (dec.decode(bayt.subarray(0, 8)) === 'SGRTYDK1') {
      if (!parola) throw new Error('Bu yedek şifreli; yedek parolasını yazın');
      const k = await anahtarAl(await scrypt(parola, bayt.subarray(8, 24)));
      const veri = new Uint8Array(bayt.length - 52 + 16);
      veri.set(bayt.subarray(52)); veri.set(bayt.subarray(36, 52), bayt.length - 52);
      try { bayt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bayt.subarray(24, 36) }, k, veri)); } catch { throw new Error('Yedek parolası yanlış ya da dosya bozuk'); }
    }
    let z;
    try { z = S().unzipSync(bayt, { filter: (f) => ORTAK.test(f.name) || f.name === 'ayarlar.json' }); } catch { throw new Error('Yedek dosyası açılamadı (ZIP değil ya da bozuk)'); }
    if (!z['meta.json'] && !Object.keys(z).some((k) => k.startsWith('policeler/'))) throw new Error('Bu dosya bir Sigorta Takip yedeği değil');
    for (const [ad, v] of Object.entries(z)) {
      if (ad.endsWith('.json')) {
        let j;
        try { j = JSON.parse(dec.decode(v).replace(/^\uFEFF/, '')); } catch { throw new Error(`Yedekteki ${ad} bozuk, yükleme yapılmadı`); }
        if (ad === 'ayarlar.json') z[ad] = enc.encode(JSON.stringify(gizliSil(j)));
      }
    }
    return Object.entries(z);
  }
  async function pcIcinZip() {
    await kaydet();
    // meta.json gitmez: bilgisayarın kullanıcı sayacı bozulmasın (poliçe sayacı açılışta en büyük numaradan bulunur)
    return new File([S().zipSync(Object.fromEntries(S().hepsi().filter(([ad]) => ORTAK.test(ad) && ad !== 'meta.json')), { level: 6 })], `sigorta-${gun()}_cep.zip`, { type: 'application/zip' });
  }
  async function dosyaVer(dosya) {
    if (navigator.canShare?.({ files: [dosya] })) {
      try { await navigator.share({ files: [dosya] }); return; } catch (e) { if (e.name === 'AbortError') throw new Error('Paylaşma iptal edildi'); }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(dosya);
    a.download = dosya.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  /* ---------- /api/ istekleri ---------- */
  const json = (v, durum = 200) => new Response(JSON.stringify(v), { status: durum, headers: { 'Content-Type': 'application/json' } });
  const KAPALI = /^\/(giris(?!\/kullanicilar)|cikis|sifre|guncelleme|sistem|erisim|ihsan|bilge|gelen-kutusu|devir|portal-|kullanicilar|yedek\/|yedek$|cihazlar|telefon-kopyasi|bildirim|gonderim\/(deneme|gonder|teklifler)|policeler\/\d+\/kart|policeler\/\d+\/belgeler|takvim\/anahtar)/;
  async function karsila(yontem, u, istek) {
    const yol = u.pathname.slice(u.pathname.indexOf('/api/') + 4);
    if (yol === '/surum') return json({ surum: CEP.surum });
    if (yol === '/ui-nabiz' || yol.startsWith('/pencere-')) return json({ ok: true });
    if (yol === '/lisans' && yontem === 'GET') return json({ gerekli: false, gecerli: true, makine: '', ad: '', tarih: '', hakSahibi: '', gelistirici: '' });
    await hazir;
    if (yontem === 'GET' && yol === '/yedek/uyarilar') return json({ uyarilar: [] });
    if (yontem === 'GET' && yol === '/gonderim/durum') return json({ sms: false, eposta: false }); // programdan gönderim telefonda yok
    if (KAPALI.test(yol)) {
      if (yontem === 'GET' && /\/belgeler$/.test(yol)) return json([]);
      return json({ hata: 'Bu bölüm telefon sürümünde yok' }, 404);
    }
    if (/^\/policeler\/\d+\/pdf$/.test(yol) && yontem === 'PUT') return json({ ok: true, telefonda: false }); // PDF okunur ama saklanmaz
    const yazma = !['GET', 'HEAD'].includes(yontem) && !/^\/(pdf\/ayikla|aktar\/onizle|arac-doldur|tc-tamamla)/.test(yol);
    if (yazma && !(await lisansDurumu()).yazabilir) return json({ hata: 'Deneme süresi doldu. Kayıt eklemek için sol alttaki telefon düğmesinden lisans kodunu girin (yedek alabilirsiniz).' }, 403);
    const basliklar = {};
    istek.headers.forEach((v, k) => (basliklar[k] = v));
    const govde = ['GET', 'HEAD'].includes(yontem) ? null : new Uint8Array(await istek.arrayBuffer());
    const c = await S().istek({ method: yontem, url: '/api' + yol + u.search, headers: basliklar, body: govde });
    try { await kaydet(); } catch (e) { return json({ hata: e.message }, 500); }
    return new Response([204, 205, 304].includes(c.status) || yontem === 'HEAD' ? null : c.body, { status: c.status, headers: c.headers });
  }
  window.fetch = async (girdi, ayar) => {
    const u = new URL(typeof girdi === 'string' || girdi instanceof URL ? girdi : girdi.url, location.href);
    if (u.origin !== location.origin || !u.pathname.includes('/api/')) return asilFetch(girdi, ayar);
    const istek = new Request(u, ayar);
    return karsila(istek.method, u, istek);
  };
  navigator.sendBeacon = () => true;
  // Ayrı pencerede açılan belge sayfaları (makbuz, teklif belgesi…) aynı pencerede açılır
  const asilAc = window.open.bind(window);
  window.open = (url, ...a) => {
    if (typeof url === 'string' && url.startsWith('/') && !url.startsWith('//')) { location.hash = url; return window; }
    return asilAc(url, ...a);
  };

  // Sayfa alt klasörde ve #'li adreste: '/…' bağlantıları uygulama içinde açılır; '/api/…' dosyaları telefondan verilir
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href^="/"]');
    if (!a || a.getAttribute('href').startsWith('//')) return;
    e.preventDefault();
    const yol = a.getAttribute('href');
    if (!yol.startsWith('/api/')) { location.hash = yol; return; }
    window.fetch(yol).then(async (r) => dosyaVer(new File([await r.blob()], a.getAttribute('download') || 'sigorta-dosya', { type: r.headers.get('content-type') || '' }))).catch((h) => alert(h.message));
  }, true);
  // <img src="/api/…"> ağa gider; içeriği telefondan alınıp yerine konur (acente logosu)
  new MutationObserver(() => {
    for (const r of document.querySelectorAll('img[src^="/api/"]')) {
      const yol = r.getAttribute('src');
      r.removeAttribute('src');
      window.fetch(yol).then(async (c) => (c.ok ? (r.src = URL.createObjectURL(await c.blob())) : r.dispatchEvent(new Event('error')))).catch(() => {});
    }
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });

  /* ---------- ekran: kilit, kurulum, telefon paneli ---------- */
  const el = (etiket, ozellik = {}, ...cocuk) => {
    const e = Object.assign(document.createElement(etiket), ozellik);
    e.append(...cocuk.filter((c) => c != null && c !== false));
    return e;
  };
  const stil = `.cep-ortu{position:fixed;inset:0;z-index:100000;background:#10233f;color:#fff;overflow:auto;padding:20px;font:16px/1.45 system-ui,sans-serif}
.cep-kutu{max-width:420px;margin:0 auto;display:flex;flex-direction:column;gap:10px}
.cep-kutu h1{font-size:20px;margin:12px 0 0}.cep-kutu h2{font-size:16px;margin:14px 0 0}.cep-kutu p{margin:0;opacity:.9}
.cep-kutu input{min-height:44px;border-radius:8px;border:0;padding:8px 12px;font-size:16px;width:100%;box-sizing:border-box;background:#fff;color:#111}
.cep-kutu button{min-height:46px;border-radius:8px;border:0;background:#2f7de1;color:#fff;font-size:16px;font-weight:600;padding:8px 12px}
.cep-kutu button.ikincil{background:#ffffff22}.cep-hata{color:#ffd1d1;min-height:1.4em}
.cep-kod{font:700 20px/1.6 ui-monospace,monospace;background:#ffffff18;padding:12px;border-radius:8px;text-align:center;word-break:break-all;user-select:all}
.cep-onay{display:flex;gap:8px;align-items:center}.cep-onay input{width:22px;min-height:22px}
#cep-dugme{position:fixed;left:12px;bottom:calc(76px + env(safe-area-inset-bottom));z-index:9000;width:48px;height:48px;border-radius:24px;border:0;background:#10233f;color:#fff;font-size:22px;box-shadow:0 2px 8px #0005}
@media print{#cep-dugme,.cep-ortu{display:none!important}}`;
  const girdi = (ipucu, tur = 'password', ek = {}) => el('input', { type: tur, placeholder: ipucu, autocomplete: 'off', inputMode: tur === 'password' ? 'numeric' : 'text', ...ek });
  const dugme = (yazi, is, ikincil) => {
    const b = el('button', { type: 'button', textContent: yazi, className: ikincil ? 'ikincil' : '' });
    b.onclick = async () => {
      const hata = b.closest('.cep-ortu').querySelector('.cep-hata');
      hata.textContent = 'Bekleyin…';
      b.disabled = true;
      try { hata.textContent = (await is()) || ''; } catch (e) { hata.textContent = e.message; }
      b.disabled = false;
    };
    return b;
  };
  let ortu = null;
  function goster(...icerik) {
    ortu?.remove();
    ortu = el('div', { className: 'cep-ortu' }, el('div', { className: 'cep-kutu' }, ...icerik, el('div', { className: 'cep-hata' })));
    document.body.appendChild(ortu);
  }
  const kapat = () => { ortu?.remove(); ortu = null; };
  const acilisaGec = () => { kapat(); dugmeKoy(); acildi(); };

  function kurulumEkrani() {
    const p1 = girdi('PIN (6-12 rakam)'), p2 = girdi('PIN (tekrar)');
    goster(
      el('h1', { textContent: 'Sigorta Takip Cep' }),
      el('p', { textContent: 'Kayıtlar yalnız bu telefonda, şifreli durur. İnternete gönderilmez. iPhone kullanıyorsanız önce Paylaş › Ana Ekrana Ekle yapıp programı oradan açın.' }),
      p1, p2,
      dugme('Devam', async () => {
        pinDenetle(p1.value);
        if (p1.value !== p2.value) throw new Error('PIN’ler aynı değil');
        kodEkrani(p1.value, harfli(20));
      }),
      dugme('Elimde telefon yedeği var', async () => yedektenKurEkrani(), true),
    );
  }
  function kodEkrani(pin, kod) {
    const onay = el('input', { type: 'checkbox' });
    goster(
      el('h1', { textContent: 'Kurtarma kodunuz' }),
      el('p', { textContent: 'PIN’i unutursanız kayıtlar yalnız bu kodla açılır. Telefon yedeğinin parolası da budur. Kâğıda yazın; ikisi de kaybolursa kayıtlar geri getirilemez.' }),
      el('div', { className: 'cep-kod', textContent: gruplu(kod) }),
      el('label', { className: 'cep-onay' }, onay, 'Kodu yazdım'),
      dugme('Başla', async () => {
        if (!onay.checked) throw new Error('Önce kodu yazıp kutuyu işaretleyin');
        await kasaKur(pin, kod);
        await yukle();
        acilisaGec();
      }),
    );
  }
  function yedektenKurEkrani() {
    const dosya = el('input', { type: 'file', accept: '.txt' }), kod = girdi('Kurtarma kodu', 'text'), pin = girdi('Yeni PIN (6-12 rakam)');
    goster(
      el('h1', { textContent: 'Telefon yedeğinden kur' }),
      dosya, kod, pin,
      dugme('Yükle', async () => {
        if (!dosya.files[0]) throw new Error('Yedek dosyasını seçin');
        pinDenetle(pin.value);
        const icerik = await telefonYedegiOku(await dosya.files[0].text(), kod.value);
        await kasaKur(pin.value, kod.value);
        await degistir(icerik);
        await yukle();
        acilisaGec();
      }),
      dugme('Geri', async () => kurulumEkrani(), true),
    );
  }
  let yanlis = 0;
  function kilitEkrani(kodla) {
    const g = girdi(kodla ? 'Kurtarma kodu' : 'PIN', kodla ? 'text' : 'password');
    const yeni = kodla && girdi('Yeni PIN (6-12 rakam)');
    const ac_ = async () => {
      if (yanlis >= 5) await new Promise((c) => setTimeout(c, Math.min(60000, (yanlis - 4) * 5000)));
      if (kodla) pinDenetle(yeni.value);
      let ham;
      try { ham = await kasaAc(kodla ? kodSade(g.value) : g.value, kodla ? 'kod' : 'pin'); }
      catch { yanlis++; throw new Error(kodla ? 'Kurtarma kodu yanlış' : 'PIN yanlış'); }
      if (kodla) { const kasa = await oku('kasa'); kasa.pin = await sarGizli(yeni.value, ham); await idb('readwrite', (s) => s.put(kasa, 'kasa')); }
      await yukle();
      acilisaGec();
    };
    goster(
      el('h1', { textContent: 'Sigorta Takip Cep' }),
      g, yeni || null,
      dugme('Aç', ac_),
      dugme(kodla ? 'PIN ile aç' : 'PIN’i unuttum', async () => kilitEkrani(!kodla), true),
    );
    g.onkeydown = (e) => e.key === 'Enter' && ortu.querySelector('button').click();
    g.focus();
  }

  async function panel() {
    const d = await lisansDurumu();
    const lis = girdi('Lisans kodu', 'text');
    const pc = el('input', { type: 'file', accept: '.zip,.szip' }), pcParola = girdi('Yedek parolası (şifreliyse)', 'password', { inputMode: 'text' });
    const tel = el('input', { type: 'file', accept: '.txt' }), telKod = girdi('O yedeğin kurtarma kodu', 'text');
    const eski = girdi('Eski PIN'), yeni = girdi('Yeni PIN'), kodPin = girdi('PIN'), kodKutu = el('div', { className: 'cep-kod', hidden: true });
    const eminMi = (soru) => { if (!confirm(soru)) throw new Error('Vazgeçildi'); };
    const sonYedek = CIHAZ.sonYedek ? `Son yedek: ${CIHAZ.sonYedek.split('-').reverse().join('.')}` : 'Henüz yedek alınmadı';
    goster(
      el('h1', { textContent: 'Telefon' }),
      el('p', { textContent: `${S().sayi()} poliçe · sürüm ${CEP.surum}` }),
      dugme('Kapat', async () => kapat(), true),
      el('h2', { textContent: 'Yedek' }),
      el('p', { textContent: `${sonYedek}. Kayıtların tek kopyası bu telefonda; yedeği başka bir yere de gönderin.` }),
      dugme('Telefon yedeği al', async () => { await dosyaVer(await telefonYedegi()); await cihazYaz({ sonYedek: gun() }); return 'Yedek hazır'; }),
      tel, telKod,
      dugme('Telefon yedeğini geri yükle', async () => {
        if (!tel.files[0]) throw new Error('Yedek dosyasını seçin');
        const icerik = await telefonYedegiOku(await tel.files[0].text(), telKod.value || KOD);
        eminMi('Telefondaki bütün kayıtlar yedektekilerle DEĞİŞTİRİLECEK. Devam edilsin mi?');
        await degistir(icerik);
        location.reload();
      }, true),
      el('h2', { textContent: 'Bilgisayardan telefona' }),
      el('p', { textContent: 'Bilgisayardaki programın yedeğini (.zip / .szip) seçin. Birleştirmez: telefondaki kayıtlar silinip yedektekiler gelir. Belge ve PDF ekleri gelmez.' }),
      pc, pcParola,
      dugme('Telefona aktar', async () => {
        if (!pc.files[0]) throw new Error('Yedek dosyasını seçin');
        const icerik = await pcYedegiOku(new Uint8Array(await pc.files[0].arrayBuffer()), pcParola.value);
        eminMi('Telefondaki bütün kayıtlar bilgisayar yedeğindekilerle DEĞİŞTİRİLECEK. Devam edilsin mi?');
        await degistir(icerik);
        location.reload();
      }),
      el('h2', { textContent: 'Telefondan bilgisayara' }),
      el('p', { textContent: 'Bu dosyayı bilgisayarda Ayarlar › Yedek › “dosyadan geri yükle” ile açın. Birleştirmez: bilgisayardaki poliçe ve kayıtlar telefondakilerle değiştirilir; kullanıcılar, ayarlar ve PDF ekleri bilgisayarda kalır. Dosya ŞİFRESİZDİR ve TC no içerir; aktardıktan sonra silin.' }),
      dugme('Bilgisayar için dosya ver', async () => { eminMi('Dosya şifresizdir ve müşteri bilgilerini (TC no dahil) içerir. Verilsin mi?'); await dosyaVer(await pcIcinZip()); return 'Dosya hazır'; }, true),
      el('h2', { textContent: 'Lisans' }),
      el('p', { textContent: d.lisansli ? 'Lisanslı.' : d.yazabilir ? `Deneme: ${d.kalan} gün kaldı.` : 'Deneme süresi doldu.' }),
      el('p', { textContent: 'Telefonun cihaz kodu:' }),
      el('div', { className: 'cep-kod', textContent: CIHAZ.kod }),
      d.lisansli ? null : lis,
      d.lisansli ? null : dugme('Lisansı gir', async () => {
        if (!(await lisansGecerli(lis.value))) throw new Error('Lisans kodu bu telefon için geçerli değil');
        await cihazYaz({ lisans: lis.value });
        return 'Lisans kaydedildi';
      }),
      el('h2', { textContent: 'PIN ve kurtarma kodu' }),
      eski, yeni,
      dugme('PIN değiştir', async () => { await pinDegistir(eski.value, yeni.value); return 'PIN değişti'; }, true),
      kodPin, kodKutu,
      dugme('Kurtarma kodunu göster', async () => {
        try { await cozGizli(kodPin.value, (await oku('kasa')).pin); } catch { throw new Error('PIN yanlış'); }
        kodKutu.textContent = gruplu(KOD);
        kodKutu.hidden = false;
      }, true),
      dugme('Kilitle', async () => location.reload(), true),
    );
  }
  function dugmeKoy() {
    const b = el('button', { id: 'cep-dugme', type: 'button', textContent: '📱', title: 'Telefon: yedek, aktarım, lisans', ariaLabel: 'Telefon: yedek, aktarım, lisans' });
    b.onclick = () => panel().catch((e) => alert(e.message));
    document.body.appendChild(b);
  }

  addEventListener('DOMContentLoaded', async () => {
    document.head.appendChild(el('style', { textContent: stil }));
    try {
      if (!crypto.subtle || !window.CompressionStream) throw new Error('Tarayıcı eski ya da adres güvenli (https) değil');
      (await oku('kasa')) ? kilitEkrani(false) : kurulumEkrani();
    } catch (e) {
      goster(el('h1', { textContent: 'Açılamadı' }), el('p', { textContent: e.message }));
    }
    let gizlendi = 0;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) gizlendi = Date.now();
      else if (gizlendi && ANAHTAR && Date.now() - gizlendi > KILIT_MS) location.reload();
    });
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js?v=' + CEP.surum).catch(() => {});
  });
})();
