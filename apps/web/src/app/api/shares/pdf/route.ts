import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = (searchParams.get("token") || "").trim();
  const inline = searchParams.get("inline") === "1" ? "1" : "0";

  if (!token || token.length < 16) {
    return NextResponse.json(
      { success: false, error: "Mã liên kết chia sẻ không hợp lệ" },
      { status: 400 },
    );
  }

  const apiUrl =
    process.env.API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://localhost:3001/api";

  try {
    const upstream = await fetch(
      `${apiUrl}/shares/pdf?token=${encodeURIComponent(token)}&inline=${inline}`,
      {
        cache: "no-store",
        signal: AbortSignal.timeout(60000),
      },
    );

    if (!upstream.ok) {
      let errMsg = "Không tải được tệp PDF văn bằng từ liên kết chia sẻ";
      try {
        const errData = await upstream.json();
        errMsg = errData.message || errData.error || errMsg;
      } catch {
        // Ignore parse error
      }
      return NextResponse.json(
        { success: false, error: errMsg },
        { status: upstream.status || 410 },
      );
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type":
          upstream.headers.get("content-type") || "application/pdf",
        "Content-Disposition":
          upstream.headers.get("content-disposition") ||
          'inline; filename="VanBang_signed.pdf"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { success: false, error: "Không kết nối được dịch vụ PDF văn bằng" },
      { status: 502 },
    );
  }
}
