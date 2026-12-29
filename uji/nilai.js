// Penilaian bacaan: menjajarkan huruf yang terdengar dengan huruf ayat yang seharusnya.
// Dipakai halaman uji coba. Tidak menyentuh data aplikasi.

const HARAKAT = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\u0640]/;
const TANWIN = new Set(["\u064B", "\u064C", "\u064D", "\u08F0", "\u08F1", "\u08F2"]);
const SHADDA = "\u0651";
const HAMZA = new Set(["ء", "أ", "إ", "ؤ", "ئ", "آ", "\u0654", "\u0655", "ٲ"]);
const SURYA = new Set([..."تثدذرزسشصضطظلن"]);
const LEWAT = new Set(["ا", "ى", "ٱ", "\u0670"]);

// Kelas bunyi yang mirip: tertukar di antara keduanya dihitung sebagian.
const MIRIP = [["ن", "م"], ["س", "ص"], ["ث", "س"], ["ذ", "ز"], ["ذ", "ظ"], ["ظ", "ض"], ["د", "ض"], ["ت", "ط"], ["ه", "ح"], ["ء", "ع"], ["ق", "ك"], ["ح", "خ"], ["غ", "خ"], ["ل", "ن"]];
const MIRIP_SET = new Set(MIRIP.flatMap(([a, b]) => [a + b, b + a]));
// Huruf yang sering hilang atau bertambah tanpa salah hafalan (mad, hamzah washal, nun tanwin saat idgham).
const RINGAN = new Set(["و", "ي", "ء", "n"]);

// Ubah satu kata Utsmani menjadi deretan huruf bunyi.
export function hurufKata(kata) {
  const cs = [...kata], out = [];
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    if (TANWIN.has(c)) { out.push("n"); continue; }
    if (c === "ۥ") { out.push("و"); continue; }
    if (c === "ۦ") { out.push("ي"); continue; }
    if (HAMZA.has(c)) { out.push("ء"); continue; }
    if (LEWAT.has(c) || HARAKAT.test(c) || c === SHADDA || /\s/.test(c)) continue;
    if (c === "ل") {
      // Lam syamsiyah: lam tanpa harakat yang diikuti huruf syamsiyah bertasydid tidak dibaca.
      let j = i + 1; while (j < cs.length && HARAKAT.test(cs[j])) j++;
      const ber = j === i + 1 && j < cs.length && SURYA.has(cs[j]) && cs[j + 1] === SHADDA;
      if (ber) continue;
    }
    if (c === "ة") { out.push("ة"); continue; }
    if (/[\u0621-\u064A]/.test(c)) out.push(c);
  }
  // Huruf rangkap (tasydid) dihitung satu.
  return out.filter((c, i) => c !== out[i - 1]);
}

// Ubah simbol fonetik keluaran model menjadi huruf bunyi yang sama jenisnya.
export function hurufDengar(sym) {
  if (sym === "ۥ") return "و";
  if (sym === "ۦ") return "ي";
  if (sym === "ں") return "ن";
  if (sym === "۾") return "م";
  if (HAMZA.has(sym)) return "ء";
  if (LEWAT.has(sym) || HARAKAT.test(sym) || sym === SHADDA) return null;
  if (/[\u0621-\u064A]/.test(sym)) return sym;
  return null;
}

// Teks bebas (misalnya keluaran Whisper) menjadi deretan huruf bunyi tanpa waktu.
export function hurufTeks(teks) {
  const out = [];
  for (const w of teks.split(/\s+/).filter(Boolean)) for (const c of hurufKata(w)) out.push({ c, t: null, p: 1 });
  return out.filter((x, i) => !i || x.c !== out[i - 1].c);
}

const IDGHAM = new Set([..."يرملون"]);
let GANTI = 1, MIRIPB = 0.5; // biaya huruf tertukar (umum, dan yang bunyinya mirip)
export function aturBiaya(o = {}) { if (o.ganti != null) GANTI = o.ganti; if (o.mirip != null) MIRIPB = o.mirip; }
function biayaGanti(a, b) {
  if (a === b) return 0;
  if ((a === "ن" || a === "n") && IDGHAM.has(b)) return 0.2;
  if (a === "ة" && (b === "ت" || b === "ه")) return 0;
  if (a === "n" && (b === "ن" || b === "م")) return 0;
  if (MIRIP_SET.has(a + b)) return MIRIPB;
  return GANTI;
}
const biayaHapus = a => (RINGAN.has(a) ? 0.3 : a === "ن" ? 0.5 : 1);
const hapusE = e => (e.opt ? 0.1 : biayaHapus(e.c));
const biayaSisip = b => (b === "و" || b === "ي" || b === "ء" ? 0.3 : 1);

// Susun daftar huruf seharusnya untuk satu surat: [{c, w}] dengan w = indeks kata global.
export function susunSurat(ayatList) {
  const kata = [], huruf = [];
  ayatList.forEach((teks, ai) => {
    teks.split(/\s+/).filter(Boolean).forEach((k, ki) => {
      const hs = hurufKata(k);
      if (!hs.length) return; // tanda waqaf
      const w = kata.length; kata.push({ a: ai + 1, k: ki, teks: k, n: hs.length });
      // Huruf awal yang sama dengan huruf akhir kata sebelumnya terdengar menyatu (misalnya ilal-ibil).
      // Nun mati atau tanwin di akhir kata sebelumnya lebur ke huruf idgham di awal kata ini (yakul-lahu).
      const ujungP = huruf[huruf.length - 1];
      if (ujungP && (ujungP.c === "ن" || ujungP.c === "n") && IDGHAM.has(hs[0])) ujungP.opt = true;
      hs.forEach((c, x) => huruf.push({ c, w, awal: x === 0, opt: x === 0 && huruf.length > 0 && huruf[huruf.length - 1].c === c }));
    });
  });
  return { kata, huruf };
}

// Penjajaran semi-global dengan biaya buka celah (Gotoh), supaya huruf yang hilang berkumpul per kata.
// Suara di awal dan akhir (taawudz, basmalah, diam) tidak dihukum.
const BUKA = 0.6;
export function jajarkan(exp, heard) {
  const m = exp.length, n = heard.length, W = n + 1, INF = 1e9;
  const tb = [new Uint8Array((m + 1) * W), new Uint8Array((m + 1) * W), new Uint8Array((m + 1) * W)]; // asal tiap keadaan: 0 cocok, 1 hapus, 2 sisip
  let pM = new Float32Array(W).fill(INF), pX = new Float32Array(W).fill(INF), pY = new Float32Array(W).fill(0);
  pM[0] = 0; pY[0] = INF;
  for (let j = 1; j <= n; j++) tb[2][j] = 2;
  for (let i = 1; i <= m; i++) {
    const a = exp[i - 1].c, ha = hapusE(exp[i - 1]), cM = new Float32Array(W), cX = new Float32Array(W), cY = new Float32Array(W), r = i * W, ujung = i === m;
    cM[0] = INF; cY[0] = INF;
    { const o = pM[0] + (exp[i - 1].awal ? BUKA * 0.7 : BUKA) + ha, e = pX[0] + ha; if (o <= e) { cX[0] = o; tb[1][r] = 0; } else { cX[0] = e; tb[1][r] = 1; } }
    for (let j = 1; j <= n; j++) {
      const b = heard[j - 1].c;
      // cocok/ganti
      let v = pM[j - 1], k = 0; if (pX[j - 1] < v) { v = pX[j - 1]; k = 1; } if (pY[j - 1] < v) { v = pY[j - 1]; k = 2; }
      cM[j] = v + biayaGanti(a, b); tb[0][r + j] = k;
      // huruf ringan (mad, hamzah, nun) boleh hilang tanpa membuka celah
      if (ha < 1 && pM[j] + ha < cM[j]) { cM[j] = pM[j] + ha; tb[0][r + j] = 3; }
      // hapus (huruf seharusnya tidak terdengar)
      const g = exp[i - 1].awal ? BUKA * 0.7 : BUKA; // celah yang mulai di awal kata lebih wajar
      let x = pM[j] + g + ha, kx = 0; if (pX[j] + ha < x) { x = pX[j] + ha; kx = 1; } if (pY[j] + g + ha < x) { x = pY[j] + g + ha; kx = 2; }
      cX[j] = x; tb[1][r + j] = kx;
      // sisip (huruf terdengar yang tidak ada di teks)
      const hb = ujung ? 0 : biayaSisip(b), gb = ujung ? 0 : BUKA;
      let y = cM[j - 1] + gb + hb, ky = 0; if (cY[j - 1] + hb < y) { y = cY[j - 1] + hb; ky = 2; } if (cX[j - 1] + gb + hb < y) { y = cX[j - 1] + gb + hb; ky = 1; }
      cY[j] = y; tb[2][r + j] = ky;
      if (!ujung && hb < 1 && cM[j - 1] + hb < cM[j]) { cM[j] = cM[j - 1] + hb; tb[0][r + j] = 4; }
    }
    pM = cM; pX = cX; pY = cY;
  }
  let st = 0, v = pM[n]; if (pX[n] < v) { v = pX[n]; st = 1; } if (pY[n] < v) { st = 2; }
  const ops = []; let i = m, j = n;
  while (i > 0 || j > 0) {
    if (i === 0) { ops.push({ e: -1, h: j - 1, ei: 0 }); j--; continue; }
    if (j === 0) { ops.push({ e: i - 1, h: -1 }); i--; continue; }
    const prev = tb[st][i * W + j];
    if (st === 0 && prev === 3) { ops.push({ e: i - 1, h: -1 }); i--; st = 0; continue; }
    if (st === 0 && prev === 4) { ops.push({ e: -1, h: j - 1, ei: i }); j--; st = 0; continue; }
    if (st === 0) { ops.push({ e: i - 1, h: j - 1 }); i--; j--; }
    else if (st === 1) { ops.push({ e: i - 1, h: -1 }); i--; }
    else { ops.push({ e: -1, h: j - 1, ei: i }); j--; }
    st = prev;
  }
  return ops.reverse();
}

export const AMBANG = { benar: 0.8, ragu: 0.55, salah: 0.25, jeda: 4 };

// Nilai satu rekaman satu surat.
export function nilaiSurat(ayatList, heard, opsi = {}) {
  const A = { ...AMBANG, ...opsi };
  const { kata, huruf } = susunSurat(ayatList);
  const ops = jajarkan(huruf, heard);
  const st = kata.map(() => ({ biaya: 0, cocok: 0, t: null, akhir: null }));
  const sisipan = kata.map(() => []); // huruf tambahan setelah kata w
  let lastW = -1, run = [];
  const tutupRun = nextE => {
    if (!run.length) return;
    const berat = run.filter(h => h.c !== "و" && h.c !== "ي" && h.c !== "ء");
    if (lastW < 0) { run = []; return; } // taawudz, basmalah, atau suara sebelum ayat pertama
    if (berat.length >= 3) sisipan[lastW].push(...run); // bacaan tambahan atau mengulang
    else if (lastW >= 0 && nextE === lastW) for (const h of run) st[lastW].biaya += biayaSisip(h.c);
    run = [];
  };
  for (const o of ops) {
    if (o.e >= 0) {
      const ex = huruf[o.e]; tutupRun(ex.w);
      const s = st[ex.w];
      if (o.h >= 0) {
        const c = biayaGanti(ex.c, heard[o.h].c); s.biaya += c; if (c < GANTI || c === 0) s.cocok++;
        const t = heard[o.h].t; if (t != null) { if (s.t == null) s.t = t; s.akhir = t; }
      } else { s.biaya += hapusE(ex); if (ex.opt) s.cocok++; }
      lastW = ex.w;
    } else if (o.ei < huruf.length) run.push(heard[o.h]); // sisipan di akhir rekaman diabaikan
  }
  tutupRun(-1);
  const skel = kata.map((k, i) => huruf.filter(h => h.w === i && h.c !== "و" && h.c !== "ي" && h.c !== "ء").map(h => h.c).join(""));
  const hasilKata = kata.map((k, i) => {
    const s = st[i], n = Math.max(1, k.n), skor = s.cocok === 0 ? 0 : Math.max(0, 1 - s.biaya / n);
    const status = skor >= A.benar ? "benar" : skor >= A.ragu ? "ragu" : skor >= A.salah ? "salah" : "lewat";
    let tambah = null;
    const ins = sisipan[i].filter(h => h.c !== "و" && h.c !== "ي" && h.c !== "ء");
    if (ins.length >= 3) {
      const str = ins.map(h => h.c).join("");
      const sekitar = skel.slice(Math.max(0, i - 6), i + 7).join("");
      let ada = 0; for (let x = 0; x + 1 < str.length; x++) if (sekitar.includes(str.slice(x, x + 2))) ada++;
      tambah = ada >= 0.6 * Math.max(1, str.length - 1) ? "ulang" : "tambah";
    }
    return { a: k.a, k: k.k, teks: k.teks, skor: Math.round(skor * 100) / 100, status, t: s.t, akhir: s.akhir, tambah };
  });
  // Mode yakin: hanya bagian yang terlewat atau terlupa (3 kata berturut-turut atau lebih) ditandai merah.
  // Kata bermasalah yang berdiri sendiri hanya menjadi tanda kuning, karena pada suara anak sering keliru.
  if (A.yakin) {
    const buruk = hasilKata.map(k => k.skor < 0.5);
    hasilKata.forEach((k, i) => {
      if (k.status === "benar") return;
      let l = i, r = i; while (l > 0 && buruk[l - 1]) l--; while (r < buruk.length - 1 && buruk[r + 1]) r++;
      k.status = buruk[i] && r - l + 1 >= 3 ? (k.skor < A.salah ? "lewat" : "salah") : "ragu";
    });
  }
  // Rekaman sebagian: kata setelah kata terakhir yang terdengar dianggap belum dibaca, tidak dinilai.
  if (A.sebagian) {
    let akhir = -1; hasilKata.forEach((k, i) => { if (k.status === "benar" || k.status === "ragu") akhir = i; });
    hasilKata.forEach((k, i) => { if (i > akhir) k.status = "belum"; });
  }
  const ayat = ayatList.map((_, ai) => {
    const semua = hasilKata.filter(k => k.a === ai + 1), ks = semua.filter(k => k.status !== "belum");
    if (!ks.length) return { a: ai + 1, skor: null, label: "belum", benar: 0, ragu: 0, salah: 0, lewat: 0, jeda: 0, ulang: false, t: null };
    const benar = ks.filter(k => k.status === "benar").length, ragu = ks.filter(k => k.status === "ragu").length;
    const lewat = ks.filter(k => k.status === "lewat").length, salah = ks.filter(k => k.status === "salah").length;
    let jeda = 0;
    for (let x = 1; x < ks.length; x++) if (ks[x].t != null && ks[x - 1].akhir != null) jeda = Math.max(jeda, ks[x].t - ks[x - 1].akhir);
    const ulang = ks.slice(0, -1).some(k => k.tambah);
    const skor = Math.round(100 * (benar + (A.yakin ? 1 : 0.5) * ragu) / Math.max(1, ks.length));
    // Kata ragu saja tidak membuat ayat dianggap lupa; lupa butuh kata yang salah atau terlewat.
    const skorTegas = Math.round(100 * (ks.length - salah - lewat) / Math.max(1, ks.length));
    const label = skorTegas < 60 || lewat >= 2 ? "lupa" : skor >= 95 && !lewat && jeda <= A.jeda && !ulang ? "lancar" : "tersendat";
    return { a: ai + 1, skor, label, benar, ragu, salah, lewat, jeda: Math.round(jeda * 10) / 10, ulang, t: ks.find(k => k.t != null)?.t ?? null };
  });
  const dinilai = ayat.filter(x => x.skor != null);
  const skor = Math.round(dinilai.reduce((s, x) => s + x.skor, 0) / Math.max(1, dinilai.length));
  return { skor, ayat, kata: hasilKata };
}

// Cari ayat dari surat lain yang terdengar di bagian yang terlupa (misalnya anak pindah ke surat lain).
// Hanya untuk model yang memberi waktu tiap huruf, supaya pencarian terbatas pada bagian yang bermasalah.
let SEMUA = null;
function semuaAyat(AYAT) {
  if (SEMUA) return SEMUA;
  SEMUA = [];
  for (const s of Object.keys(AYAT)) AYAT[s].forEach((t, i) => { const { huruf } = susunSurat([t]); if (huruf.length >= 8) SEMUA.push({ s: +s, a: i + 1, h: huruf }); });
  return SEMUA;
}
function biayaDi(X, seg) {
  const ops = jajarkan(X.h, seg); let first = -1, last = -1, cost = 0;
  for (const o of ops) if (o.e >= 0 && o.h >= 0) { if (first < 0) first = o.h; last = o.h; }
  for (const o of ops) {
    if (o.e >= 0 && o.h < 0) cost += hapusE(X.h[o.e]);
    else if (o.e >= 0) cost += Math.min(1, biayaGanti(X.h[o.e].c, seg[o.h].c));
    else if (o.h > first && o.h < last) cost += Math.min(1, biayaSisip(seg[o.h].c));
  }
  return { r: cost / X.h.length, first, last };
}
export const AMBANG_LAIN = 0.3;
// Dinilai dengan aturan ketat (bukan mode yakin), lalu dilaporkan hanya bila ayat lain jelas lebih cocok
// daripada ayat yang seharusnya.
export function cariAyatLain(AYAT, s, heard) {
  if (!heard.length || heard.some(h => h.t == null)) return [];
  const hasil = nilaiSurat(AYAT[s], heard, { yakin: false });
  const ay = hasil.ayat, kata = hasil.kata, out = [];
  const bermasalah = a => a.label === "lupa" || a.salah + a.lewat >= 2;
  for (let i = 0; i < ay.length; i++) {
    if (!bermasalah(ay[i])) continue;
    // Bagian bermasalah meluas melewati ayat tersendat sampai ayat yang lancar, supaya satu bacaan pengganti tidak terpotong.
    let j = i;
    for (;;) {
      if (j + 1 < ay.length && bermasalah(ay[j + 1])) j++;
      else if (j + 2 < ay.length && ay[j + 1].label !== "lancar" && bermasalah(ay[j + 2])) j += 2;
      else break;
    }
    const dari = ay[i].a, sampai = ay[j].a;
    const sebelum = kata.filter(k => k.a < dari && k.status === "benar" && k.akhir != null).at(-1);
    const sesudah = kata.find(k => k.a > sampai && k.status === "benar" && k.t != null);
    const t0 = sebelum ? sebelum.akhir : -Infinity, t1 = sesudah ? sesudah.t : Infinity;
    // Tanpa pegangan di depan maupun di belakang, seluruh rekaman dianggap kurang jelas; jangan menebak.
    const seg = !sebelum && !sesudah ? [] : heard.filter(h => h.t > t0 && h.t < t1);
    if (seg.length >= 8) {
      const hits = semuaAyat(AYAT).filter(X => X.s !== +s).map(X => ({ s: X.s, a: X.a, ...biayaDi(X, seg) })).sort((x, y) => x.r - y.r);
      const best = hits[0];
      const harus = { h: susunSurat(AYAT[s].slice(dari - 1, sampai)).huruf }, rHarus = biayaDi(harus, seg).r;
      if (best && best.r <= AMBANG_LAIN && best.r + 0.2 <= rHarus) out.push({ dari, sampai, s: best.s, a: best.a, mirip: Math.round(100 * (1 - best.r)), t: seg[best.first]?.t ?? null });
    }
    i = j;
  }
  return out;
}

// Ubah keluaran CTC (log-prob per 20 ms) menjadi deretan huruf dengan waktu.
export function dekodeCTC(frames, simbol, blank = 0) {
  // frames: [{k: indeks simbol terbaik, p: peluang, t: detik}]
  const out = []; let prev = -1;
  for (const f of frames) {
    if (f.k !== prev && f.k !== blank) {
      const c = hurufDengar(simbol[f.k - 1]);
      if (c && !(out.length && out[out.length - 1].c === c && f.t - out[out.length - 1].t < 0.12)) out.push({ c, t: f.t, p: f.p, s: simbol[f.k - 1] });
    }
    prev = f.k;
  }
  return out.filter((x, i) => !i || x.c !== out[i - 1].c);
}
