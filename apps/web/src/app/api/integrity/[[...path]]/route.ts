import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth-options";
import { apiCall } from "@/lib/api";
import { getWorkspaceKind } from "@/lib/workspace-access";

type Context = { params: Promise<{ path?: string[] }> };

async function proxy(request: Request, context: Context) {
  const session = await getServerSession(authOptions);
  const token = (session as typeof session & { accessToken?: string })
    ?.accessToken;
  if (!token)
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  const kind = getWorkspaceKind(session?.user);
  if (!["admin", "approver"].includes(kind))
    return NextResponse.json(
      { error: "Không có quyền xem cảnh báo bất thường" },
      { status: 403 },
    );

  const parts = (await context.params).path || [];
  const adminOnlyAction =
    (request.method === "POST" &&
      parts.length === 1 &&
      parts[0] === "telegram-test") ||
    (request.method === "POST" &&
      parts.length === 2 &&
      parts[0] === "certificate-watchdog" &&
      parts[1] === "run");
  if (adminOnlyAction && kind !== "admin")
    return NextResponse.json(
      { error: "Chỉ Quản trị viên hệ thống được thực hiện thao tác này" },
      { status: 403 },
    );

  const validPath =
    (request.method === "GET" &&
      parts.length === 1 &&
      (parts[0] === "anomalies" ||
        parts[0] === "system-health" ||
        parts[0] === "certificate-watchdog")) ||
    (request.method === "GET" &&
      parts.length === 3 &&
      parts[0] === "diplomas" &&
      /^[0-9a-f-]{36}$/i.test(parts[1]) &&
      (parts[2] === "risk" ||
        parts[2] === "evidence" ||
        parts[2] === "diff")) ||
    (request.method === "POST" &&
      parts.length === 1 &&
      (parts[0] === "anomaly-scan" ||
        parts[0] === "check" ||
        parts[0] === "telegram-test")) ||
    (request.method === "POST" &&
      parts.length === 2 &&
      parts[0] === "certificate-watchdog" &&
      parts[1] === "run") ||
    (request.method === "POST" &&
      parts.length === 2 &&
      parts[0] === "anomalies" &&
      parts[1] === "bulk-resolve") ||
    (request.method === "POST" &&
      parts.length === 3 &&
      parts[0] === "anomalies" &&
      /^[0-9a-f-]{36}$/i.test(parts[1]) &&
      ["resolve", "reopen"].includes(parts[2]));
  if (!validPath)
    return NextResponse.json(
      { error: "Đường dẫn không hợp lệ" },
      { status: 400 },
    );

  try {
    const result = await apiCall(
      "/integrity/" +
        parts.map(encodeURIComponent).join("/") +
        new URL(request.url).search,
      request.method as "GET" | "POST",
      request.method === "POST"
        ? await request.json().catch(() => undefined)
        : undefined,
      token,
    );
    return NextResponse.json(result, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    const failure = error as Error & { status?: number };
    return NextResponse.json(
      { error: failure.message || "Không tải được cảnh báo" },
      { status: failure.status || 500 },
    );
  }
}

export const GET = proxy;
export const POST = proxy;
