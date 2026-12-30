import { NextResponse, type NextRequest } from "next/server";
import { encode, getToken, type JWT } from "next-auth/jwt";
import { authOptions } from "@/lib/auth-options";
import { SESSION_MAX_AGE_SECONDS } from "@/lib/auth-session-cookie";

const COOKIE_CHUNK_SIZE = 3900;

// getServerSession() trong trang và Route Handlers không ghi được Set-Cookie. Nếu
// để chúng tự xoay refresh token thì trình duyệt vẫn giữ token cũ, và khi web khởi
// động lại (mất bộ nhớ đệm trong RAM) token cũ đó bị coi là dùng lại, phiên bị thu
// hồi. Proxy xoay token trước và gửi cookie mới về ngay trong cùng phản hồi.
export async function proxy(request: NextRequest) {
  const token = await getToken({ req: request });
  if (!token?.refreshToken) return NextResponse.next();
  if (Date.now() < Number(token.accessTokenExpires)) return NextResponse.next();

  const refreshed = (await authOptions.callbacks!.jwt!({
    token,
  } as Parameters<
    NonNullable<NonNullable<typeof authOptions.callbacks>["jwt"]>
  >[0])) as JWT;
  // Refresh lỗi (API đang khởi động lại, phiên bị thu hồi): giữ nguyên cookie để
  // lần sau thử lại, trang vẫn tự xử lý lỗi như trước.
  if (refreshed.error) return NextResponse.next();

  const secure = Boolean(process.env.NEXTAUTH_URL?.startsWith("https://"));
  const name = (secure ? "__Secure-" : "") + "next-auth.session-token";
  const value = await encode({
    token: refreshed,
    secret: process.env.NEXTAUTH_SECRET!,
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  const chunks = new Map<string, string>();
  if (value.length <= COOKIE_CHUNK_SIZE) chunks.set(name, value);
  else
    for (let index = 0; index * COOKIE_CHUNK_SIZE < value.length; index++)
      chunks.set(
        `${name}.${index}`,
        value.slice(index * COOKIE_CHUNK_SIZE, (index + 1) * COOKIE_CHUNK_SIZE),
      );

  const stale = request.cookies
    .getAll()
    .map((cookie) => cookie.name)
    .filter(
      (cookie) =>
        (cookie === name || cookie.startsWith(name + ".")) &&
        !chunks.has(cookie),
    );
  // Trang và API phía sau đọc cookie từ request, nên cập nhật cả hai chiều.
  for (const cookie of stale) request.cookies.delete(cookie);
  for (const [cookie, chunk] of chunks) request.cookies.set(cookie, chunk);
  const response = NextResponse.next({ request: { headers: request.headers } });

  const options = {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure,
  } as const;
  for (const cookie of stale)
    response.cookies.set(cookie, "", { ...options, maxAge: 0 });
  for (const [cookie, chunk] of chunks)
    response.cookies.set(cookie, chunk, {
      ...options,
      // Không chọn "ghi nhớ đăng nhập" thì cookie chỉ sống theo trình duyệt.
      ...(refreshed.remember !== false && {
        expires: new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000),
      }),
    });
  return response;
}

export const config = {
  matcher: [
    {
      // /api/auth do NextAuth tự ghi cookie. Request có body bị bỏ qua vì Next chỉ
      // giữ 10 MB body khi đi qua proxy, sẽ cắt cụt file tải lên.
      source: "/((?!api/auth/|_next/|.*\\.[a-zA-Z0-9]+$).*)",
      missing: [
        { type: "header", key: "content-length" },
        { type: "header", key: "transfer-encoding" },
      ],
    },
  ],
};
