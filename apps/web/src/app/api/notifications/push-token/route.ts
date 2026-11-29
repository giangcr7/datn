import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth-options";
import { apiCall } from "@/lib/api";

async function proxy(request: Request) {
  const session = await getServerSession(authOptions);
  const token = (session as typeof session & { accessToken?: string })
    ?.accessToken;
  if (!token)
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  try {
    const data = await apiCall(
      "/notifications/push-token",
      request.method as "POST" | "DELETE",
      await request.json(),
      token,
    );
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const failure = error as Error & { status?: number };
    return NextResponse.json(
      { error: failure.message },
      { status: failure.status || 500 },
    );
  }
}

export const POST = proxy;
export const DELETE = proxy;
