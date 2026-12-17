import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth-options";
import { getWorkspaceKind, type WorkspaceUser } from "@/lib/workspace-access";

export async function GET(request: Request) {
  const session = (await getServerSession(authOptions)) as {
    accessToken?: string;
    user?: WorkspaceUser;
  } | null;
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
  if (!session?.accessToken) {
    return NextResponse.json(
      { error: "Chưa đăng nhập" },
      { status: 401, headers },
    );
  }
  if (!["admin", "approver"].includes(getWorkspaceKind(session.user))) {
    return NextResponse.json(
      { error: "Không có quyền xuất nhật ký hoạt động" },
      { status: 403, headers },
    );
  }
  try {
    const apiUrl =
      process.env.API_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      "http://localhost:3001/api";
    const upstream = await fetch(
      apiUrl + "/audit/export" + new URL(request.url).search,
      {
        headers: { Authorization: "Bearer " + session.accessToken },
        cache: "no-store",
        signal: AbortSignal.timeout(60000),
      },
    );
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        ...headers,
        "Content-Type":
          upstream.headers.get("content-type") || "text/csv; charset=utf-8",
        ...(upstream.headers.get("content-disposition")
          ? {
              "Content-Disposition": upstream.headers.get(
                "content-disposition",
              )!,
            }
          : {}),
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể xuất nhật ký kiểm toán",
      },
      { status: 500, headers },
    );
  }
}
