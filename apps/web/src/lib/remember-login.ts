export type LoginRole = "student" | "university" | "admin";

const storagePrefix = "diplomachain.remembered-email.";
// Older builds stored { email, password } in clear text under this prefix.
const legacyPrefix = "diplomachain.remembered-login.";
const loginRoles: LoginRole[] = ["student", "university", "admin"];

export function readRememberedEmail(role: LoginRole): string | null {
  try {
    return window.localStorage.getItem(storagePrefix + role);
  } catch {
    return null;
  }
}

export function saveRememberedEmail(role: LoginRole, email: string): void {
  try {
    window.localStorage.setItem(storagePrefix + role, email.trim());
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

/** Removes passwords saved by older builds and keeps only the email. */
export function purgeStoredPasswords(): void {
  for (const role of loginRoles) {
    try {
      const legacy = window.localStorage.getItem(legacyPrefix + role);
      if (legacy === null) continue;
      window.localStorage.removeItem(legacyPrefix + role);
      const email = (JSON.parse(legacy) as { email?: unknown } | null)?.email;
      if (typeof email === "string" && email && !readRememberedEmail(role))
        saveRememberedEmail(role, email);
    } catch {
      continue;
    }
  }
}
