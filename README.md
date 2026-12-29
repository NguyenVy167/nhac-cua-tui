# Nhạc Của Tôi

Web nghe nhạc cá nhân: Supabase (đăng nhập, cơ sở dữ liệu, lưu file) + Render Static Site.

## Chức năng
- Đăng ký, đăng nhập, quên mật khẩu; mỗi người chỉ thấy nhạc của mình
- Tải nhiều file (mp3, m4a, aac, flac, wav, ogg, opus), kéo thả, tối đa 50MB/file
- Phát, tua, âm lượng, tốc độ, trộn bài, lặp, hàng đợi, hẹn giờ tắt
- Tìm kiếm, sắp xếp, yêu thích, nghe gần đây, nghe nhiều, playlist
- Sửa thông tin, ảnh bìa, tải về, xóa
- Cài lên điện thoại như ứng dụng, điều khiển từ màn hình khóa

Chưa có: nghe khi mất mạng, lời bài hát, chia sẻ cho người khác.

## Bước 1: Cài công cụ
Cài Node.js bản LTS (https://nodejs.org) và Git (https://git-scm.com). Tạo tài khoản GitHub, Supabase, Render.

## Bước 2: Tạo đám mây trên Supabase
1. https://supabase.com > New project (gói Free). Chọn khu vực Singapore cho gần Việt Nam.
2. Mở SQL Editor, dán toàn bộ file `supabase.sql`, bấm Run.
3. Lấy 2 giá trị:
   - Project URL (nút Connect), dạng `https://xxxx.supabase.co`
   - Settings > API Keys > Publishable key, dạng `sb_publishable_...`

TUYỆT ĐỐI không dùng secret key / service_role cho web này.

## Bước 3: Chạy thử trên máy
Mở terminal trong thư mục dự án.

Windows (PowerShell):

    $env:SUPABASE_URL="https://xxxx.supabase.co"
    $env:SUPABASE_KEY="sb_publishable_..."
    npm run build
    npm start

macOS / Linux:

    SUPABASE_URL="https://xxxx.supabase.co" SUPABASE_KEY="sb_publishable_..." npm run build
    npm start

Mở địa chỉ hiện ra (thường là http://localhost:3000).

## Bước 4: Đẩy code lên GitHub
Trên GitHub bấm New repository, đặt tên `nhac-cua-toi`, KHÔNG tích thêm README. Rồi chạy:

    git init
    git add .
    git commit -m "Phien ban dau"
    git branch -M main
    git remote add origin https://github.com/TEN_CUA_BAN/nhac-cua-toi.git
    git push -u origin main

Lần đầu dùng Git, nếu bị hỏi danh tính:

    git config --global user.name "Ten cua ban"
    git config --global user.email "email@cua.ban"

## Bước 5: Đưa lên Render
1. https://dashboard.render.com > New > Static Site > nối GitHub > chọn repo.
2. Build Command: `npm run build`
3. Publish Directory: `public`
4. Environment Variables: thêm `SUPABASE_URL` và `SUPABASE_KEY`.
5. Bấm Deploy. Xong sẽ có địa chỉ dạng `https://ten-app.onrender.com`.

(Cách khác: New > Blueprint, Render tự đọc `render.yaml`.)

## Bước 6: Khai báo địa chỉ web cho Supabase (bắt buộc)
Supabase > Authentication > URL Configuration:
- Site URL: `https://ten-app.onrender.com`
- Redirect URLs: thêm địa chỉ trên và `http://localhost:3000`

Thiếu bước này, link trong email xác nhận sẽ dẫn sai chỗ.

## Bước 7: Dùng
Tạo tài khoản, xác nhận email, đăng nhập, tải nhạc. Đặt tên file `Ca sĩ - Tên bài.mp3` để tự tách thông tin.
Trên điện thoại: Android (Chrome) > menu > Cài đặt ứng dụng; iPhone (Safari) > Chia sẻ > Thêm vào MH chính.

Dùng một mình? Sau khi tạo tài khoản, tắt Authentication > Sign In / Providers > "Allow new users to sign up"
để người lạ không đăng ký và dùng hết dung lượng của bạn.

## Sửa code sau này

    git add .
    git commit -m "Cap nhat"
    git push

Render tự triển khai lại.

## Giới hạn gói miễn phí (kiểm tra ngày 29/12/2026)
- Supabase: 1GB file (khoảng 250 bài 4MB), 500MB database, 5GB băng thông/tháng.
- Supabase tạm dừng dự án sau 1 tuần không hoạt động: vào dashboard bấm khôi phục.
- Vượt dung lượng có thể bị khóa cả truy cập file, nên xóa bớt trước khi đầy.
- Render Static Site: miễn phí, không ngủ; có hạn mức băng thông và phút build.

## Lỗi thường gặp
- "Thiếu cấu hình" / build lỗi: chưa đặt biến môi trường; đặt xong chọn Manual Deploy.
- "relation ... does not exist" hoặc "Could not find the table": chưa chạy `supabase.sql`.
- Không nhận được email: xem thư rác; email mặc định của Supabase bị giới hạn số lượng và người nhận.
  Cách nhanh cho dùng cá nhân: Authentication > Users > Add user (tích Auto Confirm).

Chỉ tải lên nhạc bạn có quyền sử dụng.
