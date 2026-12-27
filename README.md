# Munaqosyah Juz 30

Web latihan murojaah juz 30 dan tajwid untuk persiapan munaqosyah tahfidz, berbahasa Indonesia. Situs statis tanpa build untuk GitHub Pages: repositori publik, Settings > Pages, Deploy from a branch, `main` dan `/ (root)`.

- **Hari ini:** jatah surat dan materi tajwid mengikuti jadwal 26 Des 2026 sampai 27 Jan 2027 (`jadwal.js`).
- **Latihan:** dengar per ayat, murojaah tutup ayat dengan tanda lancar, tersendat, atau lupa, kuis sambung ayat, tajwid berwarna dan kuisnya, rekam setoran, simulasi ujian.
- **Orang tua:** ringkasan, tes ala penguji, nilai setoran per surat, rekaman anak, cadangan data.
- Data latihan dan rekaman tersimpan di perangkat (localStorage dan IndexedDB). Bila dihubungkan dengan kode keluarga di menu Orang tua, data disinkron ke Firebase proyek yang sama dengan aplikasi matematika (`families/{hash kode}/quran` dan `/rekaman`). Aturan Firestore lengkapnya ada di `firestore.rules`.

Sumber: teks Al-Qur'an dari Tanzil Project (tanzil.net) melalui AlQuran Cloud, tidak diubah; penanda tajwid dari [quran-tajweed](https://github.com/cpfair/quran-tajweed) oleh Collin Fair (CC BY 4.0), hanya untuk ayat yang posisinya cocok dengan teks; audio dari everyayah.com.


## Tanpa internet

- Tampilan, teks dan warna tajwid disimpan service worker (`sw.js`), jadi web bisa dibuka tanpa internet setelah dibuka sekali.
- Suara qari bisa diunduh semua dari Pengaturan (565 berkas, sekitar 60 MB per qari). Berkas disimpan di cache `suara-juz30` dan diputar dari HP. Sumber unduhan: everyayah.com, atau cdn.islamic.network bila everyayah tidak bisa diunduh langsung dari peramban.


## Poin

Poin dihitung dari data latihan (tidak disimpan terpisah), jadi sama di HP anak dan HP orang tua. Sehari penuh sekitar 160 sampai 190 poin: dengar 40, murojaah 40, kuis sambung ayat 30, kuis tajwid 26, rekam 20, bonus semua tugas selesai 30, plus latihan tambahan (simulasi, kuis juz 30) sampai 40. Minggu dihitung Senin sampai Minggu.
