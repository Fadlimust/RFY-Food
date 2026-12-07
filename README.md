# RFY Food frontend prototype

## Menjalankan
1. Ekstrak folder.
2. Buka `index.html` di browser untuk halaman pelanggan.
3. Buka `admin.html` untuk dashboard demo.
4. Untuk preview lokal yang lebih konsisten, jalankan server statis (misalnya VS Code Live Server).

## Yang sudah bisa dicoba
- Katalog dan filter kategori.
- Pencarian produk.
- Keranjang dengan tambah/kurang item.
- Checkout: pickup/delivery, sekarang/pre-order, tunai/transfer.
- Data pesanan demo dan tautan WhatsApp.
- Dashboard demo untuk produk, kategori, status produk, pesanan, dan nomor WhatsApp admin.

## Batasan penting
Ini frontend prototype, bukan sistem produksi. Data memakai `localStorage` sehingga hanya tersimpan di browser/perangkat yang sama. Ongkir wilayah masih perlu konfigurasi dan kalkulasi backend. Nomor WhatsApp default adalah nomor contoh, wajib diganti di dashboard. Sebelum dipakai publik, integrasikan Firebase, autentikasi admin, validasi harga/stok di server, Firestore Security Rules, dan mekanisme anti-spam. Jangan memasukkan data pelanggan sungguhan ke prototipe ini.

## Logo RFY
- File logo: `assets/rfy-logo.png`
- Sudah dipasang pada header halaman pelanggan, header admin, footer, dan favicon tab browser.
- Jangan pindahkan file logo keluar dari folder `assets`, karena HTML memanggil path tersebut.

## Perbaikan dashboard admin
- Handler tambah produk menyimpan referensi form sebelum operasi Firestore asynchronous selesai.
- Tombol simpan dinonaktifkan selama penyimpanan untuk mencegah submit berulang/produk duplikat.
- Form hanya di-reset setelah Firestore mengonfirmasi penambahan dokumen.
