import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { SESSION_MAX_AGE_SECONDS } from "@/lib/auth-session-cookie";
import {
  forwardedClientHeaders,
  forwardedDeviceHeaders,
  requestClientHeaders,
  requestDeviceHeaders,
} from "@/lib/client-ip";

const API_URL =
  process.env.API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:3001/api";

// Access token backend cấp có hạn 15 phút — trừ hao 30s để tránh trường hợp
// vừa hết hạn ngay lúc dùng do lệch giờ nhẹ giữa client/server.
const ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000 - 30 * 1000;
const ROTATED_CACHE_RETENTION_MS = 2 * 60 * 60 * 1000;

type CachedRotatedSession = {
  accessToken: string;
  refreshToken: string;
  accessTokenExpires: number;
  role: unknown;
  org: unknown;
  campusId: unknown;
  campusName: unknown;
  isHeadquarters: unknown;
  canApproveDiplomas: unknown;
  mustChangePassword: unknown;
  cachedAt: number;
};

// Trong Next.js App Router, getServerSession() ở Route Handlers (/api/inbox,
// /api/inbox/stream, /api/change-requests...) không tự ghi lại Set-Cookie về
// trình duyệt, và nhiều request song song (SSE + fetch) có thể cùng mang một
// refreshToken cũ khi accessToken vừa hết hạn 15 phút. Bộ nhớ đệm in-flight +
// chuỗi token đã xoay vòng giúp ngăn gửi trùng refreshToken cũ làm kích hoạt
// cơ chế chống dùng lại (reuse detection) gây văng phiên oan.
//
// Next.js đóng gói trang (RSC) và Route Handlers thành hai bản module riêng, nên
// biến cấp module không dùng chung được giữa hai bên. Phải đặt trên globalThis để
// trang và API cùng thấy token mà bên kia vừa xoay.
const refreshStore = globalThis as typeof globalThis & {
  __authInFlightRefreshes?: Map<string, Promise<any>>;
  __authRotatedRefreshCache?: Map<string, CachedRotatedSession>;
};
const inFlightRefreshes = (refreshStore.__authInFlightRefreshes ??= new Map());
const rotatedRefreshCache = (refreshStore.__authRotatedRefreshCache ??=
  new Map());

function pruneRotatedCache() {
  const now = Date.now();
  for (const [oldRt, entry] of rotatedRefreshCache) {
    if (now - entry.cachedAt > ROTATED_CACHE_RETENTION_MS) {
      rotatedRefreshCache.delete(oldRt);
    }
  }
}

function resolveLatestRotated(initialRefreshToken: string): {
  effectiveRefreshToken: string;
  freshEntry: CachedRotatedSession | null;
} {
  let current = initialRefreshToken;
  let latestEntry: CachedRotatedSession | null = null;
  const visited = new Set<string>();
  while (rotatedRefreshCache.has(current) && !visited.has(current)) {
    visited.add(current);
    const next = rotatedRefreshCache.get(current)!;
    latestEntry = next;
    // Cookie cũ vẫn đang được dùng: giữ chuỗi này, không để bị dọn sau 2 giờ.
    next.cachedAt = Date.now();
    current = next.refreshToken;
  }
  if (latestEntry && Date.now() < latestEntry.accessTokenExpires) {
    return { effectiveRefreshToken: current, freshEntry: latestEntry };
  }
  return { effectiveRefreshToken: current, freshEntry: null };
}

async function refreshAccessToken(token: any) {
  const incomingRt =
    typeof token?.refreshToken === "string" ? token.refreshToken : "";
  if (!incomingRt) {
    return { ...token, error: "RefreshAccessTokenError" };
  }

  pruneRotatedCache();
  const { effectiveRefreshToken, freshEntry } =
    resolveLatestRotated(incomingRt);
  if (freshEntry) {
    return {
      ...token,
      accessToken: freshEntry.accessToken,
      refreshToken: freshEntry.refreshToken,
      role: freshEntry.role,
      org: freshEntry.org,
      campusId: freshEntry.campusId,
      campusName: freshEntry.campusName,
      isHeadquarters: freshEntry.isHeadquarters,
      canApproveDiplomas: freshEntry.canApproveDiplomas,
      mustChangePassword: freshEntry.mustChangePassword,
      accessTokenExpires: freshEntry.accessTokenExpires,
      error: undefined,
    };
  }

  const existingPromise = inFlightRefreshes.get(effectiveRefreshToken);
  if (existingPromise) {
    const shared = await existingPromise;
    return shared.error
      ? { ...token, error: shared.error }
      : { ...token, ...shared, error: undefined };
  }

  const refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(await requestClientHeaders()),
          ...(await requestDeviceHeaders()),
        },
        body: JSON.stringify({ refreshToken: effectiveRefreshToken }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Refresh thất bại");

      const nextExpires = Date.now() + ACCESS_TOKEN_TTL_MS;
      const entry: CachedRotatedSession = {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        accessTokenExpires: nextExpires,
        role: data.user.role,
        org: data.user.org,
        campusId: data.user.campusId,
        campusName: data.user.campusName,
        isHeadquarters: data.user.isHeadquarters,
        canApproveDiplomas: data.user.canApproveDiplomas,
        mustChangePassword: data.user.mustChangePassword,
        cachedAt: Date.now(),
      };
      rotatedRefreshCache.set(effectiveRefreshToken, entry);

      return {
        accessToken: entry.accessToken,
        refreshToken: entry.refreshToken,
        role: entry.role,
        org: entry.org,
        campusId: entry.campusId,
        campusName: entry.campusName,
        isHeadquarters: entry.isHeadquarters,
        canApproveDiplomas: entry.canApproveDiplomas,
        mustChangePassword: entry.mustChangePassword,
        accessTokenExpires: entry.accessTokenExpires,
        error: undefined,
      };
    } catch {
      return { error: "RefreshAccessTokenError" };
    } finally {
      inFlightRefreshes.delete(effectiveRefreshToken);
    }
  })();

  inFlightRefreshes.set(effectiveRefreshToken, refreshPromise);
  const outcome = await refreshPromise;
  if (outcome.error) {
    return { ...token, error: outcome.error };
  }
  return { ...token, ...outcome, error: undefined };
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "text" },
        password: { label: "Password", type: "password" },
        role: { label: "Role", type: "text" },
        remember: { label: "Remember me", type: "text" },
      },
      async authorize(credentials, request) {
        if (
          !credentials?.email ||
          !credentials?.password ||
          !credentials?.role
        ) {
          throw new Error("Vui lòng nhập đầy đủ thông tin!");
        }

        const res = await fetch(`${API_URL}/auth/login`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...forwardedClientHeaders(request.headers || {}),
            ...forwardedDeviceHeaders(request.headers || {}),
          },
          body: JSON.stringify({
            email: credentials.email,
            password: credentials.password,
            role: credentials.role,
          }),
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.message || "Đăng nhập thất bại!");

        return {
          id: data.user.id,
          name: data.user.name,
          email: data.user.email,
          role: data.user.role,
          org: data.user.org,
          campusId: data.user.campusId,
          campusName: data.user.campusName,
          isHeadquarters: data.user.isHeadquarters,
          canApproveDiplomas: data.user.canApproveDiplomas,
          mssv: data.user.mssv,
          mustChangePassword: data.user.mustChangePassword,
          accessToken: data.access_token,
          refreshToken: data.refresh_token,
          remember: credentials.remember === "true",
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      // Lần đăng nhập đầu tiên — lưu token từ backend
      if (user) {
        token.id = (user as any).id;
        token.role = (user as any).role;
        token.org = (user as any).org;
        token.campusId = (user as any).campusId;
        token.campusName = (user as any).campusName;
        token.isHeadquarters = (user as any).isHeadquarters;
        token.canApproveDiplomas = (user as any).canApproveDiplomas;
        token.mssv = (user as any).mssv;
        token.mustChangePassword = (user as any).mustChangePassword;
        token.remember = "remember" in user && user.remember === true;
        (token as any).accessToken = (user as any).accessToken;
        (token as any).refreshToken = (user as any).refreshToken;
        (token as any).accessTokenExpires = Date.now() + ACCESS_TOKEN_TTL_MS;
        return token;
      }

      // Access token còn hạn — dùng lại, không gọi refresh thừa
      if (Date.now() < (token as any).accessTokenExpires) {
        return token;
      }

      // Hết hạn — tự động refresh
      return refreshAccessToken(token);
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).id = token.id;
        (session.user as any).role = token.role;
        (session.user as any).org = token.org;
        (session.user as any).campusId = token.campusId;
        (session.user as any).campusName = token.campusName;
        (session.user as any).isHeadquarters = token.isHeadquarters;
        (session.user as any).canApproveDiplomas = token.canApproveDiplomas;
        (session.user as any).mssv = token.mssv;
        (session.user as any).mustChangePassword = token.mustChangePassword;
        (session as any).accessToken = (token as any).accessToken;
        // Client theo dõi field này — nếu có giá trị nghĩa là refresh đã thất bại,
        // phải signOut() và bắt đăng nhập lại.
        (session as any).error = (token as any).error;
      }
      return session;
    },
  },
  events: {
    // Khi user bấm logout — báo cho backend thu hồi refresh token trong DB,
    // không chỉ xoá cookie session phía client.
    async signOut({ token }) {
      const initialRt = (token as any)?.refreshToken;
      if (typeof initialRt === "string" && initialRt) {
        let latestRt = initialRt;
        const visited = new Set<string>();
        while (rotatedRefreshCache.has(latestRt) && !visited.has(latestRt)) {
          visited.add(latestRt);
          const next = rotatedRefreshCache.get(latestRt)!;
          rotatedRefreshCache.delete(latestRt);
          latestRt = next.refreshToken;
        }
        try {
          await fetch(`${API_URL}/auth/logout`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ refreshToken: latestRt }),
          });
        } catch {
          // Không chặn signOut phía client dù revoke phía server thất bại
        }
      }
    },
  },
  pages: { signIn: "/login" },
  session: { strategy: "jwt", maxAge: SESSION_MAX_AGE_SECONDS },
  jwt: { maxAge: SESSION_MAX_AGE_SECONDS },
  secret: process.env.NEXTAUTH_SECRET,
};
