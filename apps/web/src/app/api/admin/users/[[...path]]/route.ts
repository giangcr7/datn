import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth-options";
import { apiCall } from "@/lib/api";
import { getWorkspaceKind, type WorkspaceUser } from "@/lib/workspace-access";

type Context = { params: Promise<{ path?: string[] }> };
const UUID_RE = /^[0-9a-f-]{36}$/i;

function resolveBackendEndpoint(
  method: string,
  parts: string[],
): string | null {
  if (parts.length === 0 && (method === "GET" || method === "POST")) {
    return "/auth/users";
  }
  if (
    parts.length === 1 &&
    parts[0] === "institution" &&
    (method === "GET" || method === "PATCH")
  ) {
    return "/auth/admin/institution";
  }
  if (parts.length === 2 && UUID_RE.test(parts[0])) {
    const [id, action] = parts;
    if (method === "PATCH" && (action === "status" || action === "permission")) {
      return `/auth/users/${encodeURIComponent(id)}/${action}`;
    }
    if (
      method === "POST" &&
      (action === "reset-password" || action === "force-logout")
    ) {
      return `/auth/users/${encodeURIComponent(id)}/${action}`;
    }
    if (method === "GET" && action === "sessions") {
      return `/auth/users/${encodeURIComponent(id)}/sessions`;
    }
    if (method === "GET" && action === "audit") {
      return `/audit/user/${encodeURIComponent(id)}`;
    }
  }
  if (
    method === "DELETE" &&
    parts.length === 3 &&
    UUID_RE.test(parts[0]) &&
    parts[1] === "sessions" &&
    UUID_RE.test(parts[2])
  ) {
    return `/auth/users/${encodeURIComponent(parts[0])}/sessions/${encodeURIComponent(parts[2])}`;
  }
  return null;
}

async function proxy(request: Request, context: Context) {
  const session = await getServerSession(authOptions);
  const token = (session as typeof session & { accessToken?: string })
    ?.accessToken;
  if (!token) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  if (getWorkspaceKind(session?.user as WorkspaceUser) !== "admin") {
    return NextResponse.json(
      { error: "Chỉ Quản trị viên hệ thống được thực hiện thao tác này" },
      { status: 403 },
    );
  }

  const parts = (await context.params).path || [];
  const backendPath = resolveBackendEndpoint(request.method, parts);
  if (!backendPath) {
    return NextResponse.json(
      { error: "Đường dẫn quản trị tài khoản không hợp lệ" },
      { status: 400 },
    );
  }

  let body: unknown = undefined;
  if (request.method === "POST" || request.method === "PATCH") {
    body = await request.json().catch(() => undefined);
  }

  try {
    const result = await apiCall(
      backendPath,
      request.method as "GET" | "POST" | "PATCH" | "DELETE",
      body,
      token,
    );
    return NextResponse.json(result);
  } catch (error) {
    const failure = error as Error & { status?: number };
    return NextResponse.json(
      { error: failure.message || "Không thể xử lý yêu cầu quản trị" },
      { status: failure.status || 500 },
    );
  }
}

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
