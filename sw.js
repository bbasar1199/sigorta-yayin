// bismillahirrahmanirrahim ya allah
// Cep: program dosyaları telefonda saklanır, internet olmadan açılır. Kayıtlar burada DEĞİL (IndexedDB, şifreli).
const ONBELLEK = 'sigorta-cep-26.12.311834';
const DOSYALAR = ["./","./asistan.jpg","./cep-bas.js","./cep-sunucu.js","./index.html","./logo.png","./manifest.webmanifest","./pdf.worker.mjs","./simge.png","./assets/AcikHesap-DPUrnsAK.js","./assets/AkilliRaporlar-DYgRxjCa.js","./assets/Ayarlar-cUld_-Pj.js","./assets/AyarlarEk-CuAlt3xU.js","./assets/AyarlarEk2-BvansxSO.js","./assets/AyarlarEntegrasyon-CwDo0DMK.js","./assets/AyarlarKisisel-D9po6jy_.js","./assets/AyarlarYedek-DT3AW3ga.js","./assets/Belge-DQbCjsvU.js","./assets/bransAlanlari-COZSnKYh.js","./assets/CariEkstre-B10UfPO9.js","./assets/DogrudanGonder-CO3OgbP9.js","./assets/Faaliyet-CiajjMrP.js","./assets/Finans-B0FDAPC5.js","./assets/finans-C_oqQooC.js","./assets/Firsatlar-B_n6r2Zp.js","./assets/GecmisListesi-BO11qhkT.js","./assets/GelenKutusu-BQd6MNjb.js","./assets/GelirGider-B2PSUkrJ.js","./assets/Guncelleme-CUmO3MSz.js","./assets/Hasarlar-D-xdAMZo.js","./assets/HasarPanel-CDU8kCoM.js","./assets/Hatirlatma-53_KeOQa.js","./assets/index-BXAWPJHO.css","./assets/index-sdKuG_q4.js","./assets/Kurulum-Co9Vm9c8.js","./assets/Makbuz-DSHBsT7u.js","./assets/MusteriDetay-BHo9iuRR.js","./assets/Musteriler-rNtkntuv.js","./assets/Mutabakat-CrgSrMX-.js","./assets/Notlar-BPJH0nZx.js","./assets/OdemePanel-Bzkojxbp.js","./assets/pdfEksik-BVxkVRTn.js","./assets/Performans-B48VUgxl.js","./assets/PoliceBelgesi-fIqo7rgD.js","./assets/PoliceDetay-BEyJVKpU.js","./assets/PoliceForm-l3t-9UhN.js","./assets/PoliceGorunum-C83UMkY3.js","./assets/PortalHesaplari-CTdZDLUb.js","./assets/Raporlar-Dyz5Dz2-.js","./assets/RaporlarOrtak-DZhx6NVi.js","./assets/suzgec-NnyKs5m5.js","./assets/TanimSecim-mRxBxgbE.js","./assets/TeklifBelgesi-2SFSpN5Z.js","./assets/TeklifCalisma-pr9UpLzG.js","./assets/TeklifGonder-9tS7bIhc.js","./assets/TeklifKarsilastirma-D8YrzCCh.js","./assets/Teklifler-nkpg_q-_.js","./assets/teklifMesaj-h7WY3iad.js","./assets/TeklifSunum-BcTis7kb.js","./assets/TelefonlaGonder-DuCtIceI.js","./assets/TopluPdf-Pwc68tlk.js","./assets/Uygulama-Blg7XThO.js","./assets/VadePanel-BDlGa1iO.js","./assets/VeriAraclari-HnPQlrTz.js","./assets/Yardim-D73nCMsg.js","./assets/YenilemeAnalizi-Dr-KIKjJ.js","./assets/zeyilAmac-BqFmpkb5.js","./kilavuz/index.html"];
self.addEventListener('install', (e) => e.waitUntil(caches.open(ONBELLEK).then((c) => c.addAll(DOSYALAR)).then(() => self.skipWaiting())));
// Aynı adresteki başka programların önbelleğine dokunulmaz: yalnız 'sigorta-cep-' ile başlayanlar silinir
self.addEventListener('activate', (e) =>
  e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k.startsWith('sigorta-cep-') && k !== ONBELLEK).map((k) => caches.delete(k)))).then(() => self.clients.claim())),
);
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(
    caches.open(ONBELLEK).then(async (c) => (await c.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' ? c.match('./') : null) || fetch(e.request)),
  );
});
