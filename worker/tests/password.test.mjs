import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { hashPassword, verifyPassword } from "../src/utils/password.mjs";

// Node's test runtime is used only for local tests. Cloudflare Workers already
// provide the Web Crypto API globally.
globalThis.crypto ??= webcrypto;

test("hashPassword creates a salted PBKDF2-SHA-256 hash", async () => {
  const firstHash = await hashPassword("correct horse battery staple");
  const secondHash = await hashPassword("correct horse battery staple");

  assert.notEqual(firstHash, secondHash, "each password hash should use a new salt");

  const [version, algorithm, iterations, salt, derivedHash] = firstHash.split("$");
  assert.equal(version, "pbkdf2");
  assert.equal(algorithm, "SHA-256");
  assert.equal(iterations, "600000");
  assert.match(salt, /^[A-Za-z0-9_-]+$/);
  assert.match(derivedHash, /^[A-Za-z0-9_-]+$/);
});

test("verifyPassword accepts the correct password", async () => {
  const hash = await hashPassword("a-longer-test-password");

  assert.equal(await verifyPassword("a-longer-test-password", hash), true);
});

test("verifyPassword rejects an incorrect password", async () => {
  const hash = await hashPassword("a-longer-test-password");

  assert.equal(await verifyPassword("not-the-password", hash), false);
});

test("verifyPassword fails closed for malformed or unsupported hashes", async () => {
  assert.equal(await verifyPassword("password", "not-a-hash"), false);
  assert.equal(
    await verifyPassword("password", "pbkdf2$SHA-512$600000$abc$def"),
    false
  );
  assert.equal(
    await verifyPassword("password", "pbkdf2$SHA-256$999999999$abc$def"),
    false
  );
});

test("hashPassword rejects empty and excessively long passwords", async () => {
  await assert.rejects(() => hashPassword(""), /non-empty string/);
  await assert.rejects(() => hashPassword("a".repeat(1_025)), /maximum supported length/);
});
