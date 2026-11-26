import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth-options";
import { apiCall } from "@/lib/api";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = (await getServerSession(authOptions)) as any;
    if (!session?.accessToken)
      return NextResponse.json(
        { success: false, error: "Chưa đăng nhập" },
        { status: 401 },
      );
    const { id } = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(id))
      return NextResponse.json(
        { success: false, error: "Mã liên kết không hợp lệ" },
        { status: 400 },
      );
    const data = await apiCall(
      `/shares/${encodeURIComponent(id)}/revoke`,
      "POST",
      {},
      session.accessToken,
    );
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Không thu hồi được liên kết chia sẻ",
      },
      { status: error.status || 500 },
    );
  }
}
