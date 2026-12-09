import { redirect } from "next/navigation";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const type = (await searchParams).type;
  redirect(type === "university" || type === "admin" || type === "student" ? `/login/${type}` : "/login/student");
}
