# RFY Food — Firebase + Google Drive

Paket ini mempertahankan Firestore dan Firebase Authentication. Foto produk menggunakan Google Drive pribadi melalui Google Apps Script, bukan Firebase Storage.

## Isi dan fitur
- Halaman pelanggan: katalog, pencarian, kategori, keranjang, checkout, dan konfirmasi WhatsApp.
- Dashboard admin: login Firebase, tambah/edit/hapus produk, ubah ketersediaan, lihat pesanan.
- Upload foto dari perangkat ke Google Drive (JPG, PNG, WebP, GIF; maksimal 5 MB).
- Preview foto sebelum disimpan.
- Firestore menyimpan URL dan ID file Drive pada field `imageUrl` dan `imageDriveFileId`.
- Google Apps Script memverifikasi Firebase ID Token dan hanya menerima akun `admin-fadli@rfy.group.com`.
- Penghapusan gambar dibatasi hanya untuk file di folder `PRODUCTS` milik RFY Food.

## A. Pasang Apps Script terlebih dahulu
1. Buka project Apps Script RFY Food yang sudah dibuat.
2. Buka folder `google-apps-script` di paket ini, lalu salin seluruh isi `Code.gs`.
3. Di editor Apps Script, buka `Code.gs`, ganti seluruh kode lama dengan kode dari paket ini, lalu klik **Save**.
4. Di dropdown function, pilih `authorizeBridge` lalu klik **Run**.
5. Izinkan akses Google Drive dan koneksi eksternal ketika Google meminta otorisasi. Fungsi ini juga membuat atau memakai subfolder `PRODUCTS` di dalam folder Drive RFY FOOD STORAGE.
6. Buka **Deploy → Manage deployments**.
7. Klik ikon pensil pada deployment Web App yang sudah ada.
8. Pada Version, pilih **New version**. Pastikan:
   - Execute as: **Me**
   - Who has access: **Anyone**
9. Klik **Deploy**. Gunakan URL `/exec` deployment yang sudah ada. URL yang dipakai di `admin.js` saat ini adalah URL Web App yang sebelumnya kamu berikan.
10. Buka URL `/exec` di tab browser. Respons `status: online` menunjukkan Web App aktif.

> Jangan membuat deployment baru kecuali memang diperlukan. Mengedit deployment yang sama dengan New version biasanya mempertahankan URL `/exec` yang telah dipasang pada website.

## B. Pasang website
1. Ekstrak ZIP ini.
2. Pastikan file `admin.js`, `firebase-init.js`, dan folder aset tetap berada di struktur direktori yang sama seperti di ZIP.
3. Upload/replace seluruh isi folder `RFY-Food-main` ke repository GitHub Pages yang digunakan RFY Food.
4. Tunggu GitHub Pages selesai deploy, lalu buka `admin.html` melalui URL HTTPS website.
5. Login memakai akun Firebase admin `admin-fadli@rfy.group.com`.
6. Coba tambah satu produk uji dengan gambar kecil. Pastikan produk muncul di dashboard dan gambar tampil di halaman pelanggan.

## C. Pengelolaan gambar
- File gambar dibuat di `RFY FOOD STORAGE/PRODUCTS`.
- Saat foto produk diganti, website menyimpan foto baru dan URL barunya ke Firestore, lalu mencoba memindahkan foto lama ke Trash.
- Saat produk dihapus, dokumen Firestore dihapus dan gambar Drive terkait dicoba dipindahkan ke Trash.
- File gambar diatur **Anyone with the link — Viewer** agar halaman pelanggan tanpa login bisa menampilkan foto.
- Jangan menyimpan dokumen privat di folder `PRODUCTS`.

## D. Firebase
- Firestore tetap menjadi tempat data kategori, produk, pengaturan, dan pesanan.
- Firebase Authentication tetap menjadi login dashboard admin.
- Firestore Rules yang disertakan menggunakan email admin `admin-fadli@rfy.group.com`.
- Firebase Storage tidak digunakan. File `storage.rules` sengaja dihilangkan dan tidak perlu mengaktifkan Firebase Storage.

## E. Catatan dan batasan
- Mekanisme website ↔ Apps Script menggunakan form POST ke hidden iframe, lalu mengambil hasil melalui JSONP polling dengan nonce acak. Ini menghindari kebutuhan CORS dan tidak bergantung pada pembacaan respons lintas domain.
- Apps Script memvalidasi setiap Firebase ID Token melalui Firebase Identity Toolkit sebelum mengizinkan upload atau delete.
- API key Firebase Web adalah konfigurasi publik; keamanan akses berasal dari validasi ID Token dan pembatasan email admin, bukan menyembunyikan API key.
- Folder utama Drive harus tetap dimiliki akun Google yang menjalankan Apps Script.
- Google Drive bukan CDN. Untuk penggunaan RFY Food skala kecil, pendekatan ini dapat dipakai, tetapi akses gambar publik dapat terkena pembatasan atau throttling Google jika trafik tinggi.
- Penyimpanan Drive mengikuti kuota akun Google pemilik folder. Apps Script juga memiliki kuota pemakaian harian dan dapat berubah mengikuti kebijakan Google.

## Troubleshooting singkat
- **Verifikasi Firebase gagal:** pastikan `firebase-config.js` dan konstanta `RFY_FIREBASE_API_KEY` di `Code.gs` berasal dari project Firebase yang sama, lalu login ulang.
- **Apps Script tidak menerima permintaan:** pastikan deployment Web App memakai Execute as **Me**, akses **Anyone**, dan sudah dibuat **New version** setelah mengganti `Code.gs`.
- **Drive tidak mengizinkan tautan publik:** periksa pengaturan berbagi akun Google atau kebijakan organisasi.
- **Tidak ada respons setelah 90 detik:** pastikan website dibuka melalui HTTPS, bukan `file://`, dan periksa deployment Apps Script.


## Kontak WhatsApp pelanggan
Di Firestore, buka dokumen `settings/store`. Isi field `whatsapp`, `whatsapp2`, dan `whatsapp3` (tipe string) dengan nomor format internasional tanpa tanda plus atau spasi, misalnya `62812...`. `whatsapp` menjadi tujuan tombol Hubungi Admin dan Kontak Admin 1. Kontak 2 dan 3 ditampilkan jika nomornya sudah diisi. Tautan Admin Console tidak lagi ditampilkan di footer pelanggan.

Jika Firestore gagal membaca koleksi produk, halaman sekarang menampilkan pesan error di area menu, bukan terus menampilkan “Memuat menu…”.
