import { NAMA, AYAT, TAJ } from "./data.js?v=20261228a";
import { JADWAL, MATERI } from "./jadwal.js?v=20261228a";

// ---------- dasar ----------
const $ = document.getElementById("app");
const AUD = document.getElementById("aud");
const SURAT = Object.keys(AYAT).map(Number).sort((a, b) => a - b);
const BAS = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const nm = s => NAMA[s][0];
const pad3 = n => String(n).padStart(3, "0");
const hari = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const tglTeks = iso => { const [y, m, d] = iso.split("-").map(Number); const t = new Date(y, m - 1, d); return `${HARI[t.getDay()]}, ${d} ${BULAN[m - 1]} ${y}`; };
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = a => a[Math.floor(Math.random() * a.length)];
const words = t => t.split(" ").filter(w => w && !/^[\u06D6-\u06ED]+$/.test(w));

const ATURAN = {
  ghunnah: "Ghunnah musyaddadah", idghaam_ghunnah: "Idgham bighunnah", idghaam_no_ghunnah: "Idgham bilaghunnah",
  ikhfa: "Ikhfa haqiqi", iqlab: "Iqlab", ikhfa_shafawi: "Ikhfa syafawi", idghaam_shafawi: "Idgham mimi",
  idghaam_mutajanisayn: "Idgham mutajanisain", idghaam_mutaqaribayn: "Idgham mutaqaribain",
  madd_2: "Mad thabi'i", madd_246: "Mad 'aridh lissukun", madd_muttasil: "Mad wajib muttashil",
  madd_munfasil: "Mad jaiz munfashil", madd_6: "Mad lazim", qalqalah: "Qalqalah", lam_shamsiyyah: "Alif lam syamsiyah",
  hamzat_wasl: "Hamzah washal", silent: "Huruf tidak dibaca",
};
const KUIS_ATURAN = Object.keys(ATURAN).filter(r => !["hamzat_wasl", "silent", "idghaam_mutajanisayn", "idghaam_mutaqaribayn"].includes(r));
const QARI = { Husary_128kbps: "Al-Husary", Husary_Muallim_128kbps: "Al-Husary (mode guru, sangat pelan)", Alafasy_128kbps: "Mishary Alafasy" };
const audioUrl = (s, a) => `https://everyayah.com/data/${S.qari || "Husary_128kbps"}/${pad3(s)}${pad3(a)}.mp3`;

// ---------- penyimpanan ----------
const KEY = "mq.v1";
let S;
try { S = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { S = {}; }
S.marks ||= {}; S.grade ||= {}; S.quiz ||= []; S.days ||= {}; S.tests ||= []; S.rec ||= {};
// Rekaman lama (satu per surat) diberi kunci "surat:waktu" supaya tiap rekaman jadi berkas sendiri.
function normRec(o) { const out = {}; for (const [k, v] of Object.entries(o || {})) { if (!v) continue; if (k.includes(":")) out[k] = v; else out[`${k}:${v.t}`] = { ...v, s: +k, lg: 1 }; } return out; }
S.rec = normRec(S.rec);
const ORTU = () => S.peran === "ortu";
const simpan = (lokalSaja) => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("Penyimpanan penuh atau diblokir"); } if (!lokalSaja) jadwalkanKirim(); };
// Centang dari versi lama (sebelum aturan "selesai penuh") tidak dihitung lagi.
const CUT = 1798256000000;
const sudah = (o, k) => ((o && o[k]) || 0) >= CUT;
const hariIni = () => (S.days[hari()] ||= { steps: {} });
const tandaiLangkah = k => { const d = hariIni(); if (!sudah(d.steps, k)) { d.steps[k] = Date.now(); simpan(); } };
// ---------- sinkron (Firebase yang sama dengan aplikasi matematika, kode keluarga yang sama) ----------
let SY = null;
const SYNC = { st: "", err: "", unsub: null, waktu: 0 };
const tsOf = x => x ? (x.t || Date.parse(x.d || "") || 0) : -1;
const kunci = x => String(x.t || Date.parse(x.d || "") || 0);
async function modul() { if (!SY) SY = await import("./sync.js?v=20261228a"); return SY; }
function keAwan() {
  const peta = a => Object.fromEntries(a.filter(Boolean).map(x => [kunci(x), x]));
  const d = { updated: Date.now(), marks: S.marks, grade: S.grade, days: S.days, quiz: peta(S.quiz.slice(-200)), tests: peta(S.tests.slice(-300)), rec: S.rec };
  if (S.name) d.name = S.name; // tanpa nama, nama yang sudah ada di server dipertahankan
  return d;
}
function gabung(r) {
  if (!r) return false;
  let ubah = false;
  const per = (lok, rem) => { for (const [k, v] of Object.entries(rem || {})) if (tsOf(v) > tsOf(lok[k])) { lok[k] = v; ubah = true; } };
  per(S.marks, r.marks); per(S.grade, r.grade); per(S.rec, normRec(r.rec));
  for (const [d, v] of Object.entries(r.days || {})) {
    const L = (S.days[d] ||= { steps: {} }); L.steps ||= {};
    for (const [k, w] of Object.entries(v.steps || {})) if ((w || 0) > (L.steps[k] || 0)) { L.steps[k] = w; ubah = true; }
    for (const f of ["dg", "mj"]) for (const x of v[f] || []) { L[f] ||= []; if (!L[f].includes(x)) { L[f].push(x); ubah = true; } }
  }
  const satukan = (arr, rem) => { const ada = new Set(arr.map(kunci)); let tambah = false; for (const [k, v] of Object.entries(rem || {})) if (!ada.has(k)) { arr.push(v); tambah = true; } if (tambah) { arr.sort((a, b) => tsOf(a) - tsOf(b)); ubah = true; } };
  satukan(S.quiz, r.quiz); satukan(S.tests, r.tests);
  if (!S.name && r.name) { S.name = r.name; ubah = true; }
  return ubah;
}
let kirimT = null;
function jadwalkanKirim() { if (!S.sync?.kid) return; clearTimeout(kirimT); kirimT = setTimeout(kirimSekarang, 1500); }
function errSync(e) {
  const c = (e && e.code) || "";
  if (c.includes("permission")) return "Aturan Firebase untuk web ini belum ditempel, atau kode keluarga salah.";
  if (c.includes("unavailable") || !navigator.onLine) return "Belum ada internet. Data dikirim otomatis saat tersambung.";
  return "Gagal sinkron (" + (c || (e && e.message) || "galat") + ").";
}
async function kirimSekarang() {
  if (!S.sync?.kid) return;
  try { const m = await modul(); await m.kirim(S.sync.fid, S.sync.kid, keAwan()); SYNC.st = "ok"; SYNC.err = ""; SYNC.waktu = Date.now(); }
  catch (e) { SYNC.st = "gagal"; SYNC.err = errSync(e); }
  if (ORTU() || V.scr === "set") renderAman();
}
async function mulaiSinkron() {
  if (!S.sync?.kid) return;
  try {
    const m = await modul(); await m.masuk();
    if (SYNC.unsub) SYNC.unsub();
    let pertama = true;
    SYNC.unsub = m.pantau(S.sync.fid, S.sync.kid,
      r => { const ubah = gabung(r); if (pertama) { pertama = false; kirimSekarang(); kirimTertunda(); } SYNC.st = "ok"; SYNC.err = ""; SYNC.waktu = Date.now(); if (ubah) simpan(true); if (ubah || ORTU() || V.scr === "set") renderAman(); },
      e => { SYNC.st = "gagal"; SYNC.err = errSync(e); if (ORTU() || V.scr === "set") renderAman(); });
  } catch (e) { SYNC.st = "gagal"; SYNC.err = errSync(e); if (ORTU() || V.scr === "set") renderAman(); }
}
async function kirimRekamanKeAwan(id, blob) {
  const r = S.rec[id]; if (!S.sync?.kid || !r || r.n) return false;
  try { const m = await modul(); r.n = await m.kirimRekaman(S.sync.fid, S.sync.kid, r.s, `${S.sync.kid}_${r.s}_${r.t}`, blob); simpan(); return true; }
  catch (e) { return false; }
}
let kirimJalan = false;
async function kirimTertunda() {
  if (kirimJalan || !S.sync?.kid) return; kirimJalan = true;
  try { for (const [id, r] of Object.entries(S.rec)) if (!r.n && !r.lg) { const x = await recGet(id); if (x && x.blob) await kirimRekamanKeAwan(id, x.blob); } }
  finally { kirimJalan = false; }
}
window.addEventListener("online", () => kirimSekarang());
// Jangan menggambar ulang saat orang tua sedang mengetik, supaya ketikan tidak hilang.
function renderAman() { const a = document.activeElement; if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName || "")) return; render(); }


// Rekaman disimpan di IndexedDB (hanya di perangkat ini).
const idb = new Promise(res => {
  try {
    const r = indexedDB.open("mq-rekaman", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("rec");
    r.onsuccess = () => res(r.result); r.onerror = () => res(null);
  } catch (e) { res(null); }
});
async function recPut(k, v) { const db = await idb; if (!db) throw new Error("IndexedDB tidak tersedia"); return new Promise((ok, no) => { const t = db.transaction("rec", "readwrite"); t.objectStore("rec").put(v, k); t.oncomplete = ok; t.onerror = () => no(t.error); }); }
async function recGet(k) { const db = await idb; if (!db) return null; return new Promise(ok => { const q = db.transaction("rec").objectStore("rec").get(k); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); }); }
async function recDel(k) { const db = await idb; if (!db) return; return new Promise(ok => { const t = db.transaction("rec", "readwrite"); t.objectStore("rec").delete(k); t.oncomplete = ok; t.onerror = ok; }); }
// Rekaman lama berkunci nomor surat saja dipindah ke kunci "surat:waktu".
(async () => { for (const k of await recKeys()) if (!String(k).includes(":")) { const r = await recGet(k); if (r && r.blob) { const id = `${k}:${r.t || Date.now()}`; await recPut(id, r); S.rec[id] ||= { s: +k, d: r.d || hari(), t: r.t || Date.now(), n: 0, type: r.type || r.blob.type }; } await recDel(k); } simpan(true); })();
async function recKeys() { const db = await idb; if (!db) return []; return new Promise(ok => { const q = db.transaction("rec").objectStore("rec").getAllKeys(); q.onsuccess = () => ok(q.result || []); q.onerror = () => ok([]); }); }

// ---------- status hafalan ----------
function statusSurat(s) {
  const g = S.grade[s];
  const n = AYAT[s].length;
  let l = 0, t = 0, b = 0;
  for (let a = 1; a <= n; a++) { const m = S.marks[`${s}:${a}`]; if (!m) continue; if (m.m === "l") l++; else if (m.m === "t") t++; else b++; }
  let st = "";
  if (b) st = "b"; else if (t) st = "t"; else if (l === n) st = "l";
  if (g && g.g && (!g.d || g.d >= (lastMarkDate(s) || ""))) st = g.g;
  return { st, l, t, b, n, g };
}
function lastMarkDate(s) { let d = ""; for (let a = 1; a <= AYAT[s].length; a++) { const m = S.marks[`${s}:${a}`]; if (m && m.d > d) d = m.d; } return d; }
// ---------- kemajuan harian (langkah baru tercentang setelah selesai semua) ----------
function progres(d = hari()) {
  const j = jadwalHari(d), list = j && j.s.length ? j.s : [];
  const D = S.days[d] || {};
  const keys = list.flatMap(s => AYAT[s].map((_, i) => `${s}:${i + 1}`));
  const dg = new Set(D.dg || []), mj = new Set(D.mj || []);
  const q = k => S.quiz.filter(x => x.d === d && jenisKuis(x) === k && x.selesai !== false);
  const rk = new Set(Object.values(S.rec).filter(r => r.d === d).map(r => +r.s));
  const kh = q("harian"), tj = q("tajwid"), sm = q("sim");
  return { j, list, n: keys.length, dengar: keys.filter(k => dg.has(k)).length, muro: keys.filter(k => mj.has(k)).length,
    kuis: kh.length, kuisAkhir: kh[kh.length - 1], tajwid: tj.length, tajwidAkhir: tj[tj.length - 1], sim: sm.length, simAkhir: sm[sm.length - 1],
    rekam: list.filter(s => rk.has(s)).length, adaTajwid: !!(j && j.t && list.length) };
}
function cekLangkah() {
  const p = progres(), D = hariIni(); let baru = false;
  const set = (k, ok) => { if (ok && !sudah(D.steps, k)) { D.steps[k] = Date.now(); baru = true; } };
  if (p.list.length) { set("dengar", p.dengar >= p.n); set("murojaah", p.muro >= p.n); set("kuis", p.kuis > 0); if (p.adaTajwid) set("tajwid", p.tajwid > 0); set("rekam", p.rekam >= p.list.length); }
  set("sim", p.sim > 0);
  if (baru) { simpan(); toast("✅ Satu tugas selesai, MasyaAllah!"); }
}
const JENIS = { harian: "Kuis sambung ayat harian", tajwid: "Kuis tajwid harian", juz30: "Kuis juz 30", surat: "Kuis per surat", tajwidSurat: "Kuis tajwid per surat", sim: "Simulasi ujian" };
function jenisKuis(x) { if (x.k) return x.k; const j = x.judul || ""; return j === "Kuis juz 30" ? "juz30" : j === "Kuis sambung ayat" ? "harian" : j === "Kuis tajwid" ? "tajwid" : j.startsWith("Simulasi") ? "sim" : "surat"; }
const jam = t => t ? new Date(t).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) : "";
const ayatLemah = () => Object.entries(S.marks).filter(([, v]) => v.m !== "l").map(([k]) => k.split(":").map(Number)).sort((x, y) => x[0] - y[0] || x[1] - y[1]);

// ---------- suara: diputar dari HP bila sudah diunduh, dari internet bila belum ----------
const SUARA = "suara-juz30";
const CDN = { Husary_128kbps: "ar.husary", Alafasy_128kbps: "ar.alafasy" };
const qariNow = () => S.qari || "Husary_128kbps";
const kunciSuara = (q, s, a) => new URL(`suara/${q}/${pad3(s)}${pad3(a)}.mp3`, location.href).href;
function nomorGlobal(s, a) { if (s === 1) return a; let n = 5673; for (const x of SURAT) { if (x === s) return n + a - 1; n += AYAT[x].length; } return 0; }
const semuaSuara = () => [[1, 1], ...SURAT.flatMap(s => AYAT[s].map((_, i) => [s, i + 1]))];
const DL = { on: false, ok: 0, total: 0, ada: {}, err: "" };
async function hitungSuara(q = qariNow()) {
  if (typeof caches === "undefined") return 0;
  try { const c = await caches.open(SUARA); const awal = new URL(`suara/${q}/`, location.href).href; DL.ada[q] = (await c.keys()).filter(r => r.url.startsWith(awal)).length; } catch (e) { DL.ada[q] = 0; }
  return DL.ada[q];
}
const suaraLengkap = (q = qariNow()) => (DL.ada[q] || 0) >= semuaSuara().length;
function tulisDL() { const el = document.querySelector("[data-dl]"); if (el) el.textContent = `Mengunduh ${DL.ok} dari ${DL.total} suara…`; }
async function unduhSuara() {
  if (DL.on) return;
  if (typeof caches === "undefined") { toast("HP ini tidak bisa menyimpan suara."); return; }
  const q = qariNow(), list = semuaSuara();
  try { await navigator.storage?.persist?.(); } catch (e) { }
  const c = await caches.open(SUARA);
  DL.on = true; DL.q = q; DL.total = list.length; DL.ok = 0; DL.err = ""; render();
  let src = (S.sumber || {})[q] || "";
  const url = (j, s, a) => j === "cdn" ? `https://cdn.islamic.network/quran/audio/128/${CDN[q]}/${nomorGlobal(s, a)}.mp3` : `https://everyayah.com/data/${q}/${pad3(s)}${pad3(a)}.mp3`;
  const satu = async (s, a) => {
    const key = kunciSuara(q, s, a);
    if (await c.match(key)) return true;
    for (const j of src ? [src] : ["ea", ...(CDN[q] ? ["cdn"] : [])]) {
      try {
        const r = await fetch(url(j, s, a), { mode: "cors" }); if (!r.ok) throw new Error(r.status);
        const b = await r.blob(); if (b.size < 2000) throw new Error("kosong");
        await c.put(key, new Response(b, { headers: { "Content-Type": "audio/mpeg" } }));
        if (!src) { src = j; S.sumber = { ...(S.sumber || {}), [q]: j }; simpan(true); }
        return true;
      } catch (e) { }
    }
    return false;
  };
  const gagal = [];
  // Berkas pertama menentukan sumber yang bisa diunduh, sisanya diunduh 4 sekaligus.
  if (await satu(...list[0])) DL.ok++; else gagal.push(list[0]);
  if (!src) { DL.on = false; DL.err = CDN[q] ? "Suara belum bisa diunduh. Periksa internet, lalu coba lagi." : "Suara qari ini tidak bisa diunduh. Pilih Al-Husary atau Mishary Alafasy."; render(); return; }
  let idx = 1;
  const kerja = async () => { while (idx < list.length) { const x = list[idx++]; if (await satu(...x)) DL.ok++; else gagal.push(x); tulisDL(); } };
  await Promise.all([kerja(), kerja(), kerja(), kerja()]);
  for (const x of gagal.splice(0)) { if (await satu(...x)) DL.ok++; else gagal.push(x); tulisDL(); }
  DL.on = false; await hitungSuara(q);
  DL.err = gagal.length ? `${gagal.length} suara belum terunduh. Tekan Lanjutkan unduh untuk mencoba lagi.` : "";
  toast(gagal.length ? "Sebagian suara belum terunduh" : "Semua suara sudah tersimpan di HP ini");
  render();
}
async function hapusSuara() {
  const q = qariNow(); if (!confirm("Hapus suara yang tersimpan untuk qari ini?")) return;
  const c = await caches.open(SUARA), awal = new URL(`suara/${q}/`, location.href).href;
  for (const r of await c.keys()) if (r.url.startsWith(awal)) await c.delete(r);
  await hitungSuara(q); render();
}

// ---------- pemutar audio ----------
const DIAM = "data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjYwLjE2LjEwMQAAAAAAAAAAAAAA/+M4wAAAAAAAAAAAAEluZm8AAAAPAAAABAAAAfgAkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKStra2tra2tra2tra2tra2tra2tra2tra2ttvb29vb29vb29vb29vb29vb29vb29vb29v/////////////////////////////////AAAAAExhdmM2MC4zMQAAAAAAAAAAAAAAACQDoAAAAAAAAAH4QRrVIQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/+MYxAAAAANIAAAAAExBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV/+MYxDsAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV/+MYxHYAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV/+MYxLEAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV";
const P = { q: [], i: 0, rep: 1, k: 0, on: false, s: 0, tok: 0, main: false };
let blobUrl = null;
async function sumberSuara(s, a) {
  try {
    if (typeof caches !== "undefined") {
      const r = await (await caches.open(SUARA)).match(kunciSuara(qariNow(), s, a));
      if (r) { const b = await r.blob(); if (blobUrl) URL.revokeObjectURL(blobUrl); blobUrl = URL.createObjectURL(b); return blobUrl; }
    }
  } catch (e) { }
  return audioUrl(s, a);
}
function putar(list, opsi = {}) {
  P.q = list; P.i = opsi.dari || 0; P.k = 0; P.rep = opsi.rep || S.rep || 1; P.on = true; P.s = opsi.s || 0;
  // Dipanggil langsung dari ketukan: putar suara hening dulu supaya HP mengizinkan ayat berikutnya diputar otomatis.
  P.main = false; AUD.src = DIAM; const pr = AUD.play(); if (pr && pr.catch) pr.catch(() => { });
  mainkan();
}
async function mainkan() {
  if (!P.on || P.i >= P.q.length) { P.on = false; P.main = false; sorot(null); render(); return; }
  const tok = ++P.tok, [s, a] = P.q[P.i];
  P.main = false; P.dicatat = false;
  const src = await sumberSuara(s, a);
  if (tok !== P.tok || !P.on) return;
  AUD.src = src; AUD.playbackRate = S.speed || 1; P.main = true;
  const pr = AUD.play();
  if (pr && pr.catch) pr.catch(err => { if (tok !== P.tok || (err && err.name === "AbortError")) return; P.on = false; P.main = false; toast(String(src).startsWith("blob:") ? "Suara tidak bisa diputar." : "Suara tidak bisa diputar. Periksa internet, atau unduh suara di Pengaturan."); render(); });
  sorot(s === 1 ? null : `${s}:${a}`);
  render();
}
// Ayat dihitung sudah didengar bila diputar sampai habis, atau hampir habis untuk HP yang kadang tidak memberi tanda selesai.
function catatJikaHabis() { if (!P.on || !P.main || P.dicatat) return; const [s, a] = P.q[P.i] || []; if (s && s !== 1) { P.dicatat = true; catatDengar(s, a); } }
AUD.addEventListener("timeupdate", () => { if (P.main && AUD.duration && isFinite(AUD.duration) && AUD.currentTime >= AUD.duration * 0.9) catatJikaHabis(); });
AUD.addEventListener("ended", () => { if (!P.on || !P.main) return; catatJikaHabis(); P.k++; if (P.k < P.rep) { AUD.currentTime = 0; const pr = AUD.play(); if (pr && pr.catch) pr.catch(() => { }); return; } P.k = 0; P.i++; mainkan(); });
function catatDengar(s, a) { const D = hariIni(), k = `${s}:${a}`; D.dg ||= []; if (!D.dg.includes(k)) { D.dg.push(k); simpan(); cekLangkah(); const el = document.querySelector(`[data-key="${k}"] .dg`); if (el) el.textContent = "✓ didengar"; } }
AUD.addEventListener("error", () => { if (P.on && P.main) { P.on = false; P.main = false; toast("Suara gagal dimuat. Periksa internet, atau unduh suara di Pengaturan."); render(); } });
function berhenti() { P.on = false; P.main = false; P.tok++; AUD.pause(); sorot(null); render(); }
function sorot(k) {
  document.querySelectorAll(".ayah.now").forEach(e => e.classList.remove("now"));
  if (!k) return;
  const el = document.querySelector(`[data-key="${k}"]`);
  if (el) { el.classList.add("now"); el.scrollIntoView({ block: "center", behavior: "smooth" }); }
}

// ---------- tampilan teks ----------
function teksTajwid(s, a, mark) {
  const t = AYAT[s][a - 1], sp = TAJ[s][a - 1];
  if (!sp) return esc(t);
  const list = mark ? [mark] : sp.filter(x => S.warna !== false);
  let out = "", pos = 0;
  for (const [st, en, r] of list.slice().sort((x, y) => x[0] - y[0])) {
    if (st < pos) continue;
    out += esc(t.slice(pos, st)) + `<span class="${mark ? "mark" : "tj tj-" + r}">${esc(t.slice(st, en))}</span>`; pos = en;
  }
  return out + esc(t.slice(pos));
}
const nomor = a => `<span class="num">${a}</span>`;

// ---------- state layar ----------
let V = { scr: S.peran === "ortu" ? (S.sync?.kid ? "pKemajuan" : "pSet") : S.name ? "home" : "nama" };
let Q = null; // kuis berjalan
let REC = null; // perekaman berjalan
let SIM = null; // simulasi
let TES = null; // tes ala penguji (orang tua)
let toastT;
function toast(m) { clearTimeout(toastT); document.querySelector(".toast")?.remove(); const d = document.createElement("div"); d.className = "toast"; d.textContent = m; document.body.appendChild(d); toastT = setTimeout(() => d.remove(), 2600); }
const go = (scr, extra = {}) => {
  if (P.on && scr !== V.scr) berhenti();
  if (V.scr === "kuis" && scr !== "kuis" && Q && !Q.dicatat && (Q.i > 0 || Q.jawab !== null)) catatKuis(false);
  if (V.scr === "sim" && scr !== "sim" && SIM && !SIM.dicatat && SIM.hasil.length) catatSim(false);
  if (scr === "sim" && SIM && SIM.dicatat) SIM = null;
  V = { scr, ...extra }; render(); window.scrollTo(0, 0);
};

function jadwalHari(d = hari()) {
  const j = JADWAL[d];
  if (j) return j;
  if (d < "2026-12-26" && d === hari()) return JADWAL["2026-12-26"];
  return null;
}

// ---------- poin (dihitung dari data latihan, jadi sama di HP anak dan HP orang tua) ----------
// Sehari penuh sekitar 160 sampai 190 poin: dengar 40, murojaah 40, kuis 30, tajwid 26, rekam 20, bonus semua selesai 30, ditambah latihan lain sampai 40.
const POIN_LABEL = { dengar: "Dengarkan", murojaah: "Murojaah", kuis: "Kuis sambung ayat", tajwid: "Kuis tajwid", rekam: "Rekam setoran", sim: "Simulasi ujian", bonus: "Bonus semua tugas selesai", latihan: "Latihan tambahan" };
const POIN_MAKS = { dengar: 40, murojaah: 40, kuis: 30, tajwid: 26, rekam: 20, sim: 70, bonus: 30, latihan: 40 };
function poinRinci(d) {
  const p = progres(d), D = S.days[d] || {}, Q = S.quiz.filter(x => x.d === d && x.selesai !== false), r = {};
  const terbaik = k => Q.filter(x => jenisKuis(x) === k).reduce((m, x) => Math.max(m, x.n ? x.ok / x.n : 0), -1);
  const simTerbaik = Q.filter(x => jenisKuis(x) === "sim").reduce((m, x) => Math.max(m, x.ok || 0), -1);
  if (p.list.length) {
    r.dengar = Math.round(40 * p.dengar / p.n);
    r.murojaah = Math.round(40 * p.muro / p.n);
    const k = terbaik("harian"); r.kuis = k < 0 ? 0 : 10 + Math.round(20 * k);
    if (p.adaTajwid) { const t = terbaik("tajwid"); r.tajwid = t < 0 ? 0 : 10 + Math.round(16 * t); }
    r.rekam = Math.round(20 * p.rekam / p.list.length);
    const wajib = ["dengar", "murojaah", "kuis", ...(p.adaTajwid ? ["tajwid"] : []), "rekam"];
    r.bonus = wajib.every(x => sudah(D.steps, x)) ? 30 : 0;
  } else if (p.j && p.j.sim) {
    r.sim = simTerbaik < 0 ? 0 : 10 + 6 * simTerbaik;
    r.bonus = sudah(D.steps, "sim") ? 30 : 0;
  }
  // Latihan tambahan: simulasi (di hari biasa) dan kuis juz 30 atau per surat, paling banyak 40 poin sehari.
  const lain = Q.filter(x => ["juz30", "surat", "tajwidSurat"].includes(jenisKuis(x))).reduce((s, x) => s + (x.ok || 0), 0);
  r.latihan = Math.min(40, lain + (p.j && p.j.sim && !p.list.length ? 0 : simTerbaik < 0 ? 0 : 10 + 3 * simTerbaik));
  return r;
}
const poinHari = d => Object.values(poinRinci(d)).reduce((a, b) => a + (b || 0), 0);
function senin(w) { const d = new Date(hari() + "T00:00:00"); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7 * w); return d; }
function hariMinggu(w) { const a = senin(w); return [...Array(7)].map((_, i) => { const x = new Date(a); x.setDate(a.getDate() + i); return x; }); }
const poinMinggu = w => hariMinggu(w).reduce((s, x) => s + poinHari(hari(x)), 0);
const angka = n => n.toLocaleString("id-ID");
const tglPendek = x => `${x.getDate()} ${BULAN[x.getMonth()]}`;
function bandingMinggu() {
  const a = poinMinggu(0), b = poinMinggu(1); let t;
  if (!a && !b) t = "Ayo kumpulkan poin pertama minggu ini!";
  else if (a > b) t = b ? `Naik ${angka(a - b)} poin dari minggu lalu. MasyaAllah! 🚀` : `Minggu lalu belum ada poin, minggu ini sudah ${angka(a)}. Hebat!`;
  else if (a === b) t = "Sudah sama dengan minggu lalu. Sedikit lagi lewat! 💪";
  else t = `Kurang ${angka(b - a)} poin lagi untuk menyamai minggu lalu. Ayo! 💪`;
  return { a, b, t };
}
function grafikMingguIni() {
  const ini = hariMinggu(0).map(x => ({ x, p: poinHari(hari(x)) })), mx = Math.max(1, ...ini.map(y => y.p));
  return `<div class="wk">${ini.map(y => `<div class="wd${hari(y.x) === hari() ? " on" : ""}"><span class="wv">${y.p || ""}</span><i style="height:${y.p ? Math.max(6, Math.round(y.p / mx * 48)) : 2}px;${y.p ? "" : "opacity:.25"}"></i><small>${HARI[y.x.getDay()].slice(0, 3)}</small></div>`).join("")}</div>`;
}
function kartuPoinAnak() {
  const m = bandingMinggu();
  return `<div class="card poin"><div class="statbaris"><div class="stat"><b>⭐ ${angka(poinHari(hari()))}</b><span>poin hari ini</span></div><div class="stat"><b>📆 ${angka(m.a)}</b><span>poin minggu ini</span></div><div class="stat"><b>${angka(m.b)}</b><span>minggu lalu</span></div></div>
  <small class="mut">${esc(m.t)}</small>${grafikMingguIni()}</div>`;
}
function kartuPoinOrtu() {
  const r = poinRinci(hari()), N = 8, ws = [...Array(N)].map((_, w) => ({ w, p: poinMinggu(w), a: senin(w) })), mx = Math.max(1, ...ws.map(x => x.p));
  const rentang = a => { const b = new Date(a); b.setDate(a.getDate() + 6); return `${tglPendek(a)} – ${tglPendek(b)}`; };
  const rinci = Object.entries(r).filter(([k, v]) => v || k !== "latihan").map(([k, v]) => `<tr><td>${esc(POIN_LABEL[k])}</td><td>${v}/${POIN_MAKS[k]}</td></tr>`).join("");
  const m = bandingMinggu();
  return `<div class="card poin"><h2>⭐ Poin</h2><div class="statbaris"><div class="stat"><b>${angka(poinHari(hari()))}</b><span>hari ini</span></div><div class="stat"><b>${angka(m.a)}</b><span>minggu ini</span></div><div class="stat"><b>${angka(m.b)}</b><span>minggu lalu</span></div></div>
  <div class="hd">Poin minggu ini · Senin sampai Minggu</div>${grafikMingguIni()}
  <div class="hd">Rincian poin hari ini</div><table>${rinci}</table>
  <div class="hd">Poin per minggu · ${N} minggu terakhir</div>
  ${ws.map(x => `<div class="pw"><span>${x.w === 0 ? "Minggu ini" : x.w === 1 ? "Minggu lalu" : esc(rentang(x.a))}</span><div class="bar"><i style="width:${Math.round(x.p / mx * 100)}%"></i></div><small>${angka(x.p)}</small></div>`).join("")}
  <p class="mut"><small>Sehari penuh sekitar 160 sampai 190 poin. Poin kuis memakai skor terbaik hari itu, jadi mengulang kuis bisa menaikkan poin.</small></p></div>`;
}

// ---------- layar ----------
function vNama() {
  return `<h1>Assalamu'alaikum!</h1><div class="card"><p>Siapa nama panggilanmu?</p>
  <input id="nm" maxlength="20" placeholder="nama panggilan" style="width:100%"><br>
  <button data-act="simpanNama">Mulai</button></div>
  <p class="mut"><small>Kemajuan latihan disimpan di perangkat ini.</small></p>
  <p><button class="g" data-act="keOrtu">Orang tua? Hubungkan dengan kode keluarga</button></p>`;
}

function vHome() {
  const d = hari(), j = jadwalHari(d), dd = S.days[d]?.steps || {}, p = progres(d), pr = poinRinci(d);
  const stp = (k, ikon, judul, act, ket) => `<button class="${sudah(dd, k) ? "ok" : "w"}" style="width:100%;text-align:left" data-act="${act}">${sudah(dd, k) ? "✅" : ikon} ${judul}${ket ? `<br><small class="mut" style="font-weight:400">${ket}${pr[k] !== undefined ? ` · ⭐ ${pr[k]}/${POIN_MAKS[k]} poin` : ""}</small>` : ""}</button>`;
  let isi = "";
  if (j && j.s.length) {
    const sur = j.s.map(nm).join(", ");
    const m = j.t ? MATERI[j.t] : null;
    const skor = x => x ? `, skor terakhir ${x.ok}/${x.n}` : "";
    isi = `<div class="card"><h2>Tugas hari ini</h2><p><b>${esc(sur)}</b> <span class="mut">(${p.n} ayat)</span>${m ? `<br>Tajwid: <b>${esc(m.j)}</b>` : ""}</p>
      <p class="mut"><small>Setiap tugas tercentang setelah dikerjakan sampai selesai.</small></p>
      ${stp("dengar", "🎧", "1. Dengarkan semua ayat", "hDengar", `${p.dengar} dari ${p.n} ayat sudah didengar sampai habis`)}
      ${stp("murojaah", "🙈", "2. Murojaah tutup ayat", "hMurojaah", `${p.muro} dari ${p.n} ayat sudah ditandai`)}
      ${stp("kuis", "🧩", "3. Kuis sambung ayat", "hKuis", p.kuis ? `Selesai ${p.kuis} kali${skor(p.kuisAkhir)}` : "Kerjakan 10 soal sampai habis")}
      ${m ? stp("tajwid", "🎨", "4. Tajwid hari ini", "hTajwid", p.tajwid ? `Kuis tajwid selesai${skor(p.tajwidAkhir)}` : `${esc(m.j)}: baca materinya, lalu kerjakan 8 soal sampai habis`) : ""}
      ${stp("rekam", "🎙️", `${m ? 5 : 4}. Rekam setoran`, "hRekam", `${p.rekam} dari ${p.list.length} surat sudah direkam hari ini`)}
      ${Object.keys(dd).filter(k => k !== "sim" && sudah(dd, k)).length >= (m ? 5 : 4) ? `<p class="ok-t"><b>MasyaAllah, semua tugas hari ini selesai! Bonus 30 poin ⭐</b></p>` : ""}</div>`;
  } else if (j && j.sim) {
    isi = `<div class="card"><h2>Hari ini</h2><p>${esc(j.ket)}</p>${stp("sim", "🎯", "Simulasi ujian", "goSim", p.sim ? `Selesai ${p.sim} kali, terakhir ${p.simAkhir.ok}/${p.simAkhir.n} lancar` : "Kerjakan 10 bagian sampai habis")}<button class="g" data-act="goLemah">Ulang ayat bertanda</button></div>`;
  } else if (j) {
    isi = `<div class="card"><h2>Hari ini</h2><p>${esc(j.ket)}</p><button class="g" data-act="goLemah">Ulang ayat bertanda</button></div>`;
  } else {
    isi = `<div class="card"><h2>Latihan bebas</h2><p>Tidak ada jatah khusus hari ini. Pilih surat di Peta juz 30, atau ulang ayat yang masih bertanda.</p><button data-act="goPeta">Buka peta</button> <button class="g" data-act="goLemah">Ulang ayat bertanda</button></div>`;
  }
  const lemah = ayatLemah().length;
  return `<div class="top"><h1>Hai, ${esc(S.name)} 🌙</h1><span class="badge">🔥 ${streak()} hari</span></div>
  <p class="mut">${tglTeks(d)}${hitungMundur(d)}</p>${kartuPoinAnak()}${isi}
  <div class="card"><div class="row"><button class="g" data-act="goSim">🎯 Simulasi ujian</button><button class="g" data-act="goLemah">📌 Ayat bertanda (${lemah})</button><button class="g" data-act="goKuisBebas">🧩 Kuis juz 30</button></div></div>`;
}
function hitungMundur(d) {
  const sel = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
  const p = sel(d, "2027-01-11"), m = sel(d, "2027-01-27");
  if (p > 0) return ` · Pra Munaqosyah ${p} hari lagi`;
  if (m > 0) return ` · Munaqosyah ${m} hari lagi`;
  return "";
}
function streak() {
  let n = 0; const t = new Date();
  if (!Object.keys(S.days[hari(t)]?.steps || {}).length) t.setDate(t.getDate() - 1);
  while (Object.keys(S.days[hari(t)]?.steps || {}).length) { n++; t.setDate(t.getDate() - 1); }
  return n;
}

function pemutarBar(list) {
  return `<div class="card row" style="position:sticky;top:0;z-index:3">
  ${P.on ? `<button class="ba" data-act="stop">⏹ Berhenti</button>` : `<button data-act="playList">▶️ Putar</button>`}
  <select data-chg="rep"><option value="1"${(S.rep || 1) == 1 ? " selected" : ""}>Ulang 1x</option><option value="3"${S.rep == 3 ? " selected" : ""}>Ulang 3x</option><option value="5"${S.rep == 5 ? " selected" : ""}>Ulang 5x</option></select>
  <select data-chg="speed"><option value="1"${(S.speed || 1) == 1 ? " selected" : ""}>Normal</option><option value="0.8"${S.speed == 0.8 ? " selected" : ""}>Pelan</option></select>
  ${P.on ? `<small class="mut">${P.q[P.i]?.[0] === 1 ? "Basmalah" : `Ayat ${P.q[P.i]?.[1] ?? ""}`} ${P.rep > 1 ? `(${P.k + 1}/${P.rep})` : ""}</small>` : ""}</div>`;
}

// Dengar dan murojaah: daftar surat dari V.list
function vSurat() {
  const list = V.list, mode = V.mode, i = V.i || 0, s = list[i];
  const dgSet = new Set(S.days[hari()]?.dg || []);
  const n = AYAT[s].length;
  const tabs = list.length > 1 ? `<div class="row">${list.map((x, k) => `<button class="sm ${k === i ? "" : "g"}" data-act="pilihIdx" data-i="${k}">${esc(nm(x))}</button>`).join("")}</div>` : "";
  let body = "";
  for (let a = 1; a <= n; a++) {
    const key = `${s}:${a}`, m = S.marks[key];
    if (mode === "dengar") {
      body += `<div class="ayah" data-key="${key}"><div class="ar">${teksTajwid(s, a)} ${nomor(a)}</div>
      <button class="sm g" data-act="play1" data-s="${s}" data-a="${a}">🔊</button> <small class="dg ok-t">${dgSet.has(key) ? "✓ didengar" : ""}</small></div>`;
    } else {
      const buka = V.buka?.[key];
      const w = words(AYAT[s][a - 1]);
      const tampil = buka ? teksTajwid(s, a) : V.hint ? `${esc(w[0])} <span class="hide">${esc(w.slice(1).join(" "))}</span>` : `<span class="hide">${esc(AYAT[s][a - 1])}</span>`;
      body += `<div class="ayah" data-key="${key}"><div class="ar">${tampil} ${nomor(a)}</div>
      <div class="row"><button class="sm g" data-act="intip" data-k="${key}">${buka ? "🙈 Tutup" : "👀 Intip"}</button><button class="sm g" data-act="play1" data-s="${s}" data-a="${a}">🔊</button>
      <button class="sm ${m?.m === "l" ? "ok" : "w"}" data-act="tanda" data-k="${key}" data-m="l">Lancar</button><button class="sm ${m?.m === "t" ? "wa" : "w"}" data-act="tanda" data-k="${key}" data-m="t">Tersendat</button><button class="sm ${m?.m === "b" ? "ba" : "w"}" data-act="tanda" data-k="${key}" data-m="b">Lupa</button></div></div>`;
    }
  }
  const st = statusSurat(s);
  return `<div class="top"><button class="g sm" data-act="home">← Kembali</button><span class="badge">${mode === "dengar" ? "🎧 Dengar" : "🙈 Murojaah"}</span></div>
  ${tabs}<h2>${esc(nm(s))} <span class="ar" style="font-size:1.3rem">${NAMA[s][1]}</span></h2>
  ${mode === "murojaah" ? `<p class="mut"><small>Baca satu ayat dari ingatan dengan suara keras, lalu tekan Intip untuk mengecek, dan tandai. Ditandai: ${st.l} lancar, ${st.t} tersendat, ${st.b} lupa dari ${n} ayat.</small></p>
  <div class="row"><label><input type="checkbox" data-chg="hint"${V.hint ? " checked" : ""}> Tampilkan kata pertama</label> <button class="sm g" data-act="bukaSemua">Buka semua</button> <button class="sm g" data-act="tutupSemua">Tutup semua</button></div>` : ""}
  ${mode === "dengar" ? infoDengar(s, dgSet) : ""}${pemutarBar()} <div class="card"><div class="bas">${BAS}</div>${body}</div>
  ${i < list.length - 1 ? `<button data-act="pilihIdx" data-i="${i + 1}">Surat berikutnya: ${esc(nm(list[i + 1]))} →</button>` : `<button data-act="selesaiSurat">✅ Selesai</button>`}`;
}

function infoDengar(s, dgSet) {
  const n = AYAT[s].length, sdh = AYAT[s].filter((_, i) => dgSet.has(`${s}:${i + 1}`)).length;
  const belum = AYAT[s].findIndex((_, i) => !dgSet.has(`${s}:${i + 1}`));
  const unduh = !suaraLengkap() ? `<p class="mut"><small>Suara diputar dari internet. Supaya bisa tanpa internet, unduh suara di Pengaturan.</small> <button class="sm g" data-act="nav" data-to="set">Buka Pengaturan</button></p>` : "";
  return `<div class="card"><p>Sudah didengar sampai habis hari ini: <b>${sdh} dari ${n} ayat</b>.</p>${sdh && belum >= 0 && !P.on ? `<button data-act="playList" data-dari="${belum + 1}">▶️ Lanjutkan dari ayat ${belum + 1}</button>` : ""}${unduh}</div>`;
}

// ---------- kuis ----------
function buatSoal(jenis, ss) {
  const pool = ss.flatMap(s => AYAT[s].map((_, i) => [s, i + 1]));
  if (jenis === "sambung") {
    const c = pool.filter(([s, a]) => a < AYAT[s].length);
    const [s, a] = pick(c);
    const benar = AYAT[s][a];
    let lain = AYAT[s].filter((t, i) => i !== a && i !== a - 1 && t !== benar);
    if (lain.length < 3) lain = lain.concat(shuffle(SURAT.filter(x => x !== s)).slice(0, 3).map(x => pick(AYAT[x])));
    const opsi = shuffle([benar, ...shuffle([...new Set(lain)]).slice(0, 3)]);
    return { jenis, tanya: "Ayat sesudahnya adalah…", ar: AYAT[s][a - 1], ref: `${nm(s)} ayat ${a}`, opsi, ok: opsi.indexOf(benar), arOpsi: true, play: [s, a + 1] };
  }
  if (jenis === "lengkapi") {
    const c = pool.filter(([s, a]) => words(AYAT[s][a - 1]).length >= 3);
    const [s, a] = pick(c);
    const w = words(AYAT[s][a - 1]), benar = w[w.length - 1];
    const akhir = list => [...new Set(list.map(([x, y]) => { const q = words(AYAT[x][y - 1]); return q[q.length - 1]; }).filter(x => x !== benar))];
    let lain = shuffle(akhir(pool)).slice(0, 3);
    if (lain.length < 3) lain = [...new Set(lain.concat(shuffle(akhir(SURAT.flatMap(x => AYAT[x].map((_, i) => [x, i + 1]))))))].slice(0, 3);
    const opsi = shuffle([benar, ...lain]);
    return { jenis, tanya: "Lengkapi akhir ayat ini", ar: w.slice(0, -1).join(" ") + " …", ref: `${nm(s)} ayat ${a}`, opsi, ok: opsi.indexOf(benar), arOpsi: true, play: [s, a] };
  }
  if (jenis === "surat") {
    const unik = t => SURAT.reduce((n, x) => n + AYAT[x].filter(y => y === t).length, 0) === 1;
    let c = pool.filter(([x, a]) => a > 1 && words(AYAT[x][a - 1]).length >= 3 && unik(AYAT[x][a - 1]));
    if (!c.length) c = pool;
    const [s, a] = pick(c);
    const near = SURAT.filter(x => x !== s).sort((x, y) => Math.abs(x - s) - Math.abs(y - s)).slice(0, 6);
    const opsi = shuffle([s, ...shuffle(near).slice(0, 3)]);
    return { jenis, tanya: "Ayat ini dari surat apa?", ar: AYAT[s][a - 1], ref: `${nm(s)} ayat ${a}`, opsi: opsi.map(nm), ok: opsi.indexOf(s), play: [s, a] };
  }
  if (jenis === "urutan") {
    const sesudah = Math.random() < 0.6, cand = ss.filter(s => sesudah ? s < 114 : s > 78);
    const s = pick(cand.length ? cand : SURAT.slice(1, -1)), benar = sesudah ? s + 1 : s - 1;
    const opsi = shuffle([benar, ...shuffle(SURAT.filter(x => x !== benar && x !== s && Math.abs(x - s) <= 5)).slice(0, 3)]);
    return { jenis, tanya: `Surat ${sesudah ? "sesudah" : "sebelum"} ${nm(s)} adalah…`, opsi: opsi.map(nm), ok: opsi.indexOf(benar) };
  }
  if (jenis === "tajwid") {
    const fokus = FOKUS && FOKUS.length ? FOKUS : KUIS_ATURAN;
    let c = [];
    for (const s of ss) TAJ[s].forEach((sp, i) => sp && sp.forEach(x => { if (fokus.includes(x[2])) c.push([s, i + 1, x]); }));
    if (!c.length) for (const s of ss) TAJ[s].forEach((sp, i) => sp && sp.forEach(x => { if (KUIS_ATURAN.includes(x[2])) c.push([s, i + 1, x]); }));
    if (!c.length) return buatSoal("sambung", ss);
    const [s, a, sp] = pick(c), benar = sp[2];
    const keluarga = r => r.startsWith("madd") ? "m" : r.startsWith("idghaam") || ["ikhfa", "iqlab", "ghunnah", "ikhfa_shafawi"].includes(r) ? "n" : "x";
    const mirip = shuffle(KUIS_ATURAN.filter(r => r !== benar && keluarga(r) === keluarga(benar)));
    const lain = mirip.concat(shuffle(KUIS_ATURAN.filter(r => r !== benar && !mirip.includes(r)))).slice(0, 3);
    const opsi = shuffle([benar, ...lain]);
    return { jenis, tanya: "Hukum tajwid pada bagian yang diberi warna kuning adalah…", arHtml: teksTajwid(s, a, sp), ref: `${nm(s)} ayat ${a}`, opsi: opsi.map(r => ATURAN[r]), ok: opsi.indexOf(benar), play: [s, a] };
  }
}
let FOKUS = [];
function mulaiKuis(judul, jenisList, ss, n = 10, k = "juz30", fokus = []) {
  FOKUS = fokus;
  const soal = [];
  for (let i = 0; i < n; i++) soal.push(buatSoal(jenisList[i % jenisList.length], ss));
  Q = { judul, k, soal: shuffle(soal), i: 0, benar: 0, jawab: null, ss, jenis: jenisList.join(","), fokus, salah: [], dicatat: false };
  go("kuis");
}
function catatKuis(selesai) {
  if (!Q || Q.dicatat) return; Q.dicatat = true;
  const dijawab = selesai ? Q.soal.length : Q.i + (Q.jawab !== null ? 1 : 0);
  S.quiz.push({ t: Date.now(), d: hari(), k: Q.k, judul: Q.judul, ok: Q.benar, n: Q.soal.length, selesai, dijawab, salah: Q.salah.slice(0, 12) });
  S.quiz = S.quiz.slice(-200); simpan(); cekLangkah();
}
function vKuis() {
  if (!Q) return vHome();
  if (Q.i >= Q.soal.length) {
    const pct = Math.round(Q.benar / Q.soal.length * 100);
    return `<h1>${esc(Q.judul)}</h1><div class="card" style="text-align:center"><div class="big">${Q.benar} / ${Q.soal.length}</div>
    <p>${pct >= 90 ? "MasyaAllah, luar biasa! ⭐⭐⭐" : pct >= 70 ? "Bagus! Sedikit lagi. ⭐⭐" : "Tidak apa-apa, ulangi lagi ya. ⭐"}</p>
    <button data-act="ulangKuis">Coba lagi</button> <button class="g" data-act="home">Selesai</button></div>`;
  }
  const q = Q.soal[Q.i], j = Q.jawab;
  const ops = q.opsi.map((o, k) => {
    let c = "opt" + (q.arOpsi ? " ar" : " ltr");
    if (j !== null) { if (k === q.ok) c += " right"; else if (k === j) c += " wrong"; }
    return `<button class="${c}" data-act="jawab" data-k="${k}"${j !== null ? " disabled" : ""} style="${q.arOpsi ? "font-size:1.35rem;line-height:2" : ""}">${esc(o)}</button>`;
  }).join("");
  return `<div class="top"><button class="g sm" data-act="home">← Keluar</button><span class="badge">${Q.i + 1} / ${Q.soal.length} · ✅ ${Q.benar}</span></div>
  <div class="bar"><i style="width:${Q.i / Q.soal.length * 100}%"></i></div>
  <div class="card"><p><b>${esc(q.tanya)}</b></p>${q.ar ? `<div class="ar">${esc(q.ar)}</div>` : ""}${q.arHtml ? `<div class="ar">${q.arHtml}</div>` : ""}${q.ref && (j !== null || q.jenis === "tajwid") && q.jenis !== "surat" || (q.jenis === "surat" && j !== null) ? `<p class="mut"><small>${esc(q.ref)}</small></p>` : ""}</div>
  ${ops}
  ${j !== null ? `<p class="${j === q.ok ? "ok-t" : "bad-t"}"><b>${j === q.ok ? "✅ Benar!" : "❌ Belum tepat. Jawaban yang benar diberi warna hijau."}</b></p><div class="row">${q.play ? `<button class="g" data-act="play1" data-s="${q.play[0]}" data-a="${q.play[1]}">🔊 Dengar</button>` : ""}<button data-act="lanjut">Lanjut →</button></div>` : ""}`;
}

// ---------- tajwid ----------
function vTajwid() {
  const m = MATERI[V.t] || MATERI.campur, ss = V.ss;
  const s = ss[V.i || 0];
  const ada = new Set(); TAJ[s].forEach(sp => sp && sp.forEach(x => ada.add(x[2])));
  const legend = [...ada].filter(r => r !== "silent").map(r => `<span class="tj-${r}">■ ${esc(ATURAN[r])}</span>`).join("");
  let body = "";
  AYAT[s].forEach((t, i) => { body += `<div class="ayah" data-key="${s}:${i + 1}"><div class="ar">${teksTajwid(s, i + 1)} ${nomor(i + 1)}</div>${TAJ[s][i] ? "" : `<small class="mut">Ayat ini belum diberi warna.</small>`}</div>`; });
  return `<div class="top"><button class="g sm" data-act="home">← Kembali</button><span class="badge">🎨 Tajwid</span></div>
  <div class="card"><h2>${esc(m.j)}</h2><p>${esc(m.k)}</p><p><b>Contoh:</b> <span style="font-family:var(--ar);font-size:1.2rem">${esc(m.c)}</span></p>
  <button data-act="kuisTajwid">🧩 Kuis tajwid (8 soal)</button></div>
  ${ss.length > 1 ? `<div class="row">${ss.map((x, k) => `<button class="sm ${k === (V.i || 0) ? "" : "g"}" data-act="tjIdx" data-i="${k}">${esc(nm(x))}</button>`).join("")}</div>` : ""}
  <div class="card"><h3>${esc(nm(s))} berwarna tajwid</h3><div class="legend">${legend}</div><div class="bas">${BAS}</div>${body}</div>
  <p class="mut"><small>Warna dibuat otomatis dari data quran-tajweed, jadi bisa ada yang kurang tepat. Bila ragu, ikuti mushaf dan guru.</small></p>`;
}

// ---------- rekam ----------
function vRekam() {
  const ss = V.ss;
  return `<div class="top"><button class="g sm" data-act="home">← Kembali</button><span class="badge">🎙️ Rekam setoran</span></div>
  <div class="card"><p>Pilih surat, tekan <b>Mulai rekam</b>, baca dari ingatan dengan pelan dan tartil, lalu tekan <b>Selesai</b>. Setiap rekaman disimpan sebagai rekaman sendiri, dan Ayah atau Bunda bisa mendengarkan semuanya.</p></div>
  ${ss.map(s => `<div class="card"><h3>${esc(nm(s))}</h3><div class="row">
    ${REC && REC.s === s ? `<button class="rec" data-act="recStop">⏹ Selesai (${REC.detik || 0} dtk)</button>` : `<button data-act="recStart" data-s="${s}"${REC ? " disabled" : ""}>🎙️ Mulai rekam</button>`}</div>
    <div data-reclist="${s}"></div></div>`).join("")}`;
}
// Daftar rekaman satu surat, terbaru di atas. Di HP yang tidak punya berkasnya, tombol Ambil mengunduhnya dari Firebase.
const rekamanSurat = s => Object.entries(S.rec).filter(([, r]) => +r.s === +s).sort((a, b) => b[1].t - a[1].t);
async function isiPutarRekaman() {
  for (const el of document.querySelectorAll("[data-reclist]")) {
    const s = el.dataset.reclist, list = rekamanSurat(s);
    if (!list.length) { el.innerHTML = `<p class="mut"><small>Belum ada rekaman.</small></p>`; continue; }
    let h = "";
    for (const [id, r] of list) {
      const x = await recGet(id), label = `${esc(tglTeks(r.d))} pukul ${jam(r.t)}`;
      if (x && x.blob) h += `<div style="margin:6px 0"><small><b>${label}</b>${S.sync?.kid && !ORTU() ? (r.n ? " · terkirim ✓" : " · belum terkirim") : ""}</small><br><audio controls preload="none" src="${URL.createObjectURL(x.blob)}" style="max-width:100%"></audio></div>`;
      else if (r.n && S.sync?.kid) h += `<div style="margin:6px 0"><small><b>${label}</b></small><br><button class="sm g" data-act="ambilRek" data-id="${esc(id)}">⬇️ Ambil rekaman</button></div>`;
      else h += `<div style="margin:6px 0"><small><b>${label}</b> · belum terkirim dari HP anak</small></div>`;
    }
    el.innerHTML = h;
  }
}
async function recStart(s) {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { toast("Perangkat ini tidak bisa merekam."); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    let mr; try { mr = new MediaRecorder(stream, { audioBitsPerSecond: 32000 }); } catch (e) { mr = new MediaRecorder(stream); } const parts = [];
    mr.ondataavailable = e => e.data.size && parts.push(e.data);
    mr.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(parts, { type: mr.mimeType || "audio/webm" });
      const t0 = Date.now(), id = `${s}:${t0}`;
      try {
        await recPut(id, { blob, d: hari(), t: t0, type: blob.type });
        S.rec[id] = { s: +s, d: hari(), t: t0, n: 0, type: blob.type }; simpan(); cekLangkah(); toast("Rekaman tersimpan");
      } catch (e) { toast("Rekaman gagal disimpan"); }
      REC = null; render();
      if (S.rec[id] && await kirimRekamanKeAwan(id, blob)) { toast("Rekaman terkirim ke HP orang tua"); render(); }
    };
    REC = { s, mr, t0: Date.now(), detik: 0 };
    REC.iv = setInterval(() => { if (!REC) return; REC.detik = Math.round((Date.now() - REC.t0) / 1000); const b = document.querySelector('[data-act="recStop"]'); if (b) b.textContent = `⏹ Selesai (${REC.detik} dtk)`; }, 1000);
    mr.start(); render();
  } catch (e) { toast("Izin mikrofon ditolak"); }
}
function recStop() { if (!REC) return; clearInterval(REC.iv); REC.mr.stop(); }

// ---------- peta ----------
function vPeta() {
  const tiles = SURAT.map(s => { const st = statusSurat(s); return `<button class="tile ${st.st ? "st-" + st.st : ""}" data-act="petaSurat" data-s="${s}"><span class="a">${NAMA[s][1]}</span>${esc(nm(s))}<br><small>${s} · ${st.n} ayat</small></button>`; }).join("");
  const c = { l: 0, t: 0, b: 0, "": 0 }; SURAT.forEach(s => c[statusSurat(s).st]++);
  return `<h1>Peta juz 30</h1><p class="mut"><small><span class="tile st-l" style="display:inline;padding:1px 6px">hijau</span> kuat · <span class="tile st-t" style="display:inline;padding:1px 6px">kuning</span> masih tersendat · <span class="tile st-b" style="display:inline;padding:1px 6px">merah</span> ada yang lupa · abu-abu belum dicek</small></p>
  <p>✅ ${c.l} kuat · 🟡 ${c.t} tersendat · 🔴 ${c.b} lupa · ⚪ ${c[""]} belum dicek</p><div class="grid">${tiles}</div>
  ${V.s ? petaAksi(V.s) : ""}`;
}
function petaAksi(s) {
  return `<div class="card" id="aksi"><h2>${esc(nm(s))}</h2><div class="row">
  <button data-act="bukaSurat" data-s="${s}" data-m="dengar">🎧 Dengar</button><button data-act="bukaSurat" data-s="${s}" data-m="murojaah">🙈 Murojaah</button>
  <button class="g" data-act="kuisSurat" data-s="${s}">🧩 Kuis</button><button class="g" data-act="tajwidSurat" data-s="${s}">🎨 Tajwid</button><button class="g" data-act="rekamSurat" data-s="${s}">🎙️ Rekam</button></div></div>`;
}

// ---------- ayat bertanda ----------
function vLemah() {
  const L = ayatLemah();
  return `<div class="top"><button class="g sm" data-act="home">← Kembali</button><span class="badge">📌 Ayat bertanda</span></div>
  <div class="card"><p>Ayat yang ditandai tersendat atau lupa. Baca masing-masing 3 kali, lalu tandai lagi.</p>
  ${L.length ? `<button data-act="playLemah">▶️ Putar semua (ulang 3x)</button>` : `<p class="ok-t"><b>Tidak ada ayat bertanda. Alhamdulillah!</b></p>`}</div>
  ${L.map(([s, a]) => { const k = `${s}:${a}`, m = S.marks[k]; return `<div class="card ayah" data-key="${k}"><small class="mut">${esc(nm(s))} ayat ${a} · ${m.m === "t" ? "tersendat" : "lupa"}</small>
  <div class="ar">${teksTajwid(s, a)} ${nomor(a)}</div><div class="row"><button class="sm g" data-act="play1" data-s="${s}" data-a="${a}">🔊</button>
  <button class="sm ok" data-act="tanda" data-k="${k}" data-m="l">Sudah lancar</button><button class="sm ${m.m === "t" ? "wa" : "w"}" data-act="tanda" data-k="${k}" data-m="t">Tersendat</button><button class="sm ${m.m === "b" ? "ba" : "w"}" data-act="tanda" data-k="${k}" data-m="b">Lupa</button></div></div>`; }).join("")}`;
}

// ---------- simulasi ujian (anak sendiri) ----------
function buatSim() {
  const urut = shuffle(SURAT), langkah = [];
  // 1) dua ayat terakhir lalu surat acak, 2) sambung ayat, 3) tebak surat dan lanjutkan, 4) urutan surat
  for (let i = 0; i < 3; i++) { const s = urut[i]; langkah.push({ k: "akhir", s, a: AYAT[s].length - 1 }); }
  for (let i = 3; i < 6; i++) { const s = urut[i]; langkah.push({ k: "awal", s, a: 1 }); }
  for (let i = 6; i < 10; i++) { const s = urut[i], a = 1 + Math.floor(Math.random() * (AYAT[s].length - 1)); langkah.push({ k: "sambung", s, a }); }
  return { langkah: shuffle(langkah), i: 0, buka: false, hasil: [], detail: [], dicatat: false };
}
function catatSim(selesai) {
  if (!SIM || SIM.dicatat) return; SIM.dicatat = true;
  S.quiz.push({ t: Date.now(), d: hari(), k: "sim", judul: "Simulasi ujian", ok: SIM.hasil.filter(x => x === "l").length, n: SIM.langkah.length, selesai, dijawab: SIM.hasil.length, detail: SIM.detail });
  S.quiz = S.quiz.slice(-200); simpan(); cekLangkah();
}
function vSim() {
  if (!SIM) SIM = buatSim();
  if (SIM.i >= SIM.langkah.length) {
    const l = SIM.hasil.filter(x => x === "l").length;
    return `<h1>Hasil simulasi</h1><div class="card" style="text-align:center"><div class="big">${l} / ${SIM.hasil.length}</div><p>lancar tanpa diingatkan</p>
    <button data-act="simBaru">Simulasi lagi</button> <button class="g" data-act="home">Selesai</button></div>`;
  }
  const L = SIM.langkah[SIM.i], s = L.s, n = AYAT[s].length;
  let perintah, tampil = "";
  if (L.k === "akhir") { perintah = `Bacakan <b>dua ayat terakhir surat ${esc(nm(s))}</b> dari ingatan.`; if (SIM.buka) tampil = [n - 1, n].map(a => `<div class="ar">${esc(AYAT[s][a - 1])} ${nomor(a)}</div>`).join(""); }
  else if (L.k === "awal") { perintah = `Bacakan <b>surat ${esc(nm(s))} dari awal</b> sampai penguji berkata cukup (sekitar 5 ayat).`; if (SIM.buka) tampil = AYAT[s].slice(0, 5).map((t, i) => `<div class="ar">${esc(t)} ${nomor(i + 1)}</div>`).join(""); }
  else { perintah = `Dengarkan atau baca ayat ini, lalu <b>lanjutkan 3 ayat berikutnya</b> dari ingatan.`; tampil = `<div class="ar">${esc(AYAT[s][L.a - 1])} ${nomor(L.a)}</div>` + (SIM.buka ? AYAT[s].slice(L.a, L.a + 3).map((t, i) => `<div class="ar" style="background:#fff7df">${esc(t)} ${nomor(L.a + i + 1)}</div>`).join("") : ""); }
  return `<div class="top"><button class="g sm" data-act="home">← Keluar</button><span class="badge">🎯 ${SIM.i + 1} / ${SIM.langkah.length}</span></div>
  <div class="card"><p>${perintah}</p>${L.k === "sambung" ? `<button class="sm g" data-act="play1" data-s="${s}" data-a="${L.a}">🔊 Dengar ayatnya</button>` : ""}${tampil}
  ${SIM.buka ? `<p><b>Bagaimana bacaanmu tadi?</b></p><div class="row"><button class="ok" data-act="simNilai" data-m="l">Lancar</button><button class="wa" data-act="simNilai" data-m="t">Tersendat</button><button class="ba" data-act="simNilai" data-m="b">Lupa</button></div>`
      : `<p class="mut"><small>Baca dengan suara keras dulu, baru tekan Cek.</small></p><button data-act="simBuka">👀 Cek bacaanku</button>`}</div>`;
}

// ---------- orang tua: hanya yang perlu dilihat dan dilakukan ----------
const KREDIT = `<p class="mut"><small>Teks Al-Qur'an: Tanzil Project (tanzil.net), melalui AlQuran Cloud, tidak diubah. Warna tajwid: data quran-tajweed oleh Collin Fair (CC BY 4.0). Audio: everyayah.com.</small></p>`;
function baris(label, x, n, done, ket) {
  return `<tr><td>${done ? "✅" : "⬜"} ${label}</td><td>${ket ?? `${x}/${n}`}</td></tr>`;
}
function vPKemajuan() {
  if (!S.sync?.kid && !S.name) return `<h1>Kemajuan anak</h1><div class="card"><p>Hubungkan HP ini dengan kode keluarga dulu supaya kemajuan anak tampil di sini.</p><button data-act="nav" data-to="pSet">Buka Pengaturan</button></div>`;
  const d = hari(), p = progres(d), dd = S.days[d]?.steps || {};
  const st = !S.sync?.kid ? `<span class="wa-t">Belum terhubung, data ini hanya dari HP ini.</span>` : SYNC.st === "ok" ? `<span class="ok-t">Tersinkron pukul ${jam(SYNC.waktu)}</span>` : SYNC.st === "gagal" ? `<span class="bad-t">${esc(SYNC.err)}</span>` : "Menghubungkan…";
  const skor = x => x ? `${x.ok}/${x.n}` : "belum";
  let hariIniHtml;
  if (p.list.length) {
    hariIniHtml = `<p><b>${esc(p.list.map(nm).join(", "))}</b> <span class="mut">(${p.n} ayat)</span>${p.adaTajwid ? `<br>Tajwid: ${esc(MATERI[p.j.t].j)}` : ""}</p><table>
      ${baris("Dengarkan semua ayat", p.dengar, p.n, sudah(dd, "dengar"))}
      ${baris("Murojaah tutup ayat", p.muro, p.n, sudah(dd, "murojaah"))}
      ${baris("Kuis sambung ayat", 0, 0, sudah(dd, "kuis"), p.kuis ? `selesai, skor ${skor(p.kuisAkhir)}` : "belum")}
      ${p.adaTajwid ? baris("Kuis tajwid", 0, 0, sudah(dd, "tajwid"), p.tajwid ? `selesai, skor ${skor(p.tajwidAkhir)}` : "belum") : ""}
      ${baris("Rekam setoran", p.rekam, p.list.length, sudah(dd, "rekam"), `${p.rekam}/${p.list.length} surat`)}</table>`;
  } else hariIniHtml = `<p>${esc(p.j?.ket || "Tidak ada jatah khusus hari ini.")}</p>${p.j?.sim ? `<table>${baris("Simulasi ujian", 0, 0, sudah(dd, "sim"), p.sim ? `selesai, ${skor(p.simAkhir)} lancar` : "belum")}</table>` : ""}`;
  // 7 hari terakhir
  const hr = []; for (let i = 0; i < 7; i++) { const t = new Date(); t.setDate(t.getDate() - i); hr.push(hari(t)); }
  const wajib = dk => { const pj = progres(dk); return pj.list.length ? (pj.adaTajwid ? 5 : 4) : pj.j?.sim ? 1 : 0; };
  const minggu = hr.map(dk => { const w = wajib(dk), sel = Object.keys(S.days[dk]?.steps || {}).filter(k => sudah(S.days[dk].steps, k) && (w === 1 ? k === "sim" : k !== "sim")).length, j2 = jadwalHari(dk);
    return `<tr><td>${esc(tglTeks(dk).replace(/ \d{4}$/, ""))}</td><td>${esc(j2 && j2.s.length ? j2.s.map(nm).join(", ") : j2?.sim ? "Simulasi" : "–")}</td><td>${w ? `${Math.min(sel, w)}/${w}` : "–"}</td><td>${angka(poinHari(dk))}</td></tr>`; }).join("");
  // kuis dan simulasi
  const ringkas = Object.entries(JENIS).map(([k, label]) => {
    const L = S.quiz.filter(x => jenisKuis(x) === k); if (!L.length) return "";
    const sel = L.filter(x => x.selesai !== false), akhir = L[L.length - 1], best = sel.reduce((b, x) => Math.max(b, x.n ? x.ok / x.n : 0), 0);
    return `<tr><td>${esc(label)}</td><td>${L.length}${L.length > sel.length ? ` <small class="mut">(${L.length - sel.length} tidak selesai)</small>` : ""}</td><td>${akhir.selesai === false ? `berhenti di ${akhir.dijawab}/${akhir.n}` : `${akhir.ok}/${akhir.n}`}</td><td>${sel.length ? Math.round(best * 100) + "%" : "–"}</td></tr>`;
  }).join("");
  const riwayat = S.quiz.slice(-20).reverse().map(x => {
    const hasil = x.selesai === false ? `berhenti di bagian ${x.dijawab} dari ${x.n}, ${x.ok} benar` : jenisKuis(x) === "sim" ? `${x.ok}/${x.n} lancar` : `${x.ok}/${x.n} benar`;
    const kurang = jenisKuis(x) === "sim" ? (x.detail || []).filter(y => y.m !== "l").map(y => `${y.x} (${y.m === "t" ? "tersendat" : "lupa"})`) : (x.salah || []);
    return `<div class="ayah"><small class="mut">${esc(tglTeks(x.d).replace(/ \d{4}$/, ""))} ${jam(x.t)}</small><br><b>${esc(JENIS[jenisKuis(x)] || x.judul)}</b>${jenisKuis(x) === "surat" || jenisKuis(x) === "tajwidSurat" ? ` <small>(${esc(x.judul)})</small>` : ""}: ${esc(hasil)}${kurang.length ? `<br><small>Perlu diulang: ${esc(kurang.join("; "))}</small>` : ""}</div>`;
  }).join("");
  const L = ayatLemah();
  return `<h1>Kemajuan ${esc(S.name || "anak")}</h1><p class="mut"><small>${st}</small></p>
  <div class="card"><h2>Hari ini, ${esc(tglTeks(d))}</h2>${hariIniHtml}</div>
  <div class="card"><h2>7 hari terakhir</h2><p class="mut"><small>Hari berturut-turut: ${streak()}</small></p><table><tr><th>Tanggal</th><th>Jatah</th><th>Tugas selesai</th><th>Poin</th></tr>${minggu}</table></div>
  ${kartuPoinOrtu()}
  <div class="card"><h2>Kuis dan simulasi</h2>${ringkas ? `<div style="overflow-x:auto"><table><tr><th>Jenis</th><th>Dicoba</th><th>Terakhir</th><th>Terbaik</th></tr>${ringkas}</table></div><h3>Riwayat percobaan</h3>${riwayat}` : `<p class="mut">Belum ada kuis atau simulasi.</p>`}</div>
  <div class="card"><h2>Ayat yang masih bertanda (${L.length})</h2>${L.length ? `<p><small>${esc(L.slice(0, 30).map(([s2, a]) => `${nm(s2)} ${a}`).join(", "))}${L.length > 30 ? ", …" : ""}</small></p>` : `<p class="ok-t">Tidak ada.</p>`}</div>`;
}
function vPNilai() {
  const tiles = SURAT.map(s2 => { const st = statusSurat(s2), nr = rekamanSurat(s2).length; return `<button class="tile ${st.st ? "st-" + st.st : ""}" data-act="pSurat" data-s="${s2}"><span class="a">${NAMA[s2][1]}</span>${esc(nm(s2))}<br><small>${st.l}✓ ${st.t}~ ${st.b}✗${nr ? ` · 🎙️${nr}` : ""}</small></button>`; }).join("");
  const s2 = V.ps, g = s2 ? S.grade[s2] : null;
  const detail = s2 ? `<div class="card" id="aksi"><h2>${esc(nm(s2))}</h2>
    <p>Nilai setoran: <select data-chg="grade" data-s="${s2}"><option value="">–</option><option value="l"${g?.g === "l" ? " selected" : ""}>Lancar</option><option value="t"${g?.g === "t" ? " selected" : ""}>Ragu</option><option value="b"${g?.g === "b" ? " selected" : ""}>Belum</option></select></p>
    <input data-chg="note" data-s="${s2}" value="${esc(g?.n || "")}" placeholder="catatan untuk anak" style="width:100%">
    <h3>Rekaman</h3><div data-reclist="${s2}"></div></div>` : "";
  return `<h1>Nilai dan rekaman</h1><p class="mut"><small>Ketuk surat untuk memberi nilai setoran dan mendengar rekaman. ✓ lancar, ~ tersendat, ✗ lupa menurut tanda anak. 🎙️ jumlah rekaman.</small></p>
  <div class="grid">${tiles}</div>${detail}`;
}
function vPTes() {
  return `<h1>Tes ala penguji</h1><div class="card"><p class="mut"><small>Pegang HP ini. Web memilih ayat acak, Anda bacakan, anak melanjutkan tanpa melihat. Ayat yang belum lancar otomatis ditandai untuk diulang.</small></p>${vTes()}</div>`;
}
function vPSet() {
  return `<h1>Pengaturan</h1>${vSinkron()}
  ${S.name ? `<div class="card"><p>Nama anak: <input data-chg="nama" value="${esc(S.name)}" maxlength="20"></p></div>` : ""}
  <div class="card"><p class="mut"><small>HP ini sedang dalam mode orang tua. Pilih mode anak bila HP ini dipakai anak untuk latihan.</small></p><button class="w" data-act="modeAnak">Ganti ke mode anak</button>
  <button class="g" data-act="cadangan">💾 Unduh cadangan data</button></div>${KREDIT}`;
}
// ---------- pengaturan di HP anak ----------
function vSet() {
  return `<h1>Pengaturan</h1>${vSinkron()}
  <div class="card"><p>Suara qari: <select data-chg="qari">${Object.entries(QARI).map(([k, v]) => `<option value="${k}"${(S.qari || "Husary_128kbps") === k ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></p>
  ${kartuSuara()}<p><label><input type="checkbox" data-chg="warna"${S.warna !== false ? " checked" : ""}> Tampilkan warna tajwid saat membaca</label></p>
  <p>Nama: <input data-chg="nama" value="${esc(S.name)}" maxlength="20"></p>
  <button class="g" data-act="cadangan">💾 Unduh cadangan data</button>
  <label class="g" style="display:inline-block"><input type="file" accept=".json" data-chg="pulihkan" style="max-width:220px"> <small>Pulihkan cadangan</small></label></div>
  <div class="card"><p class="mut"><small>Untuk Ayah atau Bunda: mode orang tua menampilkan kemajuan, nilai setoran, rekaman, dan tes ala penguji.</small></p><button class="w" data-act="modeOrtu">Mode orang tua di HP ini</button></div>
  ${KREDIT}<p class="mut"><small>Data latihan tersimpan di HP ini, dan ikut tersinkron bila sudah dihubungkan dengan kode keluarga. Teks dan tampilan bisa dibuka tanpa internet. Suara bisa tanpa internet setelah diunduh.</small></p>`;
}
function kartuSuara() {
  const q = qariNow(), n = DL.ada[q] || 0, tot = semuaSuara().length;
  const st = DL.on ? `<p data-dl>Mengunduh ${DL.ok} dari ${DL.total} suara…</p><p class="mut"><small>Biarkan layar ini terbuka sampai selesai.</small></p>`
    : n >= tot ? `<p class="ok-t">✅ Semua suara juz 30 (${tot} berkas) sudah tersimpan. Suara bisa diputar tanpa internet.</p><button class="sm w" data-act="hapusSuara">Hapus suara tersimpan</button>`
    : `<p>${n ? `${n} dari ${tot} suara sudah tersimpan.` : "Suara belum tersimpan, jadi diputar dari internet."}</p><button data-act="unduhSuara">⬇️ ${n ? "Lanjutkan unduh" : "Unduh semua suara juz 30"}</button><p class="mut"><small>Sekitar 60 MB untuk satu qari. Sebaiknya pakai Wi-Fi.</small></p>`;
  const standalone = typeof matchMedia === "function" && matchMedia("(display-mode: standalone)").matches;
  const pasang = PASANG ? `<button class="g" data-act="pasang">📲 Pasang di layar utama</button>` : standalone ? "" : `<p class="mut"><small>Supaya bisa dibuka seperti aplikasi tanpa internet, pasang web ini di layar utama: di Chrome pilih menu ⋮ lalu Tambahkan ke layar utama, di iPhone tekan Bagikan lalu Tambah ke Layar Utama.</small></p>`;
  return `<div style="border:1px solid #e6e0d0;border-radius:10px;padding:8px 10px;margin:6px 0"><b>Suara tanpa internet</b>${st}${DL.err ? `<p class="bad-t"><small>${esc(DL.err)}</small></p>` : ""}${pasang}</div>`;
}

function vSinkron() {
  if (S.sync?.kid) {
    const jam = SYNC.waktu ? new Date(SYNC.waktu).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) : "";
    const st = SYNC.st === "ok" ? `<span class="ok-t">✅ Tersinkron${jam ? " pukul " + jam : ""}</span>` : SYNC.st === "gagal" ? `<span class="bad-t">⚠️ ${esc(SYNC.err)}</span>` : "Menghubungkan…";
    return `<div class="card"><h2>Sinkron</h2><p>Data <b>${esc(S.name)}</b> tersinkron lewat kode keluarga. ${st}</p>
    <p class="mut"><small>HP lain yang memasukkan kode keluarga yang sama dan memilih ${esc(S.name)} melihat kemajuan, nilai, dan rekaman yang sama.</small></p>
    <button class="g sm" data-act="syncNow">Sinkron sekarang</button> <button class="w sm" data-act="syncPutus">Putuskan di HP ini</button></div>`;
  }
  const pil = V.anakList ? `<p><b>Pilih data anak:</b></p>${V.anakList.map(k => `<button class="g" data-act="syncPilih" data-id="${esc(k.id)}">Pakai data ${esc(k.name)}</button>`).join("")}
    ${!ORTU() && S.name ? `<button data-act="syncBaru">Buat data baru untuk ${esc(S.name)}</button>` : V.anakList.length ? "" : `<p class="mut">Belum ada data anak. Hubungkan dulu dari HP anak.</p>`}` : "";
  return `<div class="card"><h2>Sinkron ke HP lain</h2><p>Masukkan kode keluarga yang sama dengan aplikasi Latihan Matematika, di HP anak dan di HP Ayah atau Bunda.</p>
  <input id="kode" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="kode keluarga" style="width:100%"><br>
  <button data-act="syncHubung">Hubungkan</button>${V.syncMsg ? `<p class="bad-t"><small>${esc(V.syncMsg)}</small></p>` : ""}${pil}</div>`;
}
function vTes() {
  if (!TES) return `<button data-act="tesMulai">Mulai tes (10 ayat)</button>`;
  if (TES.i >= TES.n) { const l = TES.h.filter(x => x === "l").length; return `<p><b>Hasil: ${l} dari ${TES.n} lancar.</b> ${TES.h.filter(x => x !== "l").length ? "Ayat yang belum lancar sudah ditandai untuk diulang." : ""}</p><button data-act="tesMulai">Tes lagi</button>`; }
  const [s, a] = TES.q[TES.i];
  return `<p class="mut"><small>${TES.i + 1} / ${TES.n} · ${esc(nm(s))} ayat ${a}. Bacakan ayat ini, anak melanjutkan 2 sampai 3 ayat.</small></p>
  <div class="ar">${esc(AYAT[s][a - 1])} ${nomor(a)}</div>
  ${TES.lihat ? AYAT[s].slice(a, a + 3).map((t, i) => `<div class="ar" style="background:#fff7df">${esc(t)} ${nomor(a + i + 1)}</div>`).join("") : `<button class="sm g" data-act="tesLihat">Lihat lanjutannya</button>`}
  <div class="row"><button class="ok" data-act="tesNilai" data-m="l">Benar</button><button class="wa" data-act="tesNilai" data-m="t">Ragu</button><button class="ba" data-act="tesNilai" data-m="b">Salah</button></div>`;
}

// ---------- render ----------
function nav() {
  const b = (scr, ikon, t) => `<button class="${V.scr === scr ? "on" : ""}" data-act="nav" data-to="${scr}"><b>${ikon}</b>${t}</button>`;
  if (ORTU()) return `<div class="nav">${b("pKemajuan", "📊", "Kemajuan")}${b("pNilai", "📝", "Nilai & rekaman")}${b("pTes", "🎤", "Tes penguji")}${b("pSet", "⚙️", "Pengaturan")}</div>`;
  return `<div class="nav">${b("home", "🏠", "Hari ini")}${b("peta", "🗺️", "Peta juz 30")}${b("sim", "🎯", "Simulasi")}${b("set", "⚙️", "Pengaturan")}</div>`;
}
function render() {
  const anak = { nama: vNama, home: vHome, surat: vSurat, kuis: vKuis, tajwid: vTajwid, rekam: vRekam, peta: vPeta, lemah: vLemah, sim: vSim, set: vSet };
  const ortu = { pKemajuan: vPKemajuan, pNilai: vPNilai, pTes: vPTes, pSet: vPSet };
  const f = ORTU() ? (ortu[V.scr] || vPKemajuan) : (anak[V.scr] || vHome);
  $.innerHTML = f() + (V.scr === "nama" && !ORTU() ? "" : nav());
  if (document.querySelector("[data-reclist]")) isiPutarRekaman();
  if (P.on && P.q[P.i]) sorot(`${P.q[P.i][0]}:${P.q[P.i][1]}`);
}

// ---------- aksi ----------
const listHariIni = () => { const j = jadwalHari(); return j && j.s.length ? j.s : [78]; };
const A = {
  simpanNama() { const v = document.getElementById("nm").value.trim(); if (!v) { toast("Isi nama dulu ya"); return; } S.name = v.slice(0, 20); S.peran = "anak"; simpan(); go("home"); },
  nav(e) { go(e.dataset.to); },
  home() { go("home"); },
  hDengar() { go("surat", { list: listHariIni(), mode: "dengar", i: 0 }); },
  hMurojaah() { go("surat", { list: listHariIni(), mode: "murojaah", i: 0, buka: {} }); },
  hKuis() { mulaiKuis("Kuis sambung ayat", ["sambung", "lengkapi", "sambung", "lengkapi", "urutan"], listHariIni(), 10, "harian"); },
  hTajwid() { const j = jadwalHari(); go("tajwid", { t: j?.t || "campur", ss: listHariIni(), i: 0, aturan: MATERI[j?.t || "campur"].r, harian: true }); },
  hRekam() { go("rekam", { ss: listHariIni() }); },
  goSim() { SIM = null; go("sim"); },
  goPeta() { go("peta"); },
  goLemah() { go("lemah"); },
  goKuisBebas() { mulaiKuis("Kuis juz 30", ["sambung", "lengkapi", "surat", "urutan", "tajwid"], SURAT, 10, "juz30"); },
  pilihIdx(e) { if (P.on) berhenti(); V.i = +e.dataset.i; render(); window.scrollTo(0, 0); },
  selesaiSurat() { go("home"); },
  playList(e) { const s = V.list[V.i || 0], dari = +(e && e.dataset && e.dataset.dari) || 0; putar([[1, 1], ...AYAT[s].map((_, i) => [s, i + 1])], { s, dari }); },
  unduhSuara() { unduhSuara(); },
  hapusSuara() { hapusSuara(); },
  pasang() { if (PASANG) { PASANG.prompt(); PASANG = null; render(); } },
  playLemah() { putar(ayatLemah(), { rep: 3 }); },
  stop() { berhenti(); },
  play1(e) { putar([[+e.dataset.s, +e.dataset.a]], { rep: 1 }); },
  intip(e) { V.buka ||= {}; V.buka[e.dataset.k] = !V.buka[e.dataset.k]; render(); },
  bukaSemua() { const s = V.list[V.i || 0]; V.buka = {}; AYAT[s].forEach((_, i) => V.buka[`${s}:${i + 1}`] = true); render(); },
  tutupSemua() { V.buka = {}; render(); },
  tanda(e) { const k = e.dataset.k; S.marks[k] = { m: e.dataset.m, d: hari(), t: Date.now() }; const D = hariIni(); D.mj ||= []; if (!D.mj.includes(k)) D.mj.push(k); simpan(); cekLangkah(); render(); },
  jawab(e) { if (Q.jawab !== null) return; Q.jawab = +e.dataset.k; const q = Q.soal[Q.i]; if (Q.jawab === q.ok) Q.benar++; else Q.salah.push(q.ref || q.tanya); render(); },
  lanjut() { Q.i++; Q.jawab = null; if (Q.i >= Q.soal.length) catatKuis(true); render(); window.scrollTo(0, 0); },
  ulangKuis() { mulaiKuis(Q.judul, Q.jenis.split(","), Q.ss, Q.soal.length, Q.k, Q.fokus); },
  kuisTajwid() { mulaiKuis(V.harian ? "Kuis tajwid" : `Kuis tajwid ${V.ss.map(nm).join(", ")}`, ["tajwid"], V.ss, 8, V.harian ? "tajwid" : "tajwidSurat", V.aturan || []); },
  tjIdx(e) { V.i = +e.dataset.i; render(); },
  recStart(e) { recStart(+e.dataset.s); },
  recStop() { recStop(); },
  petaSurat(e) { V.s = +e.dataset.s; render(); document.getElementById("aksi")?.scrollIntoView({ behavior: "smooth" }); },
  bukaSurat(e) { go("surat", { list: [+e.dataset.s], mode: e.dataset.m, i: 0, buka: {} }); },
  kuisSurat(e) { const s = +e.dataset.s; mulaiKuis(`Kuis ${nm(s)}`, AYAT[s].length > 4 ? ["sambung", "lengkapi", "sambung", "tajwid"] : ["lengkapi", "surat", "urutan", "tajwid"], [s], 8, "surat"); },
  tajwidSurat(e) { go("tajwid", { t: "campur", ss: [+e.dataset.s], i: 0, aturan: [] }); },
  rekamSurat(e) { go("rekam", { ss: [+e.dataset.s] }); },
  simBuka() { SIM.buka = true; render(); },
  simNilai(e) { const L = SIM.langkah[SIM.i], m = e.dataset.m; SIM.hasil.push(m);
    SIM.detail.push({ x: L.k === "akhir" ? `Dua ayat terakhir ${nm(L.s)}` : L.k === "awal" ? `Awal ${nm(L.s)}` : `Lanjutan ${nm(L.s)} ayat ${L.a}`, m });
    if (m !== "l") { const a0 = L.k === "akhir" ? L.a : L.k === "awal" ? 1 : L.a + 1; const k = `${L.s}:${a0}`; if (!S.marks[k] || S.marks[k].m === "l") S.marks[k] = { m, d: hari(), t: Date.now() }; }
    SIM.i++; SIM.buka = false; if (SIM.i >= SIM.langkah.length) catatSim(true); else simpan(); render(); window.scrollTo(0, 0); },
  simBaru() { if (SIM && !SIM.dicatat && SIM.hasil.length) catatSim(false); SIM = buatSim(); render(); },
  tesMulai() { const pool = SURAT.flatMap(s => AYAT[s].slice(0, -1).map((_, i) => [s, i + 1])); TES = { q: shuffle(pool).slice(0, 10), i: 0, n: 10, h: [], lihat: false }; render(); },
  tesLihat() { TES.lihat = true; render(); },
  tesNilai(e) { const [s, a] = TES.q[TES.i], m = e.dataset.m; TES.h.push(m); S.tests.push({ d: hari(), k: `${s}:${a}`, r: m, t: Date.now() }); if (m !== "l") S.marks[`${s}:${a + 1}`] = { m, d: hari(), t: Date.now() }; simpan(); TES.i++; TES.lihat = false; render(); },
  keOrtu() { S.peran = "ortu"; simpan(true); go("pSet"); },
  modeOrtu() { if (!confirm("Pindah ke mode orang tua di HP ini?")) return; S.peran = "ortu"; simpan(true); go("pKemajuan"); },
  modeAnak() { if (!confirm("Pindah ke mode anak di HP ini?")) return; S.peran = "anak"; simpan(true); go(S.name ? "home" : "nama"); },
  pSurat(e) { V.ps = +e.dataset.s; render(); document.getElementById("aksi")?.scrollIntoView({ behavior: "smooth" }); },
  syncNow() { mulaiSinkron(); },
  syncPutus() { if (!confirm("Putuskan sinkron di HP ini? Data di HP ini tetap ada.")) return; if (SYNC.unsub) SYNC.unsub(); SYNC.unsub = null; delete S.sync; SYNC.st = ""; simpan(true); render(); },
  async syncHubung() {
    const kode = document.getElementById("kode").value;
    if (kode.trim().length < 4) { V.syncMsg = "Isi kode keluarga dulu."; render(); return; }
    V.syncMsg = ""; toast("Menghubungkan…");
    try {
      const m = await modul(), fid = await m.famId(kode);
      if (!(await m.adaKeluarga(fid))) { V.syncMsg = "Kode keluarga tidak ditemukan. Pakai kode yang sama dengan aplikasi matematika."; render(); return; }
      V.fid = fid; V.anakList = await m.daftarAnak(fid); render();
    } catch (e) { V.syncMsg = errSync(e); render(); }
  },
  syncPilih(e) { S.sync = { fid: V.fid, kid: e.dataset.id }; V.anakList = null; simpan(true); mulaiSinkron(); render(); },
  syncBaru() { S.sync = { fid: V.fid, kid: "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }; V.anakList = null; simpan(true); mulaiSinkron(); render(); },
  async ambilRek(e) {
    const id = e.dataset.id, r = S.rec[id]; if (!r || !S.sync?.kid) return;
    e.disabled = true; e.textContent = "Mengambil…";
    try { const m = await modul(); const blob = await m.ambilRekaman(S.sync.fid, r.lg ? `${S.sync.kid}_${r.s}` : `${S.sync.kid}_${r.s}_${r.t}`, r.n, r.type); await recPut(id, { blob, d: r.d, t: r.t, type: r.type }); render(); }
    catch (err) { toast("Rekaman belum bisa diambil"); e.disabled = false; e.textContent = "⬇️ Coba lagi"; }
  },
  cadangan() { const b = new Blob([JSON.stringify(S, null, 1)], { type: "application/json" }); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `munaqosyah-${hari()}.json`; a.click(); },
};
$.addEventListener("click", e => { const t = e.target.closest("[data-act]"); if (!t || t.disabled) return; const f = A[t.dataset.act]; if (f) f(t); });
$.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "nm") A.simpanNama(); });
$.addEventListener("change", async e => {
  const t = e.target, c = t.dataset.chg; if (!c) return;
  if (c === "rep") { S.rep = +t.value; P.rep = S.rep; }
  else if (c === "speed") { S.speed = +t.value; AUD.playbackRate = S.speed; }
  else if (c === "hint") { V.hint = t.checked; render(); return; }
  else if (c === "grade") { const s = t.dataset.s; S.grade[s] = { ...(S.grade[s] || {}), g: t.value, d: hari(), t: Date.now() }; }
  else if (c === "note") { const s = t.dataset.s; S.grade[s] = { ...(S.grade[s] || {}), n: t.value.slice(0, 200), t: Date.now() }; if (!S.grade[s].g) S.grade[s].g = ""; }
  else if (c === "qari") { S.qari = t.value; simpan(); await hitungSuara(); render(); return; }
  else if (c === "warna") S.warna = t.checked;
  else if (c === "nama") { if (t.value.trim()) S.name = t.value.trim().slice(0, 20); }
  else if (c === "pulihkan") {
    const f = t.files[0]; if (!f) return;
    try { const d = JSON.parse(await f.text()); if (!d.marks || !d.days) throw 0; if (!confirm("Ganti data di perangkat ini dengan cadangan?")) return; S = d; S.marks ||= {}; S.grade ||= {}; S.quiz ||= []; S.days ||= {}; S.tests ||= []; simpan(); toast("Cadangan dipulihkan"); render(); } catch (err) { toast("Berkas cadangan tidak dikenali"); }
    return;
  }
  simpan();
});

render();
if (S.sync?.kid) mulaiSinkron();
let PASANG = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); PASANG = e; if (V.scr === "set" || V.scr === "pSet") renderAman(); });
hitungSuara().then(() => { if (V.scr === "set" || V.scr === "surat") renderAman(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => { /* tetap jalan tanpa offline */ });
