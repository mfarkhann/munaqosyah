// Halaman uji coba penilaian otomatis rekaman hafalan. Tidak mengubah data aplikasi anak:
// hanya membaca rekaman, menilai di HP ini, dan menampilkan hasil.
import { AYAT, NAMA } from "../data.js?v=20261228a";
import { logMel } from "./mel.js?v=20261229a";
import { nilaiSurat, dekodeCTC, hurufTeks, hurufDengar, cariAyatLain, AMBANG } from "./nilai.js?v=20261229l";

const VERSI = "uji-20261229l";
const ORT_URL = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
const MODEL_B = "https://huggingface.co/HisnLabs/tajweed-v2/resolve/main/onnx/model-int8.onnx";
const SIMBOL_B = ["ء","ب","ت","ث","ج","ح","خ","د","ذ","ر","ز","س","ش","ص","ض","ط","ظ","ع","غ","ف","ق","ك","ل","م","ن","ه","و","ي","ا","ۦ","ۥ","َ","ُ","ِ","۪","ـ","ٲ","ڇ","ں","۾","ۜ","ؙ"];
const TF_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0";
const MODEL_A = "iqbalaesthetic/Basira";
const SURAT = Object.keys(AYAT).map(Number).sort((a, b) => a - b);
const SR = 16000;
// TajweedFormer V4 dari Quran Lab, dimuat lewat pemuat web resminya. Kunci dibuat dan ditempel sendiri oleh orang tua,
// disimpan di HP ini saja (localStorage), dan hanya dipakai untuk membuka model Quran Lab.
const QL_URLS = ["https://web.quranlab.ai/4/loader.js", "https://web2.quranlab.ai/4/loader.js", "https://web-b.tajweedformer.com/4/loader.js", "https://web-g.tajweedformer.com/4/loader.js", "https://web-a.tajweedformer.com/4/loader.js"];
const KUNCI_QL = "uji.kunciQuranLab";
const NAMA_MODEL = { a: "Whisper Quran (Basira)", b: "Tajweed v2 int8", c: "TajweedFormer V4 (Quran Lab)" };

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad3 = n => String(n).padStart(3, "0");
const namaS = s => `${NAMA[s]?.[0] || s} (${s})`;
const det = x => x == null ? "–" : `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;

let S = {}; try { S = JSON.parse(localStorage.getItem("mq.v1")) || {}; } catch (e) { S = {}; }
const REC = Object.entries(S.rec || {}).map(([id, r]) => ({ id, ...r })).sort((a, b) => b.t - a.t);
const U = { pilih: { sBerkas: 78, sQari: 112, lewati: 0, rek: "", sRekam: 112, ujiRek: "" }, sebagian: false, yakin: true, rekam: null, ujiList: [], model: "b", hasil: null, asli: new Set(), audioUrl: null, info: null, sibuk: false };

// ---------- rekaman di HP ini ----------
const idb = new Promise(res => { try { const r = indexedDB.open("mq-rekaman", 1); r.onupgradeneeded = () => r.result.createObjectStore("rec"); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch (e) { res(null); } });
async function recGet(k) { const db = await idb; if (!db) return null; return new Promise(ok => { const q = db.transaction("rec").objectStore("rec").get(k); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); }); }
async function blobRekaman(r) {
  const x = await recGet(r.id); if (x && x.blob) return x.blob;
  if (r.n && S.sync?.kid && S.sync?.fid) {
    status("Mengambil rekaman dari Firebase…");
    const m = await import("../sync.js?v=20261228a");
    return m.ambilRekaman(S.sync.fid, r.lg ? `${S.sync.kid}_${r.s}` : `${S.sync.kid}_${r.s}_${r.t}`, r.n, r.type);
  }
  throw new Error("Berkas rekaman tidak ada di HP ini dan belum terkirim ke Firebase.");
}

// ---------- rekaman uji coba (disimpan terpisah dari rekaman aplikasi) ----------
const idbUji = new Promise(res => { try { const r = indexedDB.open("mq-uji", 1); r.onupgradeneeded = () => r.result.createObjectStore("rec"); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch (e) { res(null); } });
async function ujiPut(k, v) { const db = await idbUji; if (!db) throw new Error("Penyimpanan HP tidak bisa dipakai"); return new Promise((ok, no) => { const t = db.transaction("rec", "readwrite"); t.objectStore("rec").put(v, k); t.oncomplete = ok; t.onerror = () => no(t.error); }); }
async function ujiGet(k) { const db = await idbUji; if (!db) return null; return new Promise(ok => { const q = db.transaction("rec").objectStore("rec").get(k); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); }); }
async function ujiDel(k) { const db = await idbUji; if (!db) return; return new Promise(ok => { const t = db.transaction("rec", "readwrite"); t.objectStore("rec").delete(k); t.oncomplete = ok; t.onerror = ok; }); }
async function ujiMuat() {
  const db = await idbUji; if (!db) return;
  const all = await new Promise(ok => { const out = [], q = db.transaction("rec").objectStore("rec").openCursor(); q.onsuccess = () => { const c = q.result; if (!c) return ok(out); out.push({ id: c.key, s: c.value.s, t: c.value.t }); c.continue(); }; q.onerror = () => ok(out); });
  U.ujiList = all.sort((a, b) => b.t - a.t);
}
async function mulaiRekam(s) {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return status("HP ini tidak bisa merekam dari halaman web.");
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return status("Izin mikrofon ditolak. Izinkan mikrofon untuk halaman ini, lalu coba lagi."); }
  let mr; try { mr = new MediaRecorder(stream, { audioBitsPerSecond: 32000 }); } catch (e) { mr = new MediaRecorder(stream); }
  const parts = [];
  mr.ondataavailable = e => e.data.size && parts.push(e.data);
  mr.onstop = async () => {
    stream.getTracks().forEach(t => t.stop()); clearInterval(U.rekam?.iv);
    const blob = new Blob(parts, { type: mr.mimeType || "audio/webm" }), t = Date.now(), id = `${s}:${t}`;
    U.rekam = null;
    try { await ujiPut(id, { s, t, blob, type: blob.type }); await ujiMuat(); U.pilih.ujiRek = id; } catch (e) { status("Rekaman tidak tersimpan, tetapi tetap dinilai."); }
    nilai({ jenis: "blob", blob, s, label: `Rekaman baru ${namaS(s)}, ${new Date(t).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}` });
  };
  U.rekam = { s, mr, t0: Date.now() };
  U.rekam.iv = setInterval(() => { const b = $("[data-act='stopRekam']"); if (b && U.rekam) b.textContent = `⏹ Selesai (${Math.round((Date.now() - U.rekam.t0) / 1000)} dtk)`; }, 1000);
  mr.start(); status("Sedang merekam. Bacalah dari ingatan dengan pelan dan tartil."); render();
}

// ---------- suara ----------
async function keMono16k(blob) {
  const ab = await blob.arrayBuffer();
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const buf = await new Promise((ok, no) => { const p = ctx.decodeAudioData(ab, ok, no); if (p && p.then) p.then(ok, no); });
  ctx.close?.();
  const n = Math.ceil(buf.duration * SR), off = new OfflineAudioContext(1, n, SR);
  const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
  const out = await off.startRendering();
  return out.getChannelData(0).slice();
}
async function suaraQari(s, lewati) {
  const out = []; let awal = 5673; for (const x of SURAT) { if (x === s) break; awal += AYAT[x].length; }
  for (let a = 1; a <= AYAT[s].length; a++) {
    if (a === lewati) continue;
    status(`Mengunduh suara qari ayat ${a} dari ${AYAT[s].length}…`);
    let blob = null;
    for (const u of [`https://everyayah.com/data/Husary_128kbps/${pad3(s)}${pad3(a)}.mp3`, `https://cdn.islamic.network/quran/audio/128/ar.husary/${awal + a - 1}.mp3`]) {
      try { const r = await fetch(u, { mode: "cors" }); if (r.ok) { blob = await r.blob(); break; } } catch (e) {}
    }
    if (!blob) throw new Error("Suara qari gagal diunduh");
    out.push(await keMono16k(blob));
    out.push(new Float32Array(SR * 0.5));
  }
  const n = out.reduce((t, x) => t + x.length, 0), all = new Float32Array(n); let o = 0;
  for (const x of out) { all.set(x, o); o += x.length; }
  return all;
}
function wavDari(f32) {
  const b = new ArrayBuffer(44 + f32.length * 2), v = new DataView(b), tulis = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  tulis(0, "RIFF"); v.setUint32(4, 36 + f32.length * 2, true); tulis(8, "WAVE"); tulis(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); tulis(36, "data"); v.setUint32(40, f32.length * 2, true);
  for (let i = 0; i < f32.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, f32[i])) * 32767, true);
  return new Blob([b], { type: "audio/wav" });
}

// ---------- model B: Tajweed v2 (CTC, bunyi per 20 ms) ----------
let sesiB = null;
async function unduhModel(url, label) {
  let cache = null; try { cache = await caches.open("uji-model-v1"); } catch (e) {}
  const ada = cache && await cache.match(url); if (ada) return new Uint8Array(await ada.arrayBuffer());
  let r; try { r = await fetch(url); } catch (e) { throw new Error("Model gagal diunduh dari " + new URL(url).host + ": " + e.message); }
  if (!r.ok) throw new Error(`Model gagal diunduh (${r.status})`);
  const total = +r.headers.get("content-length") || 0, rd = r.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; status(`Mengunduh ${label}: ${(got / 1e6).toFixed(1)}${total ? ` dari ${(total / 1e6).toFixed(1)}` : ""} MB`); }
  const u8 = new Uint8Array(got); let o = 0; for (const p of parts) { u8.set(p, o); o += p.length; }
  try { await cache?.put(url, new Response(u8)); } catch (e) {}
  return u8;
}
async function siapB() {
  if (sesiB) return sesiB;
  let ort; try { ort = await import(ORT_URL + "ort.wasm.min.mjs"); } catch (e) { throw new Error("Pustaka ONNX gagal dimuat dari jsdelivr: " + e.message); }
  ort.env.wasm.wasmPaths = ORT_URL; ort.env.wasm.numThreads = 1;
  const u8 = await unduhModel(MODEL_B, "model kecil");
  status("Menyiapkan model…");
  let sess; try { sess = await ort.InferenceSession.create(u8, { executionProviders: ["wasm"] }); } catch (e) { throw new Error("Model gagal disiapkan: " + e.message); }
  sesiB = { ort, sess };
  return sesiB;
}
async function dengarB(audio) {
  const { ort, sess } = await siapB();
  const inMel = sess.inputNames.find(n => /mel|feat|input/i.test(n)) || sess.inputNames[0];
  const inRw = sess.inputNames.find(n => n !== inMel);
  const outN = sess.outputNames.find(n => /logprob/i.test(n)) || sess.outputNames[0];
  const CH = 20 * SR, ST = 18 * SR, PAD = 0.4 * SR, frames = [];
  const nBag = Math.max(1, Math.ceil(Math.max(0, audio.length - 2 * SR) / ST));
  let bag = 0;
  for (let start = 0; ; start += ST) {
    const end = Math.min(audio.length, start + CH); bag++;
    status(`Mendengarkan bagian ${bag} dari ${nBag}…`);
    await new Promise(r => setTimeout(r, 0));
    const seg = audio.subarray(start, end), total = Math.ceil((seg.length + 2 * PAD) / 320) * 320;
    const buf = new Float32Array(total); buf.set(seg, PAD);
    const { data, frames: T } = logMel(buf);
    const feeds = { [inMel]: new ort.Tensor("float32", data, [1, 80, T]) };
    if (inRw) feeds[inRw] = new ort.Tensor("int64", BigInt64Array.from([0n]), [1]);
    const out = (await sess.run(feeds))[outN], [, TO, V] = out.dims, lp = out.data, dt = total / SR / TO;
    const t0 = start / SR, kiri = start === 0 ? -Infinity : t0 + 1, kanan = end >= audio.length ? Infinity : t0 + 19;
    for (let j = 0; j < TO; j++) {
      const t = t0 + j * dt - PAD / SR; if (t < kiri || t >= kanan) continue;
      let k = 0, b = -Infinity; for (let v = 0; v < V; v++) { const x = lp[j * V + v]; if (x > b) { b = x; k = v; } }
      frames.push({ k, p: Math.exp(b), t: Math.max(0, t) });
    }
    if (end >= audio.length) break;
  }
  const heard = dekodeCTC(frames, SIMBOL_B, 0);
  const teks = []; let prev = -1; for (const f of frames) { if (f.k !== prev && f.k) teks.push(SIMBOL_B[f.k - 1]); prev = f.k; }
  return { heard, mentah: teks.join("") };
}

// ---------- model A: Whisper khusus Al-Quran (pembanding) ----------
let asrA = null;
async function dengarA(audio) {
  if (!asrA) {
    status("Menyiapkan Whisper (unduhan sekitar 100 MB, sekali saja)…");
    const tf = await import(TF_URL);
    tf.env.allowLocalModels = false;
    asrA = await tf.pipeline("automatic-speech-recognition", MODEL_A, {
      dtype: { encoder_model: "quantized", decoder_model_merged: "quantized" }, device: "wasm",
      progress_callback: p => { if (p.status === "progress" && p.total) status(`Mengunduh Whisper: ${p.file} ${Math.round(p.progress)}%`); }
    });
  }
  status("Whisper sedang mendengarkan…");
  let r; try { r = await asrA(audio, { chunk_length_s: 30, stride_length_s: 4, language: "arabic", task: "transcribe" }); }
  catch (e) { r = await asrA(audio, { chunk_length_s: 30, stride_length_s: 4 }); }
  const teks = Array.isArray(r) ? r.map(x => x.text).join(" ") : r.text;
  return { heard: hurufTeks(teks), mentah: teks };
}

// ---------- model C: TajweedFormer V4 (Quran Lab) ----------
const adaKunci = () => { try { return !!localStorage.getItem(KUNCI_QL); } catch (e) { return false; } };
let qlApi = null, qlClient = null, qlModel = null;
function muatQL() {
  if (window.QuranLab?.api === 4) return Promise.resolve(window.QuranLab.v4);
  return new Promise((ok, no) => {
    let i = 0, selesai = false;
    const coba = () => {
      if (selesai) return;
      if (i >= QL_URLS.length) { selesai = true; return no(new Error("Pemuat Quran Lab tidak bisa dimuat. Periksa internet, lalu coba lagi.")); }
      const sc = document.createElement("script"), u = QL_URLS[i++];
      let lanjut = false; const next = () => { if (!lanjut) { lanjut = true; coba(); } };
      const tm = setTimeout(next, 8000);
      sc.src = u; sc.async = true; sc.crossOrigin = "anonymous";
      sc.onload = () => { clearTimeout(tm); if (window.QuranLab?.api === 4) { selesai = true; ok(window.QuranLab.v4); } else next(); };
      sc.onerror = () => { clearTimeout(tm); sc.remove(); next(); };
      document.head.appendChild(sc);
    };
    coba();
  });
}
async function siapC() {
  let key = null; try { key = localStorage.getItem(KUNCI_QL); } catch (e) {}
  if (!key) throw new Error("Tempel dan simpan kunci Quran Lab dulu di bagian 1.");
  if (qlModel) return qlModel;
  status("Memuat pustaka Quran Lab…");
  qlApi = qlApi || await muatQL();
  if (!qlClient) qlClient = await qlApi.TajweedClient.create({ key });
  status("Menyiapkan TajweedFormer (unduhan sekitar 56 MB, sekali saja)…");
  qlModel = await qlClient.model();
  return qlModel;
}
async function bacaSemua(iter, f) { if (!iter) return; for await (const x of iter) f(x); }
async function dengarC(audio) {
  const m = await siapC(), dur = audio.length / SR;
  status("TajweedFormer mendengarkan…");
  const sess = await m.listen({ from: audio, sampleRate: SR, pace: "fast" });
  let akhir = null, galat = null, detak = Date.now(), terakhir = null;
  const jaga = setInterval(() => { if (Date.now() - detak > 30000) { clearInterval(jaga); try { sess.finish?.(); } catch (e) {} } }, 5000);
  await Promise.allSettled([
    bacaSemua(sess.chunks, c => { detak = Date.now(); terakhir = c; if (c.endMs != null) status(`TajweedFormer mendengarkan… ${det(c.endMs / 1000)} dari ${det(dur)}`); }),
    bacaSemua(sess.events, e => { detak = Date.now(); if (e.type === "ended") { akhir = e.reason; if (e.error) galat = e.error; } })
  ]);
  clearInterval(jaga);
  let d = null;
  try { const h = await sess.finish(); d = await h.decoded(); } catch (e) { d = terakhir?.decoded || null; }
  if (!d || !d.tokens) throw new Error((galat?.message || "TajweedFormer tidak memberi hasil") + (galat?.fix ? " " + galat.fix : akhir ? ` (${akhir})` : ""));
  const tk = m.tokens, heard = [], teks = [];
  for (const t of d.tokens) {
    if (t.id === tk.blank) continue;
    const n = String(tk.name(t.id) ?? "");
    teks.push(n === "|" ? " " : n);
    for (const ch of n) {
      const c = hurufDengar(ch);
      if (c && !(heard.length && heard[heard.length - 1].c === c)) heard.push({ c, t: (t.firstMs ?? 0) / 1000, p: Number.isFinite(t.confidence) ? t.confidence : 1 });
    }
  }
  return { heard, mentah: teks.join("").replace(/\s+/g, " ").trim() };
}

// Bila bagian yang terlupa ternyata berisi ayat dari surat lain, tandai ayat itu lupa dan sebutkan bacaan yang terdengar.
function terapkanLain(h, s, heard) {
  const lain = cariAyatLain(AYAT, s, heard);
  if (!lain.length) return { ...h, lain };
  const ayat = h.ayat.map(a => { const x = lain.find(l => a.a >= l.dari && a.a <= l.sampai); return x && a.label !== "belum" ? { ...a, label: "lupa", skor: 0, diganti: x } : a; });
  const dinilai = ayat.filter(x => x.skor != null);
  return { ...h, ayat, lain, skor: Math.round(dinilai.reduce((t, x) => t + x.skor, 0) / Math.max(1, dinilai.length)) };
}

// ---------- jalankan ----------
async function nilai(sumber) {
  if (U.sibuk) return; U.sibuk = true; U.hasil = null; U.asli = new Set(); render();
  const mulai = performance.now();
  try {
    let audio, s, label;
    if (sumber.jenis === "rek") { const r = REC.find(x => x.id === sumber.id); s = +r.s; label = `Rekaman ${namaS(s)}, ${r.d} ${new Date(r.t).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}`; status("Membuka rekaman…"); audio = await keMono16k(await blobRekaman(r)); }
    else if (sumber.jenis === "blob") { s = sumber.s; label = sumber.label; status("Membuka rekaman…"); audio = await keMono16k(sumber.blob); }
    else if (sumber.jenis === "uji") { const x = await ujiGet(sumber.id); if (!x) throw new Error("Rekaman uji tidak ditemukan"); s = +x.s; label = `Rekaman uji ${namaS(s)}, ${new Date(x.t).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`; status("Membuka rekaman…"); audio = await keMono16k(x.blob); }
    else if (sumber.jenis === "file") { s = sumber.s; label = `Berkas ${sumber.file.name}, ${namaS(s)}`; status("Membuka berkas…"); audio = await keMono16k(sumber.file); }
    else { s = sumber.s; label = `Suara qari Husary ${namaS(s)}${sumber.lewati ? `, ayat ${sumber.lewati} sengaja dilewati` : ""}`; audio = await suaraQari(s, sumber.lewati); }
    if (U.audioUrl) URL.revokeObjectURL(U.audioUrl);
    U.audioUrl = URL.createObjectURL(wavDari(audio));
    const tDengar = performance.now();
    const d = U.model === "a" ? await dengarA(audio) : U.model === "c" ? await dengarC(audio) : await dengarB(audio);
    const tNilai = performance.now();
    status("Menjajarkan dengan teks ayat…");
    const h = terapkanLain(nilaiSurat(AYAT[s], d.heard, { sebagian: U.sebagian, yakin: U.yakin }), s, d.heard);
    U.hasil = { ...h, s, label, model: NAMA_MODEL[U.model], durasi: audio.length / SR,
      sebagian: U.sebagian, yakin: U.yakin, heardRaw: d.heard, proses: (performance.now() - mulai) / 1000, dengar: (tNilai - tDengar) / 1000, mentah: d.mentah, nHuruf: d.heard.length };
    status("");
  } catch (e) { console.error(e); status(`Gagal: ${e.message || e}${e.fix ? " " + e.fix : ""}`); }
  U.sibuk = false; render();
}

function nilaiUlang() {
  const h = U.hasil; if (!h || !h.heardRaw) return render();
  const n = terapkanLain(nilaiSurat(AYAT[h.s], h.heardRaw, { sebagian: h.sebagian, yakin: U.yakin }), h.s, h.heardRaw);
  U.hasil = { ...h, ...n, yakin: U.yakin }; const y = scrollY; render(); scrollTo(0, y);
}

// ---------- metrik terhadap tanda orang tua ----------
function metrik() {
  const h = U.hasil; if (!h) return null;
  const kunci = k => `${k.a}:${k.k}`;
  const mesin = new Set(h.kata.filter(k => k.status !== "benar" && k.status !== "belum").map(kunci));
  const merah = new Set(h.kata.filter(k => k.status === "salah" || k.status === "lewat").map(kunci));
  const asli = U.asli;
  const tertangkap = [...asli].filter(k => mesin.has(k)).length, tertangkapMerah = [...asli].filter(k => merah.has(k)).length;
  const salahMerah = [...merah].filter(k => !asli.has(k)).length;
  const salahTanda = [...mesin].filter(k => !asli.has(k)).length;
  const nDinilai = h.kata.filter(k => k.status !== "belum").length, benarAsli = nDinilai - asli.size;
  return { asli: asli.size, tertangkap, tertangkapMerah, salahTanda, salahMerah, benarAsli, nKata: nDinilai };
}
function ringkas() {
  const h = U.hasil, m = metrik();
  return JSON.stringify({
    versi: VERSI, perangkat: navigator.userAgent, model: h.model, surat: h.s, durasiDetik: Math.round(h.durasi), prosesDetik: Math.round(h.proses * 10) / 10,
    dengarDetik: Math.round(h.dengar * 10) / 10, skor: h.skor, ayat: h.ayat.map(a => [a.a, a.skor, a.label, a.jeda]),
    sebagian: !!h.sebagian, yakin: !!h.yakin, tandaMesin: h.kata.filter(k => (k.status !== "benar" && k.status !== "belum") || k.tambah).map(k => [`${k.a}:${k.k + 1}`, k.status, k.skor, k.tambah || ""]),
    lain: (h.lain || []).map(l => [`${l.dari}-${l.sampai}`, `${l.s}:${l.a}`, l.mirip]), dengar: h.mentah.slice(0, 1500), tandaOrtu: [...U.asli].map(k => { const [a, i] = k.split(":"); return `${a}:${+i + 1}`; }), metrik: m
  });
}

// ---------- tampilan ----------
function status(t) { U.st = t; const el = $("#st"); if (el) el.textContent = t; }
function opsiSurat(id) { const pilih = +U.pilih[id]; return `<select id="${id}">${SURAT.map(s => `<option value="${s}"${s === pilih ? " selected" : ""}>${esc(namaS(s))}</option>`).join("")}</select>`; }
function render() {
  const h = U.hasil, m = metrik();
  const daftar = REC.length ? REC.slice(0, 40).map(r => `<option value="${esc(r.id)}"${r.id === U.pilih.rek ? " selected" : ""}>${esc(namaS(+r.s))} · ${esc(r.d)} ${new Date(r.t).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}</option>`).join("") : "";
  $("#app").innerHTML = `
  <div class="top"><a href="../" class="badge">← Kembali ke aplikasi</a><span class="badge">Uji coba</span></div>
  <h1>Uji coba penilaian otomatis</h1>
  <p class="mut"><small>Halaman ini hanya menilai dan menampilkan hasil. Data aplikasi dan nilai anak tidak diubah. Suara diproses di HP ini.</small></p>
  <div class="card">
    <h3>1. Pilih model</h3>
    <label><input type="radio" name="mdl" value="b"${U.model === "b" ? " checked" : ""}> Model kecil Tajweed v2 (unduh sekitar 40 MB sekali)</label><br>
    <label><input type="radio" name="mdl" value="a"${U.model === "a" ? " checked" : ""}> Whisper khusus Al-Quran, pembanding (unduh sekitar 100 MB sekali)</label><br>
    <label><input type="radio" name="mdl" value="c"${U.model === "c" ? " checked" : ""}> TajweedFormer dari Quran Lab (perlu kunci Anda sendiri, unduh sekitar 56 MB sekali)</label>
    ${U.model === "c" ? kunciHtml() : ""}
  </div>
  <div class="card">
    <h3>2. Pilih suara yang dinilai</h3>
    <p><b>Rekam baru</b><br>${opsiSurat("sRekam")} ${U.rekam ? `<button class="rec ba" data-act="stopRekam">⏹ Selesai</button>` : `<button data-act="rekam"${U.sibuk ? " disabled" : ""}>🎙️ Mulai rekam</button>`}<br><small class="mut">Langsung dinilai setelah Selesai. Rekaman disimpan di halaman uji ini saja, tidak masuk ke aplikasi.</small></p>
    ${U.ujiList.length ? `<p><b>Rekaman uji coba</b><br><select id="ujiRek">${U.ujiList.map(r => `<option value="${esc(r.id)}"${r.id === U.pilih.ujiRek ? " selected" : ""}>${esc(namaS(+r.s))} · ${new Date(r.t).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</option>`).join("")}</select> <button class="g" data-act="uji"${U.sibuk || U.rekam ? " disabled" : ""}>Nilai</button> <button class="w sm" data-act="hapusUji"${U.sibuk || U.rekam ? " disabled" : ""}>Hapus</button></p>` : ""}
    ${daftar ? `<p><b>Rekaman anak</b><br><select id="rek">${daftar}</select> <button data-act="rek"${U.sibuk ? " disabled" : ""}>Nilai rekaman</button></p>` : `<p class="mut"><small>Belum ada rekaman di HP ini. Buka halaman ini di HP anak atau HP orang tua yang sudah tersambung.</small></p>`}
    <p><b>Berkas suara</b><br><input type="file" id="berkas" accept="audio/*"> ${opsiSurat("sBerkas")} <button class="g" data-act="file"${U.sibuk ? " disabled" : ""}>Nilai berkas</button></p>
    <p><b>Suara qari (untuk cek alat)</b><br>${opsiSurat("sQari")} lewati ayat <input id="lewati" type="number" min="0" value="${+U.pilih.lewati || 0}" style="width:4.5em"> <button class="w" data-act="qari"${U.sibuk ? " disabled" : ""}>Nilai suara qari</button></p>
    <p><label><input type="checkbox" id="yakin"${U.yakin ? " checked" : ""}> Hanya tandai merah bagian yang terlewat atau terlupa (3 kata berturut-turut atau lebih); kata lain yang meragukan diberi kuning</label></p>
    <p><label><input type="checkbox" id="sebagian"${U.sebagian ? " checked" : ""}> Rekaman hanya sebagian surat: ayat setelah bacaan berhenti tidak dinilai</label></p>
    <p class="prog" id="st">${esc(U.st || "")}</p>
  </div>
  ${h ? hasilHtml(h, m) : ""}`;
}
function kunciHtml() {
  return `<div class="ay"><p class="mut"><small>Buat kunci web gratis di sdk.quranlab.ai (masuk dengan akun Hugging Face), untuk alamat https://mfarkhann.github.io. Kunci hanya disimpan di HP ini dan hanya dipakai untuk membuka model Quran Lab. Saat pertama dipakai, Quran Lab akan bertanya apakah rekaman boleh dibagikan ke mereka; jawab sesuai keinginan Anda.</small></p>
    ${adaKunci() ? `<p>Kunci Quran Lab tersimpan di HP ini. <button class="w sm" data-act="hapusKunci">Hapus kunci</button></p>` : `<p><input type="password" id="kunciQL" autocomplete="off" placeholder="qlk_v1_..." style="width:100%"><br><button class="g" data-act="simpanKunci">Simpan kunci di HP ini</button></p>`}</div>`;
}
function hasilHtml(h, m) {
  const hit = l => h.ayat.filter(a => a.label === l).length;
  return `<div class="card">
    <h2>${esc(h.label)}</h2>
    <p><span class="big">${h.skor}</span> / 100 · <span class="lb-lancar">${hit("lancar")} lancar</span> · <span class="lb-tersendat">${hit("tersendat")} tersendat</span> · <span class="lb-lupa">${hit("lupa")} lupa</span>${hit("belum") ? ` · <span class="mut">${hit("belum")} belum dibaca</span>` : ""}</p>
    <p class="mut"><small>${esc(h.model)} · suara ${det(h.durasi)} · selesai dinilai dalam ${h.proses.toFixed(1)} detik (mendengarkan ${h.dengar.toFixed(1)} detik)</small></p>
    <audio id="aud" controls src="${U.audioUrl}" style="width:100%"></audio>
    <p class="legend"><span>Kata biasa = benar</span><span style="background:#fff0c7">ragu</span><span style="background:#fbd9d4">salah</span><span style="background:#fbd9d4;text-decoration:line-through">terlewat</span><span>↻ mengulang</span><span>+ tambahan</span></p>
  </div>
  <div class="card">
    <h3>Tandai kesalahan yang sebenarnya</h3>
    <p class="mut"><small>Dengarkan rekamannya, lalu ketuk setiap kata yang memang salah atau terlewat menurut Anda (garis biru putus-putus). Ketuk lagi untuk membatalkan.</small></p>
    ${m ? `<p><b>Tertangkap merah:</b> ${m.tertangkapMerah} dari ${m.asli} kesalahan yang Anda tandai (dengan kuning: ${m.tertangkap})<br><b>Salah tandai merah:</b> ${m.salahMerah} dari ${m.benarAsli} kata yang menurut Anda benar (dengan kuning: ${m.salahTanda})</p>` : ""}
    <button class="g" data-act="salin">Salin hasil untuk dikirim</button>
    <textarea id="ringkas" readonly style="display:none"></textarea>
  </div>
  ${h.lain?.length ? `<div class="card"><h3>Bacaan surat lain terdengar</h3>${h.lain.map(l => `<p>Ayat ${l.dari === l.sampai ? l.dari : `${l.dari} sampai ${l.sampai}`} ${l.mirip >= 80 ? `sepertinya diganti bacaan ${esc(namaS(l.s))} ayat ${l.a}` : `mungkin diganti bacaan lain; yang paling mirip ${esc(namaS(l.s))} ayat ${l.a}, tetapi kecocokannya rendah`}. Dengarkan bagian ini. ${l.t != null ? `<button class="sm w" data-act="putar" data-t="${l.t}">▶ ${det(l.t)}</button>` : ""}</p>`).join("")}</div>` : ""}
  <div class="card">${h.ayat.map(a => ayatHtml(h, a)).join("")}</div>
  <div class="card"><details><summary>Bunyi yang terdengar oleh mesin (${h.nHuruf} huruf)</summary><pre>${esc(h.mentah)}</pre></details></div>`;
}
function ayatHtml(h, a) {
  const ks = h.kata.filter(k => k.a === a.a);
  const kata = ks.map(k => `<span class="w ${k.status === "benar" ? "" : k.status === "belum" ? "mut" : k.status}${U.asli.has(`${k.a}:${k.k}`) ? " asli" : ""}" data-act="tanda" data-k="${k.a}:${k.k}" title="${k.status} ${k.skor}">${esc(k.teks)}${k.tambah ? `<sup>${k.tambah === "ulang" ? "↻" : "+"}</sup>` : ""}</span>`).join(" ");
  if (a.label === "belum") return `<div class="ay"><div class="ayh"><span><b>Ayat ${a.a}</b> · <span class="mut">belum dibaca, tidak dinilai</span></span></div><div class="ar mut">${ks.map(k => esc(k.teks)).join(" ")}</div></div>`;
  return `<div class="ay"><div class="ayh"><span><b>Ayat ${a.a}</b> · <span class="lb-${a.label}">${a.label}</span>${a.diganti ? ` <small class="mut">(${a.diganti.mirip >= 80 ? `diganti ${esc(NAMA[a.diganti.s]?.[0] || a.diganti.s)} ${a.diganti.a}` : "mungkin diganti bacaan lain"})</small>` : ""} · ${a.skor}${a.jeda > AMBANG.jeda ? ` · jeda ${a.jeda} dtk` : ""}</span>${a.t != null ? `<button class="sm w" data-act="putar" data-t="${a.t}">▶ ${det(a.t)}</button>` : ""}</div>
    <div class="ar">${kata}</div></div>`;
}

document.addEventListener("change", e => { if (e.target.name === "mdl") { U.model = e.target.value; render(); } else if (e.target.id === "sebagian") U.sebagian = e.target.checked; else if (e.target.id === "yakin") { U.yakin = e.target.checked; nilaiUlang(); } else if (e.target.id in U.pilih) U.pilih[e.target.id] = e.target.value; });
document.addEventListener("click", e => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const act = b.dataset.act;
  if (act === "rek") nilai({ jenis: "rek", id: $("#rek").value });
  else if (act === "rekam") { U.hasil = null; mulaiRekam(+$("#sRekam").value); }
  else if (act === "stopRekam") { if (U.rekam) U.rekam.mr.stop(); }
  else if (act === "uji") nilai({ jenis: "uji", id: $("#ujiRek").value });
  else if (act === "hapusUji") { const id = $("#ujiRek").value; if (confirm("Hapus rekaman uji ini dari HP ini?")) ujiDel(id).then(ujiMuat).then(render); }
  else if (act === "file") { const f = $("#berkas").files[0]; if (!f) return status("Pilih berkas suara dulu."); nilai({ jenis: "file", file: f, s: +$("#sBerkas").value }); }
  else if (act === "qari") nilai({ jenis: "qari", s: +$("#sQari").value, lewati: +$("#lewati").value || 0 });
  else if (act === "tanda") { const k = b.dataset.k; U.asli.has(k) ? U.asli.delete(k) : U.asli.add(k); const y = scrollY; render(); scrollTo(0, y); }
  else if (act === "simpanKunci") { const v = ($("#kunciQL")?.value || "").trim(); if (!v) return status("Tempel kuncinya dulu."); try { localStorage.setItem(KUNCI_QL, v); status("Kunci tersimpan di HP ini."); } catch (e) { status("Kunci tidak bisa disimpan di HP ini."); } render(); }
  else if (act === "hapusKunci") { try { localStorage.removeItem(KUNCI_QL); } catch (e) {} qlClient?.close?.(); qlClient = null; qlModel = null; status("Kunci dihapus dari HP ini."); render(); }
  else if (act === "putar") { const a = $("#aud"); a.currentTime = Math.max(0, +b.dataset.t - 0.3); a.play(); }
  else if (act === "salin") {
    const t = ringkas(), ta = $("#ringkas"); ta.value = t; ta.style.display = "block";
    navigator.clipboard?.writeText(t).then(() => status("Hasil tersalin. Tempel di obrolan dengan Claude."), () => { ta.select(); status("Salin teks di kotak ini."); });
  }
});
render();
ujiMuat().then(render);

// Service worker aplikasi menyimpan halaman terakhir yang dibuka sebagai halaman utama untuk dipakai tanpa internet.
// Supaya aplikasi anak tetap terbuka normal saat offline, salinan halaman utamanya dipulihkan.
setTimeout(async () => {
  try {
    if (!("caches" in window)) return;
    const url = new URL("../index.html", location).href, res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) return;
    const body = await res.clone().text();
    for (const k of await caches.keys()) if (k.startsWith("mq-")) { const c = await caches.open(k); if (await c.match(url)) await c.put(url, new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8" } })); }
  } catch (e) {}
}, 3000);
