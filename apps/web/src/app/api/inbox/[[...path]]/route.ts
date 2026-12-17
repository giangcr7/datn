import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth-options";
import { apiCall } from "@/lib/api";
import { getWorkspaceKind } from "@/lib/workspace-access";

export const dynamic = "force-dynamic";

async function proxy(
  request: Request,
  context: { params: Promise<{ path?: string[] }> },
) {
  const session = await getServerSession(authOptions);
  const token = (session as typeof session & { accessToken?: string })
    ?.accessToken;
  if (!token)
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  if (
    !["admin", "approver", "student"].includes(getWorkspaceKind(session?.user))
  )
    return NextResponse.json(
      { error: "Không có quyền xem thông báo" },
      { status: 403 },
    );
  const parts = (await context.params).path || [];

  if (request.method === "GET" && parts.length === 1 && parts[0] === "stream") {
    const apiUrl =
      process.env.API_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      "http://localhost:3001/api";
    try {
      const upstream = await fetch(`${apiUrl}/inbox/stream`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "text/event-stream",
        },
        cache: "no-store",
        signal: request.signal,
      });
      if (!upstream.ok || !upstream.body) {
        return NextResponse.json(
          { error: "Không mở được luồng thông báo thời gian thực" },
          { status: upstream.status || 502 },
        );
      }
      return new Response(upstream.body, {
        status: 200,
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "private, no-cache, no-store, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        },
      });
    } catch {
      return NextResponse.json(
        { error: "Luồng thông báo tạm ngắt kết nối" },
        { status: 502 },
      );
    }
  }

  if (
    !(
      (request.method === "GET" && parts.length === 0) ||
      (request.method === "POST" &&
        parts.length === 1 &&
        ["read", "read-all"].includes(parts[0]))
    )
  )
    return NextResponse.json(
      { error: "Đường dẫn không hợp lệ" },
      { status: 400 },
    );
  try {
    const subPath = parts.length ? `/${parts[0]}` : "";
    const hasJsonBody = request.method === "POST" && parts[0] === "read";
    const data = await apiCall(
      "/inbox" + subPath,
      request.method as "GET" | "POST",
      hasJsonBody ? await request.json() : undefined,
      token,
    );
    return NextResponse.json(data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    const failure = error as Error & { status?: number };
    return NextResponse.json(
      { error: failure.message },
      { status: failure.status || 500 },
    );
  }
}
export const GET = proxy;
export const POST = proxy;
