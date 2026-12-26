// Sinkron lewat Firebase proyek yang sama dengan aplikasi matematika keluarga.
// Alamat data keluarga = hash dari kode keluarga, sama seperti aplikasi matematika.
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInAnonymously } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import {
  initializeFirestore, memoryLocalCache, doc, getDoc, getDocs, setDoc, collection, onSnapshot
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js?v=20261226g";

const app = initializeApp(firebaseConfig, "munaqosyah");
const auth = getAuth(app);
const db = initializeFirestore(app, { localCache: memoryLocalCache(), experimentalAutoDetectLongPolling: true });
const authReady = new Promise(res => { const off = onAuthStateChanged(auth, () => { off(); res(); }); });

export const normKode = s => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
export async function famId(code) {
  const bytes = new TextEncoder().encode("keluarga-matematika:" + normKode(code));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, "0")).join("");
}
export async function masuk() { await authReady; if (!auth.currentUser) await signInAnonymously(auth); }
export async function adaKeluarga(fid) { await masuk(); return (await getDoc(doc(db, "families", fid))).exists(); }
export async function daftarAnak(fid) { await masuk(); const s = await getDocs(collection(db, "families", fid, "quran")); return s.docs.map(d => ({ id: d.id, name: d.data().name })); }
export function pantau(fid, kid, cb, err) { return onSnapshot(doc(db, "families", fid, "quran", kid), s => cb(s.exists() ? s.data() : null), err); }
export async function kirim(fid, kid, data) { await masuk(); await setDoc(doc(db, "families", fid, "quran", kid), data, { merge: true }); }

const POTONG = 700000;
export async function kirimRekaman(fid, kid, s, awalan, blob) {
  await masuk();
  const b64 = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
  const n = Math.max(1, Math.ceil(b64.length / POTONG));
  for (let i = 0; i < n; i++) await setDoc(doc(db, "families", fid, "rekaman", `${awalan}_${i}`), { kid, s: Number(s), i, b: b64.slice(i * POTONG, (i + 1) * POTONG) });
  return n;
}
export async function ambilRekaman(fid, awalan, n, type) {
  await masuk();
  let b64 = "";
  for (let i = 0; i < n; i++) { const d = await getDoc(doc(db, "families", fid, "rekaman", `${awalan}_${i}`)); if (!d.exists()) throw new Error("Rekaman belum lengkap"); b64 += d.data().b; }
  const bin = atob(b64), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Blob([u8], { type: type || "audio/webm" });
}
