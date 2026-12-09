export type LoginRole = "student" | "university" | "admin";

const storagePrefix = "diplomachain.remembered-login.";
type RememberedLogin = { email: string; password: string };
function read(role: LoginRole): RememberedLogin | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(storagePrefix + role) || "null") as Partial<RememberedLogin> | null;
    return value && typeof value.email === "string" && typeof value.password === "string" ? value as RememberedLogin : null;
  } catch { return null; }
}

export function readRememberedEmail(role: LoginRole): string | null {
  return read(role)?.email || null;
}

export function readRememberedLogin(role: LoginRole): RememberedLogin | null { return read(role); }

export function saveRememberedLogin(role: LoginRole, email: string, password: string): void {
  try { window.localStorage.setItem(storagePrefix + role, JSON.stringify({ email: email.trim(), password })); } catch { return; }
}

export function saveRememberedEmail(role: LoginRole, email: string): void {
  try {
    window.localStorage.setItem(storagePrefix + role, JSON.stringify({ email: email.trim(), password: "" }));
  } catch {
    return;
  }
}

export function clearRememberedEmail(role: LoginRole): void {
  try {
    window.localStorage.removeItem(storagePrefix + role);
  } catch {
    return;
  }
}
