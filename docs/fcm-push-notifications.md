# Thông báo đẩy FCM

DiplomaChain dùng Firebase Cloud Messaging để hiển thị thông báo khi người dùng đang mở trang hoặc đã đóng tab. Inbox và email vẫn được ghi/gửi theo luồng hiện tại.

## Cấu hình Firebase

1. Tạo Firebase project, thêm một Web App và bật Cloud Messaging.
2. Trong Cloud Messaging, tạo Web Push certificate và lấy VAPID key.
3. Tạo service account cho Firebase Admin SDK, tải JSON key về máy chạy API. Không đưa file key vào Git.
4. Điền các biến sau vào `apps/api/.env`:

```dotenv
FCM_ENABLED=true
FIREBASE_PROJECT_ID=your-project-id
FIREBASE_CLIENT_EMAIL=firebase-adminsdk-xxxxx@your-project-id.iam.gserviceaccount.com
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
```

Có thể dùng `FIREBASE_SERVICE_ACCOUNT_JSON` thay cho ba biến credential ở trên. API chấp nhận chuỗi JSON và tự đổi `\\n` thành xuống dòng.

5. Điền cấu hình Web App và VAPID key vào `apps/web/.env.local`:

```dotenv
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your-project-id.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your-project-id
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=your-project-id.firebasestorage.app
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...
NEXT_PUBLIC_FIREBASE_VAPID_KEY=...
```

6. Chạy migration và khởi động lại API/web:

```powershell
npm run db:migrate -w api
.\run.ps1 -Rebuild
```

Sau khi đăng nhập, mở chuông thông báo và bấm **Bật thông báo trình duyệt**. Trình duyệt sẽ xin quyền, đăng ký token FCM theo tài khoản và tạo service worker tại `/firebase-messaging-sw.js`.

## Sự kiện được gửi

- Fabric `COMMITTED` cho sự kiện `ISSUE`: push cho các thiết bị FCM của sinh viên.
- Anchor quá 15 phút: cảnh báo trong inbox; khi có kênh FCM, cảnh báo vận hành được push cho quản trị viên/cán bộ đại học.
- Blockchain thất bại lần đầu hoặc hết retry: push cho quản trị viên/cán bộ đại học.

Token bị Firebase báo không còn hợp lệ sẽ tự vô hiệu hóa. Gửi push thành công/thất bại và số lần retry được ghi trong `audit_logs`.
