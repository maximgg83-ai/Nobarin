# NOBARIN — YouTube Watch Party + Video Call

NOBARIN adalah starter project web untuk nobar YouTube privat berdua, dengan kamera dan mikrofon melalui WebRTC. Stack: React + Vite, Node.js + Express, Socket.IO, dan YouTube IFrame Player API.

## Fitur yang tersedia
- Buat room privat dengan kode 6 karakter.
- Maksimal 2 peserta per room.
- Kamera dan mikrofon dua arah via WebRTC.
- Mute/unmute dan kamera on/off.
- YouTube player tertanam.
- Sinkronisasi video change, play, pause, dan posisi pemutaran dasar.
- Link undangan berisi kode room.
- Layout responsif untuk HP dan desktop.

## Kebutuhan
- Node.js 20 atau lebih baru.
- Browser modern. Kamera/mikrofon memerlukan `localhost` atau HTTPS.
- Koneksi internet untuk Socket.IO dan YouTube IFrame API.

## Menjalankan di laptop/PC
1. Ekstrak ZIP.
2. Buka terminal di folder `nobarin`.
3. Jalankan:
   ```bash
      npm install
         cp .env.example .env
            npm run dev
               ```
               4. Buka `http://localhost:5173`.
               5. Buat room, lalu buka browser kedua/perangkat kedua dan gabung dengan kode room.

               ## Menjalankan dari HP Android
               Cara termudah adalah memakai layanan cloud development seperti Replit atau GitHub Codespaces:
               1. Buat project Node.js baru di layanan tersebut.
               2. Upload/masukkan isi folder project NOBARIN.
               3. Jalankan `npm install`.
               4. Jalankan `npm run dev` dan pastikan port **5173** (frontend) dan **3001** (backend) tersedia/di-forward.
               5. Jika layanan memberi URL publik untuk frontend dan backend yang berbeda, buat variabel `VITE_SERVER_URL` berisi URL backend (contoh `https://backend-kamu.example.com`) sebelum menjalankan/build frontend, dan set `CLIENT_ORIGIN` di server ke URL frontend.
               6. Buka URL frontend publik melalui Chrome Android.
               7. Izinkan akses kamera dan mikrofon saat diminta.

               **Penting:** Jangan menguji dua orang dari satu tab. Gunakan dua perangkat atau dua browser terpisah. Kedua pengguna harus membuka URL publik yang sama.

               ### Alternatif: jalankan di jaringan Wi-Fi lokal
               Bisa untuk uji coba bila HP dan laptop berada di Wi-Fi yang sama:
               1. Jalankan `npm run dev` di laptop.
               2. Cari alamat IP lokal laptop (misalnya `192.168.1.10`).
               3. Buka `http://IP-LAPTOP:5173` dari HP.
               4. Browser bisa menolak kamera/mikrofon karena akses lewat HTTP bukan secure context. Jika demikian, gunakan HTTPS/tunnel publik.

               ## Deployment produksi
               Frontend dan backend harus dapat diakses melalui HTTPS/WSS. Build frontend:
               ```bash
               npm run build
               NODE_ENV=production npm start
               ```
               Server Express akan menyajikan folder `dist` dan Socket.IO dari origin yang sama. Set `CLIENT_ORIGIN` ke origin HTTPS aplikasi.

               ## TURN server untuk koneksi WebRTC
               Kode ini memakai STUN publik untuk percobaan koneksi langsung. STUN saja **tidak menjamin** koneksi berhasil pada semua jaringan, terutama NAT ketat/operator seluler. Untuk reliabilitas, siapkan TURN server (misalnya coturn atau layanan TURN terkelola), lalu isi:
               ```env
               VITE_TURN_URL=turn:turn.domainkamu.com:3478
               VITE_TURN_USERNAME=username
               VITE_TURN_CREDENTIAL=password
               ```
               Variabel `VITE_*` akan tertanam di frontend saat build. Jangan menaruh kredensial TURN permanen/rahasia di aplikasi publik; gunakan kredensial sementara yang dibuat backend pada deployment sungguhan.

               ## Batasan versi starter
               - Room disimpan di memori server; restart server akan menghapus room.
               - Chat room dikirim ke kedua peserta melalui Socket.IO.
               - Sinkronisasi adalah sinkronisasi dasar, bukan frame-perfect; perubahan dari peserta lain dikirim melalui Socket.IO.
               - Video yang pemiliknya menonaktifkan embedding, video privat/terbatas usia, atau konten tertentu mungkin tidak bisa diputar.
               - Audio video YouTube tidak dikirim melalui WebRTC. Tiap peserta memutar YouTube sendiri di perangkat masing-masing; gunakan headset untuk menghindari echo.
               - Aplikasi meminta izin kamera/mikrofon setelah pengguna memilih buat/gabung room.
               - Belum ada autentikasi akun, moderasi, database permanen, atau proteksi abuse/rate-limit. Jangan gunakan untuk data sensitif tanpa hardening.

               ## Troubleshooting
               - **Kamera tidak muncul:** pastikan HTTPS/localhost, izin kamera diberikan, dan tidak ada aplikasi lain yang sedang memakai kamera.
               - **Teman tidak terlihat:** coba refresh kedua sisi; jika masih gagal, konfigurasi TURN.
               - **Tidak bisa gabung:** pastikan kode benar dan room belum berisi dua orang.
               - **YouTube kosong/error:** coba video publik lain yang mengizinkan embedding.
               - **URL undangan:** link bekerja bila aplikasi sudah dipublikasikan pada URL yang sama; pada localhost link hanya berlaku di perangkat itu sendiri.
               