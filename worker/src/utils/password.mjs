const PASSWORD_HASH_VERSION = "pbkdf2";
const HASH_ALGORITHM = "SHA-256";
const ITERATIONS = 600_000;
const SALT_BYTES = 16;
const DERIVED_KEY_BYTES = 32;
const MAX_PASSWORD_BYTES = 1_024;

function toBase64Url(bytes) {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromBase64Url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error("Invalid base64url value");
  }

  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);

  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function getPasswordBytes(password) {
  if (typeof password !== "string" || password.length === 0) {
    throw new TypeError("Password must be a non-empty string");
  }

  const bytes = new TextEncoder().encode(password);

  if (bytes.length > MAX_PASSWORD_BYTES) {
    throw new RangeError("Password exceeds the maximum supported length");
  }

  return bytes;
}

async function derivePasswordHash(passwordBytes, salt) {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    passwordBytes,
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: HASH_ALGORITHM,
      salt,
      iterations: ITERATIONS,
    },
    keyMaterial,
    DERIVED_KEY_BYTES * 8
  );

  return new Uint8Array(derivedBits);
}

/**
 * Hash a password using PBKDF2-HMAC-SHA-256.
 *
 * Stored format:
 * pbkdf2$SHA-256$600000$<base64url-salt>$<base64url-derived-hash>
 */
export async function hashPassword(password) {
  const passwordBytes = getPasswordBytes(password);
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const derivedHash = await derivePasswordHash(passwordBytes, salt);

  return [
    PASSWORD_HASH_VERSION,
    HASH_ALGORITHM,
    ITERATIONS,
    toBase64Url(salt),
    toBase64Url(derivedHash),
  ].join("$");
}

/**
 * Verify a password against a stored hash. Invalid or unsupported hash
 * strings fail closed and return false.
 */
export async function verifyPassword(password, storedHash) {
  let passwordBytes;

  try {
    passwordBytes = getPasswordBytes(password);
  } catch {
    return false;
  }

  if (typeof storedHash !== "string") {
    return false;
  }

  const parts = storedHash.split("$");

  if (parts.length !== 5) {
    return false;
  }

  const [version, algorithm, iterationsText, saltText, hashText] = parts;
  const iterations = Number(iterationsText);

  // Only accept parameters this module explicitly supports. This prevents a
  // malformed database value from requesting an unexpectedly expensive KDF.
  if (
    version !== PASSWORD_HASH_VERSION ||
    algorithm !== HASH_ALGORITHM ||
    iterations !== ITERATIONS
  ) {
    return false;
  }

  try {
    const salt = fromBase64Url(saltText);
    const expectedHash = fromBase64Url(hashText);

    if (
      salt.length !== SALT_BYTES ||
      expectedHash.length !== DERIVED_KEY_BYTES
    ) {
      return false;
    }

    const actualHash = await derivePasswordHash(passwordBytes, salt);

    // Compare every byte rather than returning on the first mismatch.
    let difference = 0;

    for (let index = 0; index < expectedHash.length; index += 1) {
      difference |= actualHash[index] ^ expectedHash[index];
    }

    return difference === 0;
  } catch {
    return false;
  }
}
