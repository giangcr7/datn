import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { tsImport } from "tsx/esm/api";

const {
  readRememberedEmail,
  saveRememberedEmail,
  clearRememberedEmail,
  purgeStoredPasswords,
} = await tsImport("../apps/web/src/lib/remember-login.ts", import.meta.url);

const values = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  },
};

assert.equal(readRememberedEmail("student"), null);
saveRememberedEmail("student", " student@example.test ");
saveRememberedEmail("university", "staff@example.test");
assert.equal(readRememberedEmail("student"), "student@example.test");
assert.equal(readRememberedEmail("university"), "staff@example.test");
assert.equal(readRememberedEmail("admin"), null);
clearRememberedEmail("student");
assert.equal(readRememberedEmail("student"), null);
assert.equal(readRememberedEmail("university"), "staff@example.test");
assert.deepEqual(
  [...values.keys()],
  ["diplomachain.remembered-email.university"],
);

// Passwords written by older builds must disappear without losing the email.
const legacy = "diplomachain.remembered-login.";
values.set(
  legacy + "admin",
  JSON.stringify({ email: "admin@example.test", password: "old-password" }),
);
values.set(
  legacy + "university",
  JSON.stringify({ email: "older@example.test", password: "old-password" }),
);
values.set(legacy + "student", "not json");
purgeStoredPasswords();
assert.equal(readRememberedEmail("admin"), "admin@example.test");
assert.equal(readRememberedEmail("university"), "staff@example.test");
assert.equal(readRememberedEmail("student"), null);
assert.ok(![...values.keys()].some((key) => key.startsWith(legacy)));
assert.ok(![...values.values()].some((value) => /password/i.test(value)));
const loginPage = await readFile(
  new URL(
    "../apps/web/src/app/(public)/login/LoginRolePage.tsx",
    import.meta.url,
  ),
  "utf8",
);
assert.ok(!/(?:save|set)\w*\([^)]*values\.password/.test(loginPage));

globalThis.window = {
  get localStorage() {
    throw new Error("Storage unavailable");
  },
};
assert.equal(readRememberedEmail("student"), null);
assert.doesNotThrow(purgeStoredPasswords);
assert.doesNotThrow(() =>
  saveRememberedEmail("student", "student@example.test"),
);
assert.doesNotThrow(() => clearRememberedEmail("student"));
delete globalThis.window;
assert.equal(readRememberedEmail("student"), null);
assert.doesNotThrow(() =>
  saveRememberedEmail("student", "student@example.test"),
);
assert.doesNotThrow(() => clearRememberedEmail("student"));
console.log("Remembered email checks passed.");
