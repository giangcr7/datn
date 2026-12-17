import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth-options";
import { apiCall } from "@/lib/api";
import { getWorkspaceKind } from "@/lib/workspace-access";

async function proxy(
  request: Request,
  context: { params: Promise<{ path?: string[] }> },
) {
  const session = await getServerSession(authOptions);
  const token = (session as typeof session & { accessToken?: string })
    ?.accessToken;
  if (!token)
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  const kind = getWorkspaceKind(session?.user);
  if (!["student", "approver"].includes(kind))
    return NextResponse.json(
      { error: "Không có quyền xử lý yêu cầu" },
      { status: 403 },
    );
  const expectedActor = request.headers.get("x-workdesk-actor");
  if (expectedActor && expectedActor !== kind) {
    return NextResponse.json(
      {
        error:
          expectedActor === "student"
            ? "Trình duyệt đang đăng nhập sang tài khoản Nhà trường ở tab khác. Vui lòng đăng nhập lại tài khoản Sinh viên (hoặc mở Sinh viên ở cửa sổ ẩn danh riêng) để thực hiện."
            : "Trình duyệt đang đăng nhập sang tài khoản Sinh viên ở tab khác. Vui lòng đăng nhập lại tài khoản Nhà trường.",
      },
      { status: 409 },
    );
  }
  const parts = (await context.params).path || [];
  const isAttachmentGet =
    request.method === "GET" &&
    parts.length === 3 &&
    /^[0-9a-f-]{36}$/i.test(parts[0]) &&
    parts[1] === "attachments" &&
    /^[0-9a-f-]{36}$/i.test(parts[2]);

  if (isAttachmentGet) {
    const apiUrl =
      process.env.API_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      "http://localhost:3001/api";
    try {
      const upstream = await fetch(
        `${apiUrl}/change-requests/${parts.join("/")}${new URL(request.url).search}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          signal: AbortSignal.timeout(30000),
        },
      );
      if (!upstream.ok) {
        const errBody = await upstream.json().catch(() => ({}));
        return NextResponse.json(
          {
            error:
              errBody.message ||
              errBody.error ||
              "Không tải được tệp minh chứng",
          },
          { status: upstream.status },
        );
      }
      return new Response(upstream.body, {
        status: 200,
        headers: {
          "Content-Type":
            upstream.headers.get("content-type") || "application/octet-stream",
          "Content-Disposition":
            upstream.headers.get("content-disposition") || "inline",
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch {
      return NextResponse.json(
        { error: "Không tải được tệp minh chứng" },
        { status: 502 },
      );
    }
  }

  const valid =
    request.method === "GET"
      ? parts.length === 0 ||
        (parts.length === 1 && parts[0] === "eligible" && kind === "student") ||
        (parts.length === 1 && /^[0-9a-f-]{36}$/i.test(parts[0]))
      : (parts.length === 0 && kind === "student") ||
        (parts.length === 2 &&
          /^[0-9a-f-]{36}$/i.test(parts[0]) &&
          parts[1] === "action");
  if (!valid)
    return NextResponse.json(
      { error: "Đường dẫn không hợp lệ" },
      { status: 400 },
    );
  try {
    const result = await apiCall(
      "/change-requests" +
        (parts.length ? "/" + parts.join("/") : "") +
        new URL(request.url).search,
      request.method as "GET" | "POST",
      request.method === "POST" ? await request.json() : undefined,
      token,
    );
    return NextResponse.json(result, {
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
