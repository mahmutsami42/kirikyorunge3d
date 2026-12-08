import type { EnemyDef, IslandDef, MissionDef, UpgradeCat, UpgradeDef } from './types';

// ---------------------------------------------------------------------------
// ON DESTİNASYON — İlk dokuzu yüzen ada, onuncusu gerçek gezegen (Asterion)
// ---------------------------------------------------------------------------
const I = (o: IslandDef): IslandDef => o;

export const ISLANDS: IslandDef[] = [
  I({ id: 'capa9', index: 1, name: 'Çapa-9', kind: 'island', title: 'Hurda Adası ve Tersane Kalıntısı',
    desc: 'Eski bir yörünge tersanesinin enkazına bağlı dev sanayi adası. Ufuk Filosu\'nun başlangıç üssü ve ana merkezi.',
    radius: 1600, mapPos: [0, 0, 0], ground: [0x6c6760, 0x7a5a42, 0x4a4d52], rock: 0x4a4038,
    skyTop: 0x1c4f8f, skyHorizon: 0xe0a574, fog: 0xc59a78, fogDensity: 0.00032, sun: 0xffd9a8, amp: 26, freq: 0.0021,
    water: null, waterColor: 0x1a4a5a, component: 'Çapa Dişlisi', recruits: ['kivilcim', 'taret'],
    missions: ['Uyanış', 'Zaman Denemesi', 'Karakol Baskını', 'Gizli Depolar'], boss: 'Kül Muhafızı', playable: true }),
  I({ id: 'neris', index: 2, name: 'Neris', kind: 'island', title: 'Okyanus ve Resif Adası',
    desc: 'Asılı şelaleler, fırtına bulutları, deniz kayalıkları ve terk edilmiş araştırma platformları.',
    radius: 1300, mapPos: [0, 40, -7500], ground: [0x7d8a82, 0x5a6c6a, 0xb8aa88], rock: 0x3d4a52,
    skyTop: 0x16384f, skyHorizon: 0x8ab6c4, fog: 0x7fa2ae, fogDensity: 0.00055, sun: 0xd8ecff, amp: 24, freq: 0.0026,
    water: 4, waterColor: 0x1d6f86, component: 'Gelgit Çekirdeği', recruits: ['mercan', 'poyraz'],
    missions: ['Kurtarma Sinyali', 'Fırtına Koridoru'], boss: 'Fırtına Bekçisi', playable: true }),
  I({ id: 'namar', index: 3, name: 'Namar', kind: 'island', title: 'Kızıl Çöl Adası',
    desc: 'Kanyonlar, mesalar, maden yolları, toz fırtınaları ve hareketli ikmal konvoyları.',
    radius: 1500, mapPos: [-9000, 300, -14500], ground: [0xb4542c, 0xc9814a, 0x8a3e24], rock: 0x6a3320,
    skyTop: 0x5a2a2a, skyHorizon: 0xf0a060, fog: 0xc87e4e, fogDensity: 0.0006, sun: 0xffc080, amp: 70, freq: 0.0018,
    water: null, waterColor: 0, component: 'Kızıl Dingil', recruits: ['cekic', 'ok'],
    missions: ['Konvoy Pususu', 'Toz Fırtınası'], boss: 'Kum Kıran', playable: true }),
  I({ id: 'veyra', index: 4, name: 'Veyra', kind: 'island', title: 'Biyolüminesan Orman Adası',
    desc: 'Parlayan bitkiler, devasa kökler, kadim kalıntılar ve gizli patikalarla dolu orman.',
    radius: 1400, mapPos: [6500, -200, -20000], ground: [0x1f4a3a, 0x2c6a52, 0x3a3a2a], rock: 0x2a3a30,
    skyTop: 0x0a1a3a, skyHorizon: 0x2a7a8a, fog: 0x1a4a4a, fogDensity: 0.0009, sun: 0x9affd0, amp: 38, freq: 0.0024,
    water: null, waterColor: 0, component: 'Kök Mührü', recruits: ['hayalet', 'yanki'],
    missions: ['Gizli Patikalar', 'Kök Bulmacası'], boss: 'Kök Ana', playable: true }),
  I({ id: 'sarn', index: 5, name: 'Sarn', kind: 'island', title: 'Buzul Adası',
    desc: 'Buzullar, buz mağaraları, donmuş tesisler, auroralar ve düşük yerçekimi bölgeleri.',
    radius: 1300, mapPos: [14500, 800, -12500], ground: [0xdde8f0, 0xaac4d8, 0x7a8a9a], rock: 0x6a7a8a,
    skyTop: 0x0a1a40, skyHorizon: 0x70c8d8, fog: 0xa8cce0, fogDensity: 0.00065, sun: 0xcfe8ff, amp: 45, freq: 0.002,
    water: null, waterColor: 0, component: 'Don Çemberi', recruits: ['siper'],
    missions: ['Aurora Geçidi', 'Donmuş Tesis'], boss: 'Buz Tutucu', playable: true }),
  I({ id: 'kovan', index: 6, name: 'Kovan', kind: 'island', title: 'Sanayi Kovanı',
    desc: 'Fabrikalar, iskeleler, tersaneler, montaj hatları ve sıfır yerçekimli iç mekanlar.',
    radius: 1500, mapPos: [-17000, -300, -3000], ground: [0x4a4e5a, 0x5a5048, 0x30343e], rock: 0x2c2e36,
    skyTop: 0x181c2a, skyHorizon: 0x5a6a88, fog: 0x3a4258, fogDensity: 0.0008, sun: 0xb8c8ff, amp: 14, freq: 0.0022,
    water: null, waterColor: 0, component: 'Montaj Pimi', recruits: ['miknatis', 'diken'],
    missions: ['Sıfır Yerçekimi Hattı', 'Montaj Savaşı'], boss: 'Baş Montajcı', playable: true }),
  I({ id: 'pyr', index: 7, name: 'Pyr', kind: 'island', title: 'Volkanik Bazalt Adası',
    desc: 'Lav çatlakları, kül fırtınaları, dengesiz platformlar ve ısıdan zarar görmüş maden ekipmanları.',
    radius: 1300, mapPos: [-12500, 100, 9500], ground: [0x2a2624, 0x3a302c, 0x1a1816], rock: 0x241e1c,
    skyTop: 0x2a0e0e, skyHorizon: 0xff6a2a, fog: 0x5a2a1a, fogDensity: 0.0011, sun: 0xff9a50, amp: 60, freq: 0.0023,
    water: null, waterColor: 0, component: 'Magma Çarkı', recruits: ['volkan', 'firtina'],
    missions: ['Lav Hattı', 'Kül Fırtınası'], boss: 'Magma Dev', playable: true }),
  I({ id: 'ayna', index: 8, name: 'Ayna', kind: 'island', title: 'Kristal Ada',
    desc: 'Aynalı kayalıklar, yerçekimi anomalileri, tuhaf yansımalar ve dengesiz yüzen yapılar.',
    radius: 1300, mapPos: [10500, 500, 11500], ground: [0x6a5a9a, 0x8a7ac0, 0x3a3a6a], rock: 0x3a3a6a,
    skyTop: 0x1a0e3a, skyHorizon: 0xc080e0, fog: 0x6a4a9a, fogDensity: 0.0006, sun: 0xffd0ff, amp: 30, freq: 0.0025,
    water: null, waterColor: 0, component: 'Yansıma Merceği', recruits: ['sarkac'],
    missions: ['Anomali Bulmacası', 'Ayna Labirenti'], boss: 'Yansıma', playable: true }),
  I({ id: 'eidolon', index: 9, name: 'Eidolon', kind: 'island', title: 'Parçalanmış Komuta Adası',
    desc: 'Yok edilmiş gemilerin ve savaş makinelerinin mezarlığıyla çevrili son büyük ada. Kampanyanın dönüm noktası.',
    radius: 1500, mapPos: [24500, 0, 3000], ground: [0x4a4a4e, 0x5a4a44, 0x2a2a30], rock: 0x2a2a30,
    skyTop: 0x0a0a18, skyHorizon: 0x7a3a3a, fog: 0x3a2a30, fogDensity: 0.0008, sun: 0xff8a6a, amp: 34, freq: 0.002,
    water: null, waterColor: 0, component: 'Komuta Mührü', recruits: ['atlas'],
    missions: ['Mezarlık Geçişi', 'Son Savunma'], boss: 'Varek', playable: true }),
  I({ id: 'asterion', index: 10, name: 'Asterion', kind: 'planet', title: 'SON GEZEGEN',
    desc: 'Kampanyanın tek gerçek gezegeni. Devasa kanyonlar, yıkık antik montaj havzası, kırık yörünge halkası ve son savaş alanı.',
    radius: 3000, mapPos: [32000, -3000, -36000], ground: [0x8a6a50, 0xa07a58, 0x5a4638], rock: 0x4a3828,
    skyTop: 0x1a3a6a, skyHorizon: 0xd8a888, fog: 0xb08a70, fogDensity: 0.0004, sun: 0xfff0d0, amp: 80, freq: 0.0012,
    water: null, waterColor: 0, component: 'Ufuk Titanı', recruits: [],
    missions: ['Birleşim', 'Kara Taç'], boss: 'Kara Taç', playable: true }),
];

export const ISLAND_BY_ID: Record<string, IslandDef> = Object.fromEntries(ISLANDS.map((i) => [i.id, i]));

// ---------------------------------------------------------------------------
// DÜŞMANLAR
// ---------------------------------------------------------------------------
const E = (o: EnemyDef): EnemyDef => o;
export const ENEMIES: Record<string, EnemyDef> = {
  rusher: E({ id: 'rusher', name: 'Pençe', hp: 46, speed: 21, radius: 2, height: 4.2, damage: 20, rate: 1.1, range: 5, telegraph: 0.6, flying: false, scrap: 4, color: 0xd0522a, desc: 'Hızlı yakın dövüş robotu' }),
  trooper: E({ id: 'trooper', name: 'Nöbetçi', hp: 62, speed: 9, radius: 2, height: 6, damage: 7, rate: 0.7, range: 110, telegraph: 0.45, flying: false, scrap: 5, color: 0xb83a30, desc: 'Temel menzilli piyade' }),
  suppressor: E({ id: 'suppressor', name: 'Bastırıcı', hp: 150, speed: 5, radius: 3, height: 7, damage: 4.5, rate: 9, range: 130, telegraph: 0.9, flying: false, scrap: 10, color: 0x8a2a2a, desc: 'Bastırma ateşi açan ağır birim' }),
  shield: E({ id: 'shield', name: 'Kalkancı', hp: 110, speed: 7, radius: 2.4, height: 6.4, damage: 8, rate: 0.9, range: 70, telegraph: 0.5, flying: false, scrap: 9, color: 0x3a6a9a, desc: 'Önü kalkanlı; arkası savunmasız' }),
  kamikaze: E({ id: 'kamikaze', name: 'Patlak', hp: 28, speed: 19, radius: 1.6, height: 3.2, damage: 70, rate: 0, range: 14, telegraph: 0.9, flying: false, scrap: 3, color: 0xff3a2a, desc: 'Yaklaşıp patlayan birim' }),
  repair: E({ id: 'repair', name: 'Onarıcı', hp: 75, speed: 8, radius: 2, height: 6.6, damage: 0, rate: 0, range: 30, telegraph: 0, flying: false, scrap: 12, color: 0x3ab870, desc: 'Müttefikleri onaran birim' }),
  elite: E({ id: 'elite', name: 'Yüzbaşı', hp: 430, speed: 11, radius: 3, height: 8.4, damage: 11, rate: 1.0, range: 120, telegraph: 0.6, flying: false, scrap: 40, color: 0xd9a030, desc: 'Birliği yöneten elit lider' }),
  drone: E({ id: 'drone', name: 'Dron', hp: 36, speed: 17, radius: 1.8, height: 2, damage: 6, rate: 1.2, range: 100, telegraph: 0.4, flying: true, scrap: 3, color: 0xc84a3a, desc: 'Uçan saldırı dronu' }),
  turret: E({ id: 'turret', name: 'Nöbet Topu', hp: 170, speed: 0, radius: 3, height: 6, damage: 9, rate: 1.3, range: 200, telegraph: 0.7, flying: false, scrap: 14, color: 0x7a3a3a, desc: 'Sabit savunma topu' }),
  fighter: E({ id: 'fighter', name: 'Avcı', hp: 78, speed: 210, radius: 6, height: 4, damage: 8, rate: 3, range: 520, telegraph: 1.0, flying: true, scrap: 10, color: 0xc0402a, desc: 'Hava önleme avcısı' }),
  bomber: E({ id: 'bomber', name: 'Bombacı', hp: 260, speed: 110, radius: 9, height: 5, damage: 30, rate: 0.25, range: 700, telegraph: 1.2, flying: true, scrap: 22, color: 0x7a2a2a, desc: 'Güdümlü füze atan ağır hava aracı' }),
  boss: E({ id: 'boss', name: 'Kül Muhafızı', hp: 3400, speed: 7, radius: 9, height: 26, damage: 20, rate: 1, range: 200, telegraph: 1.3, flying: false, scrap: 220, color: 0x8a3020, desc: 'Çapa-9\'un dev koruyucu makinesi' }),
  generator: E({ id: 'generator', name: 'Çekirdek Sökücü', hp: 520, speed: 0, radius: 6, height: 10, damage: 0, rate: 0, range: 0, telegraph: 0, flying: false, scrap: 80, color: 0xff8a2a, desc: 'Karakolun enerji jeneratörü' }),
  dummy: E({ id: 'dummy', name: 'Hedef Mankeni', hp: 400, speed: 0, radius: 2.4, height: 6, damage: 0, rate: 0, range: 0, telegraph: 0, flying: false, scrap: 0, color: 0xeeeeee, desc: 'Pratik hedefi' }),
};

// ---------------------------------------------------------------------------
// YÜKSELTMELER
// ---------------------------------------------------------------------------
export const UPGRADE_CATS: UpgradeCat[] = ['weapon', 'mobility', 'defense', 'ability', 'flight'];
export const UPGRADES: Record<UpgradeCat, UpgradeDef> = {
  weapon: { cat: 'weapon', name: 'Silah Geliştirme', desc: 'Silah hasarı ve ısınma verimi artar.', perLevel: '+%10 hasar, daha yavaş ısınma' },
  mobility: { cat: 'mobility', name: 'Hareket Modülü', desc: 'Robot hızı, atılım ve jet yakıtı artar.', perLevel: '+%6 hız, +%10 jet yakıtı' },
  defense: { cat: 'defense', name: 'Savunma Plakası', desc: 'Zırh ve kalkan dayanıklılığı artar.', perLevel: '+%12 zırh' },
  ability: { cat: 'ability', name: 'Yetenek Çekirdeği', desc: 'Özel yetenek bekleme süresi kısalır.', perLevel: '-%8 bekleme süresi' },
  flight: { cat: 'flight', name: 'Uçuş Modülü', desc: 'Dönüş, takviye kapasitesi ve ivme artar.', perLevel: '+%5 dönüş, +%8 takviye verimi' },
};
export const MAX_UPGRADE = 5;
export const upgradeCost = (level: number) => 60 + level * 70;

// ---------------------------------------------------------------------------
// KONUŞMA KADROSU
// ---------------------------------------------------------------------------
export const WHO = {
  selvi: 'Selvi — Mavi Fener',
  kivilcim: 'Kıvılcım',
  taret: 'Taret',
  varek: 'Varek',
  ufuk: 'Ufuk-1',
  sistem: 'Sistem',
};

// ---------------------------------------------------------------------------
// ÇAPA-9 KOORDİNATLARI (ada merkezi orijin)
// ---------------------------------------------------------------------------
export const CAPA = {
  pad: [0, 0, 60] as [number, number, number],
  arena: [320, 0, -260] as [number, number, number],
  landZone: [230, 0, -120] as [number, number, number],
  pedestal: [-380, 0, -150] as [number, number, number],
  outpost: [-640, 0, 380] as [number, number, number],
  trial: [-330, 0, 330] as [number, number, number],
};
export const NERIS_POS: [number, number, number] = [0, 40, -7500];

// ---------------------------------------------------------------------------
// GÖREVLER (Dikey dilim: Çapa-9 → Neris)
// ---------------------------------------------------------------------------
export const MISSIONS: MissionDef[] = [
  {
    id: 'capa_intro', name: 'Çapa-9: Uyanış', island: 'capa9',
    desc: 'Kül Hattı Çapa-9\'un yerçekimi çekirdeğini söküyor. Hurda Meydanı\'ndaki birliklerini durdur.',
    steps: [
      { kind: 'takeoff', alt: 55, text: 'Havalan: W ile gaz ver, Boşluk ile dikey itiş uygula (60 m irtifa)',
        hint: 'Mouse yön verir. Boşluk/Ctrl dikey itiştir. Havalanmak için gaz ver ve burnu hafifçe kaldır.',
        checkpoint: { pos: [0, 4, 60], form: 'vehicle', yaw: 0 },
        intro: [
          { who: 'sistem', text: 'KIRIK YÖRÜNGE: SON BİRLEŞİM', dur: 3 },
          { who: 'selvi', text: 'Ufuk-1, Mavi Fener burada. Solvar\'ın kararsızlığı arttı; Kül Hattı Çapa-9\'un çapa çekirdeğini söküyor.' },
          { who: 'kivilcim', text: 'Motorlar hazır, Selvi. Havalanıyorum — bu sefer sökülen hurda olmayacak.' },
          { who: 'selvi', text: 'Önce uçuşa alış. W gaz verir, Boşluk dikey itiş sağlar. Yavaş başla, yeterince irtifa kazan.' },
        ] },
      { kind: 'boost', seconds: 2, text: 'Shift ile takviye (art yakıcı) kullan — kapasite bitmeden bırak',
        outro: [{ who: 'selvi', text: 'Takviye kapasitesi dolup boşalır; bırakınca yenilenir. Akıllıca kullan.' }] },
      { kind: 'camera', text: 'C ile kamerayı değiştir: kokpit ↔ takip kamerası',
        outro: [{ who: 'kivilcim', text: 'Takip kamerası dışarıdan, kokpit ise tam savaş görüşü veriyor. C\'ye basmak dönüştürmez, E dönüştürür.' }] },
      { kind: 'fly', text: 'Eğitim halkalarından geç', radius: 55,
        points: [[0, 80, -200], [200, 125, -430], [440, 100, -320], [420, 70, -170]] },
      { kind: 'land', text: 'Hurda Meydanı kenarındaki iniş bölgesine in', center: [230, 0, -120], radius: 45,
        hint: 'Yavaşla (S), bölgenin üzerinde alçal. Boşluk/Ctrl ile yumuşak iniş yap.',
        outro: [{ who: 'selvi', text: 'İniş doğrulandı. Hurda Meydanı\'ndan silah sesleri geliyor. Robot formuna dön, Ufuk-1.' }] },
      { kind: 'transform', to: 'robot', text: 'E ile robot formuna dönüş yap',
        checkpoint: { pos: [230, 4, -120], form: 'robot', yaw: 0 } },
      { kind: 'clear', text: 'Hurda Meydanı\'ndaki pusu birliğini temizle', center: [320, 0, -260], waves: 1,
        spawn: [
          { type: 'rusher', count: 4 }, { type: 'trooper', count: 6, delay: 2 }, { type: 'shield', count: 2, delay: 4 }, { type: 'suppressor', count: 1, delay: 6 },
        ],
        intro: [
          { who: 'selvi', text: 'Düşman sayıca üstün ama tek tek zayıf. Hareket halinde kal, kalkancıların arkasını vur.' },
          { who: 'kivilcim', text: 'Sol/sağ atılım için Shift, özel yetenek için Q. Kalkanlıları arkadan avlayın!' },
        ] },
      { kind: 'clear', text: 'İkinci dalgayı püskürt: Onarıcıyı ve Yüzbaşı\'yı etkisiz hale getir', center: [320, 0, -260], waves: 2,
        checkpoint: { pos: [240, 4, -150], form: 'robot', yaw: 0 },
        spawn: [
          { type: 'rusher', count: 4 }, { type: 'trooper', count: 6 }, { type: 'kamikaze', count: 4, delay: 3 },
          { type: 'repair', count: 1, delay: 2 }, { type: 'drone', count: 4, delay: 4 }, { type: 'elite', count: 1, delay: 7 },
        ],
        intro: [{ who: 'selvi', text: 'Takviye geliyor — onarıcı birim dostlarını iyileştiriyor, önce onu düşür. Patlak\'ların kırmızı yanıp sönmesine dikkat!' }] },
      { kind: 'clear', text: 'Kül Muhafızı\'nı yen', center: [320, 0, -260], waves: 3,
        checkpoint: { pos: [240, 4, -150], form: 'robot', yaw: 0 },
        spawn: [{ type: 'boss', count: 1 }],
        intro: [
          { who: 'varek', text: 'Ufuk Filosu... Adaları kurtarmaya çalışırken insanları kaybedeceksiniz. Muhafız, işini bitir.' },
          { who: 'selvi', text: 'Dev bir makine! Kırmızı daireler yer darbesini, omuz fişekleri füzeyi haber veriyor. Sırtındaki çekirdek zayıf nokta!' },
        ],
        outro: [{ who: 'varek', text: 'Bu bir savaş değil... bir tahliye. Anlamayacaksınız, ta ki Solvar sönene kadar.' }] },
      { kind: 'choice', text: 'Karar ver',
        choice: { id: 'capa_barge', title: 'Varek\'in kaçış mavnası Çapa-9\'dan kalkıyor',
          a: { label: 'Mürettebatı kurtar', line: 'Mavnadaki sivil teknisyenleri kurtardın. Müttefik teknisyenler filoya katıldı (+12 sağ kalan).' },
          b: { label: 'Sökücü donanımı yok et', line: 'Sökücü donanımını imha ettin. Kül Hattı\'nın hurdalığı yavaşladı; ek hurda toplandı.' } } },
      { kind: 'interact', text: 'Çapa çekirdeği kaidesine git ve F ile Çapa Dişlisi\'ni al', center: [-380, 0, -150], radius: 12,
        checkpoint: { pos: [320, 4, -180], form: 'robot', yaw: 0 },
        outro: [{ who: 'selvi', text: 'İlk Birleşim bileşeni elimizde: Çapa Dişlisi. Çekirdekler birbirine tepki veriyor... bunu anlamalıyız.' }] },
      { kind: 'recruit', robot: 'taret', text: 'Taret filoya katıldı',
        intro: [
          { who: 'taret', text: 'Sonunda biri o makineyi susturdu. Ben Taret. Önde ben giderim, sen arkadan sar.' },
          { who: 'kivilcim', text: 'Hoş geldin, koca adam. Sıkı dur — yolumuz uzun.' },
        ] },
      { kind: 'transform', to: 'vehicle', text: 'E ile uçak formuna dön', checkpoint: { pos: [-380, 4, -150], form: 'robot', yaw: 0 } },
      { kind: 'end', text: 'Neris rotasını başlat', island: 'route_neris' },
    ],
  },
  {
    id: 'route_neris', name: 'Neris Rotası', island: 'neris',
    desc: 'Çapa-9\'dan Neris\'e uç. Enkaz kuşağı, Kül Hattı devriyesi ve Kıvrım Hattı seni bekliyor.',
    steps: [
      { kind: 'fly', text: 'Çapa-9\'un atmosfer alanından çık — rota işaretini takip et', radius: 160, points: [[0, 380, -1900]],
        checkpoint: { pos: [-380, 80, -150], form: 'vehicle', yaw: 0 },
        intro: [
          { who: 'selvi', text: 'Ufuk-1, hedef: Neris. Okyanus adası; araştırma platformlarında yardım çağrıları var.' },
          { who: 'kivilcim', text: 'Çapa-9\'dan ayrılıyoruz. Atmosfer alanını geçince uzay uçuşuna geçiyorum: burada burun yönü ile hız ayrışır.' },
        ] },
      { kind: 'fly', text: 'Enkaz kuşağından geç (isteğe bağlı: kurtarma kapsüllerini topla)', radius: 150, points: [[60, 420, -2800], [-80, 380, -3700]],
        outro: [{ who: 'selvi', text: 'Önünde Kül Hattı devriyesi var. Silahlarını hazırla.' }] },
      { kind: 'clear', text: 'Kül Hattı hava devriyesini yok et', center: [0, 380, -4500], spawn: [
        { type: 'fighter', count: 6 }, { type: 'bomber', count: 2, delay: 4 }],
        intro: [{ who: 'selvi', text: 'Kırmızı kilit uyarısı gelirse yönünü değiştir. Q ile kaçınma kabiliyetini kullan, F hedefe kilitlenir.' }] },
      { kind: 'slipstream', text: 'Kıvrım Hattı kapısından geç', radius: 140, points: [[0, 400, -5000]],
        outro: [{ who: 'selvi', text: 'Kıvrım Hattı: eski çapa ağından arta kalan hızlı geçit. Kontrol sende — S ile çıkabilirsin.' }] },
      { kind: 'fly', text: 'Neris\'e yaklaş', radius: 220, points: [[0, 330, -7050]] },
      { kind: 'land', text: 'Araştırma Platformu Alfa\'ya in', center: [0, 40, -7500], radius: 55,
        outro: [{ who: 'selvi', text: 'İniş tamam. Neris\'e hoş geldin, Ufuk-1.' }] },
      { kind: 'transform', to: 'robot', text: 'E ile robot formuna dön', checkpoint: { pos: [0, 44, -7500], form: 'vehicle', yaw: 0 } },
      { kind: 'end', text: 'Dikey dilim tamamlandı' },
    ],
  },
];

export const MISSION_BY_ID: Record<string, MissionDef> = Object.fromEntries(MISSIONS.map((m) => [m.id, m]));

export const TUTORIAL_HINTS = {
  transform: 'E — Dönüşüm',
  camera: 'C — Kamera',
  boost: 'Shift — Takviye',
};
