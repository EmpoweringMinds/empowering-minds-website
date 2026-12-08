import { hashPassword, verifyPassword } from "./utils/password.mjs";

const ALLOWED_ORIGINS = new Set([
  "http://localhost:5173",
  "https://www.theempoweringminds.com",
]);

function getCorsHeaders(request) {
  const origin = request.headers.get("Origin");

  if (!origin || !ALLOWED_ORIGINS.has(origin)) {
    return {};
  }

  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Admin-Request",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

async function getWorkshopBySlug(slug, env) {
  const query = `*[
    _type == "workshop" &&
    slug.current == $slug
  ][0] {
    _id,
    "slug": slug.current,
    name,
    eyebrow,
    description,
    format,
    pricing {
      currency,
      regularPrice,
      earlyBird
    },
    registration {
      opensAt,
      closesAt
    },
    schedule
  }`;

  const sanityUrl = new URL(
    `https://${env.SANITY_PROJECT_ID}.api.sanity.io/v2025-02-19/data/query/${env.SANITY_DATASET}`
  );

  sanityUrl.searchParams.set("query", query);
  sanityUrl.searchParams.set("$slug", JSON.stringify(slug));

  const response = await fetch(sanityUrl);

  if (!response.ok) {
    throw new Error("Sanity request failed");
  }

  const data = await response.json();
  return data.result;
}


async function calculateWorkshopPrice(workshop, env) {
  const currency = workshop.pricing?.currency;
  const regularPrice = Number(workshop.pricing?.regularPrice);

  if (
    !currency ||
    !Number.isFinite(regularPrice) ||
    regularPrice <= 0
  ) {
    throw new Error("Invalid workshop pricing configuration");
  }

  const earlyBird = workshop.pricing?.earlyBird;
  let earlyBirdApplied = false;
  let verifiedEarlyBirdPayments = 0;
  let price = regularPrice;

  if (
    earlyBird?.enabled === true &&
    Number.isFinite(Number(earlyBird.price)) &&
    Number(earlyBird.price) > 0 &&
    Number.isFinite(Number(earlyBird.maximumRegistrations)) &&
    Number(earlyBird.maximumRegistrations) > 0
  ) {
    const now = Date.now();
    const validFrom = Date.parse(earlyBird.validFrom);
    const validUntil = Date.parse(earlyBird.validUntil);

    const withinOfferPeriod =
      Number.isFinite(validFrom) &&
      Number.isFinite(validUntil) &&
      now >= validFrom &&
      now <= validUntil;

    if (withinOfferPeriod) {
      const result = await env.DB
        .prepare(`
          SELECT COUNT(DISTINCT r.id) AS total
          FROM registrations r
          INNER JOIN payments p
            ON p.registration_id = r.id
          WHERE r.workshop_id = ?
            AND p.status = 'CAPTURED'
        `)
        .bind(workshop._id)
        .first();

      verifiedEarlyBirdPayments = Number(result?.total ?? 0);

      if (
        verifiedEarlyBirdPayments <
        Number(earlyBird.maximumRegistrations)
      ) {
        price = Number(earlyBird.price);
        earlyBirdApplied = true;
      }
    }
  }

  return {
    currency,
    price,
    amountPaise: Math.round(price * 100),
    earlyBirdApplied,
    verifiedEarlyBirdPayments,
  };
}


async function createRazorpayOrder({
  amount,
  currency,
  receipt,
  registrationId,
  paymentId,
  workshopId,
  env,
}) {
  const auth = btoa(
    `${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`
  );

  const response = await fetch(
    "https://api.razorpay.com/v1/orders",
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount,
        currency,
        receipt,
        notes: {
          registrationId,
          paymentId,
          workshopId,
        },
      }),
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      `Razorpay order creation failed: ${data.error?.code ?? response.status}`
    );
  }

  return data;
}

async function verifyRazorpayWebhookSignature(
  rawBody,
  signature,
  secret
) {
  const encoder = new TextEncoder();

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    {
      name: "HMAC",
      hash: "SHA-256",
    },
    false,
    ["verify"]
  );

  const signatureBytes = new Uint8Array(
    signature.match(/.{1,2}/g).map((byte) => parseInt(byte, 16))
  );

  return crypto.subtle.verify(
    "HMAC",
    key,
    signatureBytes,
    encoder.encode(rawBody)
  );
}


const ADMIN_BOOTSTRAP_PATH = "/api/admin/bootstrap";
const MAX_BOOTSTRAP_BODY_BYTES = 10 * 1024;
const ADMIN_SESSION_COOKIE = "em_admin_session";
const ADMIN_SESSION_TTL_SECONDS = 8 * 60 * 60;
const MAX_LOGIN_BODY_BYTES = 10 * 1024;

function jsonResponse(body, status) {
  return Response.json(body, { status });
}

function adminJsonResponse(body, status, request, extraHeaders = {}) {
  return Response.json(body, {
    status,
    headers: {
      ...getCorsHeaders(request),
      ...extraHeaders,
      "Cache-Control": "no-store",
    },
  });
}

function isAllowedRequestOrigin(request) {
  const origin = request.headers.get("Origin");
  return Boolean(origin && ALLOWED_ORIGINS.has(origin));
}

// Require a non-simple custom header on browser-initiated admin mutations.
// Browsers must preflight this header, and the API only permits trusted origins.
function hasAdminRequestHeader(request) {
  return request.headers.get("X-Admin-Request") === "1";
}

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

function getAdminSessionToken(request) {
  const cookieHeader = request.headers.get("Cookie");

  if (!cookieHeader) {
    return null;
  }

  const cookie = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${ADMIN_SESSION_COOKIE}=`));

  if (!cookie) {
    return null;
  }

  const token = cookie.slice(ADMIN_SESSION_COOKIE.length + 1);
  return /^[A-Za-z0-9_-]{40,100}$/.test(token) ? token : null;
}

async function hashSessionToken(token) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token)
  );

  return toBase64Url(new Uint8Array(digest));
}

async function enforceAdminLoginRateLimit(request, env, email) {
  // Cloudflare supplies this header at the edge. The fallback is for local
  // development environments where the header may not be present.
  const ipAddress = request.headers.get("CF-Connecting-IP") || "local";
  const emailDigest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(email)
  );
  const emailKey = toBase64Url(new Uint8Array(emailDigest));

  const [ipLimit, credentialLimit] = await Promise.all([
    env.ADMIN_LOGIN_IP_LIMITER.limit({ key: ipAddress }),
    env.ADMIN_LOGIN_CREDENTIAL_LIMITER.limit({
      key: `${ipAddress}:${emailKey}`,
    }),
  ]);

  return ipLimit.success && credentialLimit.success;
}

function createSessionCookie(token) {
  return [
    `${ADMIN_SESSION_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=None",
    `Max-Age=${ADMIN_SESSION_TTL_SECONDS}`,
  ].join("; ");
}

function clearSessionCookie() {
  return [
    `${ADMIN_SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=None",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
  ].join("; ");
}

async function getAuthenticatedAdmin(request, env) {
  const token = getAdminSessionToken(request);

  if (!token) {
    return null;
  }

  const tokenHash = await hashSessionToken(token);

  const admin = await env.DB
    .prepare(`
      SELECT
        u.id,
        u.email,
        u.role,
        s.id AS session_id
      FROM admin_sessions s
      INNER JOIN admin_users u
        ON u.id = s.admin_user_id
      WHERE s.token_hash = ?
        AND s.revoked_at IS NULL
        AND s.expires_at > datetime('now')
        AND u.is_active = 1
      LIMIT 1
    `)
    .bind(tokenHash)
    .first();

  if (!admin) {
    return null;
  }

  await env.DB
    .prepare(`
      UPDATE admin_sessions
      SET last_used_at = datetime('now')
      WHERE id = ?
    `)
    .bind(admin.session_id)
    .run();

  return {
    id: admin.id,
    email: admin.email,
    role: admin.role,
  };
}

async function requireAdmin(request, env, allowedRoles = ["owner", "admin"]) {
  if (!isAllowedRequestOrigin(request)) {
    return {
      admin: null,
      response: jsonResponse(
        { success: false, error: "Request origin is not allowed" },
        403
      ),
    };
  }

  let admin;

  try {
    admin = await getAuthenticatedAdmin(request, env);
  } catch (error) {
    console.error("Admin authorization check failed:", error);

    return {
      admin: null,
      response: adminJsonResponse(
        { success: false, error: "Unable to verify admin session" },
        500,
        request
      ),
    };
  }

  if (!admin) {
    return {
      admin: null,
      response: adminJsonResponse(
        { success: false, error: "Authentication required" },
        401,
        request
      ),
    };
  }

  if (!allowedRoles.includes(admin.role)) {
    return {
      admin: null,
      response: adminJsonResponse(
        { success: false, error: "You do not have permission to perform this action" },
        403,
        request
      ),
    };
  }

  return { admin, response: null };
}


async function handleAdminOverview(request, env) {
  if (request.method !== "GET") {
    return adminJsonResponse(
      { success: false, error: "Method not allowed" },
      405,
      request,
      { Allow: "GET" }
    );
  }

  const { response } = await requireAdmin(request, env);

  if (response) {
    return response;
  }

  try {
    const [summaryResult, recentResult] = await Promise.all([
      env.DB
        .prepare(`
          SELECT
            COUNT(*) AS total,
            SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS new,
            SUM(CASE WHEN status = 'contacted' THEN 1 ELSE 0 END) AS contacted,
            SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) AS closed
          FROM callback_requests
        `)
        .first(),
      env.DB
        .prepare(`
          SELECT
            id,
            name,
            service_title,
            intent,
            status,
            created_at
          FROM callback_requests
          ORDER BY created_at DESC, id DESC
          LIMIT 5
        `)
        .all(),
    ]);

    return adminJsonResponse(
      {
        success: true,
        summary: {
          total: Number(summaryResult?.total ?? 0),
          new: Number(summaryResult?.new ?? 0),
          contacted: Number(summaryResult?.contacted ?? 0),
          closed: Number(summaryResult?.closed ?? 0),
        },
        recentLeads: recentResult.results ?? [],
      },
      200,
      request
    );
  } catch (error) {
    console.error("Admin overview lookup failed:", error);

    return adminJsonResponse(
      { success: false, error: "Unable to retrieve the admin overview right now" },
      500,
      request
    );
  }
}

async function handleAdminLeads(request, env, url) {
  if (request.method !== "GET") {
    return adminJsonResponse(
      { success: false, error: "Method not allowed" },
      405,
      request,
      { Allow: "GET" }
    );
  }

  const { admin, response } = await requireAdmin(request, env);

  if (response) {
    return response;
  }

  const pageParam = url.searchParams.get("page") ?? "1";
  const limitParam = url.searchParams.get("limit") ?? "20";

  if (!/^\d+$/.test(pageParam) || !/^\d+$/.test(limitParam)) {
    return adminJsonResponse(
      { success: false, error: "Page and limit must be positive whole numbers" },
      400,
      request
    );
  }

  const page = Number(pageParam);
  const limit = Number(limitParam);

  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 1_000_000 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 50
  ) {
    return adminJsonResponse(
      { success: false, error: "Page must be between 1 and 1000000 and limit must be between 1 and 50" },
      400,
      request
    );
  }

  const status = url.searchParams.get("status");
  const intent = url.searchParams.get("intent");
  const search = (url.searchParams.get("q") ?? "").trim();

  if (status && !["new", "contacted", "closed"].includes(status)) {
    return adminJsonResponse(
      { success: false, error: "Invalid lead status filter" },
      400,
      request
    );
  }

  if (intent && !["callback", "demo"].includes(intent)) {
    return adminJsonResponse(
      { success: false, error: "Invalid lead intent filter" },
      400,
      request
    );
  }

  if (search.length > 100) {
    return adminJsonResponse(
      { success: false, error: "Search query must be 100 characters or fewer" },
      400,
      request
    );
  }

  const conditions = [];
  const bindings = [];

  if (status) {
    conditions.push("status = ?");
    bindings.push(status);
  }

  if (intent) {
    conditions.push("intent = ?");
    bindings.push(intent);
  }

  if (search) {
    // Escape SQL LIKE wildcards so user input is treated as literal text.
    const escapedSearch = search.replace(/[\\%_]/g, (character) => `\\${character}`);
    const searchPattern = `%${escapedSearch}%`;

    conditions.push(`(
      name LIKE ? ESCAPE '\\'
      OR email LIKE ? ESCAPE '\\'
      OR phone LIKE ? ESCAPE '\\'
      OR organization LIKE ? ESCAPE '\\'
      OR service_title LIKE ? ESCAPE '\\'
      OR message LIKE ? ESCAPE '\\'
    )`);
    bindings.push(
      searchPattern,
      searchPattern,
      searchPattern,
      searchPattern,
      searchPattern,
      searchPattern
    );
  }

  const whereClause = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";
  const offset = (page - 1) * limit;

  try {
    const [countResult, leadsResult] = await Promise.all([
      env.DB
        .prepare(`
          SELECT COUNT(*) AS total
          FROM callback_requests
          ${whereClause}
        `)
        .bind(...bindings)
        .first(),
      env.DB
        .prepare(`
          SELECT
            id,
            name,
            email,
            phone,
            organization,
            service_group,
            service_id,
            service_title,
            message,
            intent,
            status,
            created_at,
            updated_at
          FROM callback_requests
          ${whereClause}
          ORDER BY created_at DESC, id DESC
          LIMIT ? OFFSET ?
        `)
        .bind(...bindings, limit, offset)
        .all(),
    ]);

    const total = Number(countResult?.total ?? 0);

    return adminJsonResponse(
      {
        success: true,
        leads: leadsResult.results ?? [],
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
        filters: {
          status: status ?? null,
          intent: intent ?? null,
          search: search || null,
        },
        requestedBy: {
          id: admin.id,
          role: admin.role,
        },
      },
      200,
      request
    );
  } catch (error) {
    console.error("Admin leads lookup failed:", error);

    return adminJsonResponse(
      { success: false, error: "Unable to retrieve leads right now" },
      500,
      request
    );
  }
}


async function handleAdminLeadStatusUpdate(request, env, leadId) {
  if (request.method !== "PATCH") {
    return adminJsonResponse(
      { success: false, error: "Method not allowed" },
      405,
      request,
      { Allow: "PATCH" }
    );
  }

  if (!hasAdminRequestHeader(request)) {
    return adminJsonResponse(
      { success: false, error: "Required admin request header is missing" },
      403,
      request
    );
  }

  const { response } = await requireAdmin(request, env);

  if (response) {
    return response;
  }

  if (!leadId || leadId.length > 128) {
    return adminJsonResponse(
      { success: false, error: "Invalid lead ID" },
      400,
      request
    );
  }

  const contentLength = Number(request.headers.get("Content-Length") ?? 0);

  if (contentLength > 2_048) {
    return adminJsonResponse(
      { success: false, error: "Request body is too large" },
      413,
      request
    );
  }

  let payload;

  try {
    const rawBody = await request.text();

    if (new TextEncoder().encode(rawBody).length > 2_048) {
      return adminJsonResponse(
        { success: false, error: "Request body is too large" },
        413,
        request
      );
    }

    payload = JSON.parse(rawBody);
  } catch {
    return adminJsonResponse(
      { success: false, error: "A valid JSON body is required" },
      400,
      request
    );
  }

  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload) ||
    !["new", "contacted", "closed"].includes(payload.status)
  ) {
    return adminJsonResponse(
      { success: false, error: "A valid lead status is required" },
      400,
      request
    );
  }

  try {
    const updateResult = await env.DB
      .prepare(`
        UPDATE callback_requests
        SET status = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `)
      .bind(payload.status, leadId)
      .run();

    if (Number(updateResult.meta?.changes ?? 0) !== 1) {
      return adminJsonResponse(
        { success: false, error: "Lead not found" },
        404,
        request
      );
    }

    const lead = await env.DB
      .prepare(`
        SELECT
          id,
          name,
          email,
          phone,
          organization,
          service_group,
          service_id,
          service_title,
          message,
          intent,
          status,
          created_at,
          updated_at
        FROM callback_requests
        WHERE id = ?
        LIMIT 1
      `)
      .bind(leadId)
      .first();

    return adminJsonResponse(
      { success: true, lead },
      200,
      request
    );
  } catch (error) {
    console.error("Admin lead status update failed:", error);

    return adminJsonResponse(
      { success: false, error: "Unable to update lead status right now" },
      500,
      request
    );
  }
}

async function handleAdminLogin(request, env) {
  if (request.method !== "POST") {
    return adminJsonResponse(
      { success: false, error: "Method not allowed" },
      405,
      request,
      { Allow: "POST" }
    );
  }

  if (!isAllowedRequestOrigin(request)) {
    return jsonResponse(
      { success: false, error: "Request origin is not allowed" },
      403
    );
  }

  if (!hasAdminRequestHeader(request)) {
    return adminJsonResponse(
      { success: false, error: "Required admin request header is missing" },
      403,
      request
    );
  }

  const contentLength = Number(request.headers.get("Content-Length") ?? 0);

  if (contentLength > MAX_LOGIN_BODY_BYTES) {
    return adminJsonResponse(
      { success: false, error: "Request body is too large" },
      413,
      request
    );
  }

  let payload;

  try {
    const rawBody = await request.text();

    if (new TextEncoder().encode(rawBody).length > MAX_LOGIN_BODY_BYTES) {
      return adminJsonResponse(
        { success: false, error: "Request body is too large" },
        413,
        request
      );
    }

    payload = JSON.parse(rawBody);
  } catch {
    return adminJsonResponse(
      { success: false, error: "A valid JSON body is required" },
      400,
      request
    );
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return adminJsonResponse(
      { success: false, error: "Invalid request body" },
      400,
      request
    );
  }

  const email =
    typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const password = payload.password;

  if (
    email.length < 3 ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    typeof password !== "string" ||
    password.length === 0 ||
    new TextEncoder().encode(password).length > 1_024
  ) {
    return adminJsonResponse(
      { success: false, error: "Invalid email or password" },
      400,
      request
    );
  }

  try {
    const withinRateLimit = await enforceAdminLoginRateLimit(
      request,
      env,
      email
    );

    if (!withinRateLimit) {
      return adminJsonResponse(
        { success: false, error: "Too many sign-in attempts. Please wait a minute and try again." },
        429,
        request,
        { "Retry-After": "60" }
      );
    }
  } catch (error) {
    console.error("Admin login rate limiter failed:", error);

    // Fail closed: do not accept login attempts if the configured limiter
    // cannot be reached or is missing.
    return adminJsonResponse(
      { success: false, error: "Sign-in is temporarily unavailable. Please try again shortly." },
      503,
      request,
      { "Retry-After": "60" }
    );
  }

  try {
    const admin = await env.DB
      .prepare(`
        SELECT id, email, password_hash, role, is_active
        FROM admin_users
        WHERE email = ?
        LIMIT 1
      `)
      .bind(email)
      .first();

    // Use the same public error for unknown emails, wrong passwords,
    // and inactive accounts to avoid revealing which emails are registered.
    if (
      !admin ||
      admin.is_active !== 1 ||
      !(await verifyPassword(password, admin.password_hash))
    ) {
      return adminJsonResponse(
        { success: false, error: "Invalid email or password" },
        401,
        request
      );
    }

    const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
    const sessionToken = toBase64Url(tokenBytes);
    const tokenHash = await hashSessionToken(sessionToken);
    const sessionId = crypto.randomUUID();

    await env.DB
      .prepare(`
        INSERT INTO admin_sessions (
          id,
          admin_user_id,
          token_hash,
          expires_at
        )
        VALUES (?, ?, ?, datetime('now', '+8 hours'))
      `)
      .bind(sessionId, admin.id, tokenHash)
      .run();

    await env.DB
      .prepare(`
        UPDATE admin_users
        SET last_login_at = datetime('now'),
            updated_at = datetime('now')
        WHERE id = ?
      `)
      .bind(admin.id)
      .run();

    return adminJsonResponse(
      {
        success: true,
        admin: {
          id: admin.id,
          email: admin.email,
          role: admin.role,
        },
      },
      200,
      request,
      { "Set-Cookie": createSessionCookie(sessionToken) }
    );
  } catch (error) {
    console.error("Admin login failed:", error);

    return adminJsonResponse(
      { success: false, error: "Unable to sign in right now" },
      500,
      request
    );
  }
}

async function handleAdminMe(request, env) {
  if (request.method !== "GET") {
    return adminJsonResponse(
      { success: false, error: "Method not allowed" },
      405,
      request,
      { Allow: "GET" }
    );
  }

  if (!isAllowedRequestOrigin(request)) {
    return jsonResponse(
      { success: false, error: "Request origin is not allowed" },
      403
    );
  }

  try {
    const admin = await getAuthenticatedAdmin(request, env);

    if (!admin) {
      return adminJsonResponse(
        { success: false, error: "Authentication required" },
        401,
        request
      );
    }

    return adminJsonResponse(
      { success: true, admin },
      200,
      request
    );
  } catch (error) {
    console.error("Admin session validation failed:", error);

    return adminJsonResponse(
      { success: false, error: "Unable to validate session" },
      500,
      request
    );
  }
}

async function handleAdminLogout(request, env) {
  if (request.method !== "POST") {
    return adminJsonResponse(
      { success: false, error: "Method not allowed" },
      405,
      request,
      { Allow: "POST" }
    );
  }

  if (!isAllowedRequestOrigin(request)) {
    return jsonResponse(
      { success: false, error: "Request origin is not allowed" },
      403
    );
  }

  if (!hasAdminRequestHeader(request)) {
    return adminJsonResponse(
      { success: false, error: "Required admin request header is missing" },
      403,
      request
    );
  }

  try {
    const token = getAdminSessionToken(request);

    if (token) {
      const tokenHash = await hashSessionToken(token);

      await env.DB
        .prepare(`
          UPDATE admin_sessions
          SET revoked_at = datetime('now')
          WHERE token_hash = ?
            AND revoked_at IS NULL
        `)
        .bind(tokenHash)
        .run();
    }

    return adminJsonResponse(
      { success: true, message: "Signed out" },
      200,
      request,
      { "Set-Cookie": clearSessionCookie() }
    );
  } catch (error) {
    console.error("Admin logout failed:", error);

    return adminJsonResponse(
      { success: false, error: "Unable to sign out right now" },
      500,
      request,
      { "Set-Cookie": clearSessionCookie() }
    );
  }
}

async function secretsMatch(candidate, expected) {
  if (
    typeof candidate !== "string" ||
    typeof expected !== "string" ||
    candidate.length === 0 ||
    candidate.length > 512
  ) {
    return false;
  }

  const encoder = new TextEncoder();
  const [candidateDigest, expectedDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(candidate)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);

  const candidateBytes = new Uint8Array(candidateDigest);
  const expectedBytes = new Uint8Array(expectedDigest);
  let difference = 0;

  for (let index = 0; index < expectedBytes.length; index += 1) {
    difference |= candidateBytes[index] ^ expectedBytes[index];
  }

  return difference === 0;
}

async function handleOwnerBootstrap(request, env) {
  if (request.method !== "POST") {
    return jsonResponse(
      { success: false, error: "Method not allowed" },
      405
    );
  }

  if (!env.ADMIN_BOOTSTRAP_SECRET) {
    return jsonResponse(
      { success: false, error: "Owner bootstrap is not configured" },
      503
    );
  }

  const suppliedSecret = request.headers.get("X-Admin-Bootstrap-Secret");
  const secretIsValid = await secretsMatch(
    suppliedSecret,
    env.ADMIN_BOOTSTRAP_SECRET
  );

  if (!secretIsValid) {
    return jsonResponse(
      { success: false, error: "Invalid bootstrap credentials" },
      403
    );
  }

  const contentLength = Number(request.headers.get("Content-Length") ?? 0);

  if (contentLength > MAX_BOOTSTRAP_BODY_BYTES) {
    return jsonResponse(
      { success: false, error: "Request body is too large" },
      413
    );
  }

  let payload;

  try {
    const rawBody = await request.text();

    if (new TextEncoder().encode(rawBody).length > MAX_BOOTSTRAP_BODY_BYTES) {
      return jsonResponse(
        { success: false, error: "Request body is too large" },
        413
      );
    }

    payload = JSON.parse(rawBody);
  } catch {
    return jsonResponse(
      { success: false, error: "A valid JSON body is required" },
      400
    );
  }

  const email =
    typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const password = payload.password;

  if (
    email.length < 3 ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return jsonResponse(
      { success: false, error: "A valid email address is required" },
      400
    );
  }

  if (
    typeof password !== "string" ||
    password.length < 12 ||
    new TextEncoder().encode(password).length > 1_024
  ) {
    return jsonResponse(
      {
        success: false,
        error: "Password must be at least 12 characters and no more than 1024 bytes",
      },
      400
    );
  }

  try {
    const existingOwner = await env.DB
      .prepare("SELECT id FROM admin_users WHERE role = 'owner' LIMIT 1")
      .first();

    if (existingOwner) {
      return jsonResponse(
        { success: false, error: "Owner bootstrap has already been completed" },
        409
      );
    }

    const passwordHash = await hashPassword(password);
    const adminId = crypto.randomUUID();

    // The NOT EXISTS condition makes the one-time owner creation atomic.
    // A concurrent bootstrap request cannot create a second owner.
    const result = await env.DB
      .prepare(`
        INSERT INTO admin_users (
          id,
          email,
          password_hash,
          role,
          is_active
        )
        SELECT ?, ?, ?, 'owner', 1
        WHERE NOT EXISTS (
          SELECT 1 FROM admin_users WHERE role = 'owner'
        )
        ON CONFLICT(email) DO NOTHING
      `)
      .bind(adminId, email, passwordHash)
      .run();

    if (Number(result.meta?.changes ?? 0) !== 1) {
      return jsonResponse(
        {
          success: false,
          error: "Owner bootstrap could not be completed. An owner may already exist or the email may already be registered.",
        },
        409
      );
    }

    return jsonResponse(
      {
        success: true,
        message: "The initial owner account has been created. Remove the bootstrap secret from the Worker now.",
        admin: {
          id: adminId,
          email,
          role: "owner",
        },
      },
      201
    );
  } catch (error) {
    console.error("Owner bootstrap failed:", error);

    return jsonResponse(
      { success: false, error: "Could not create the owner account" },
      500
    );
  }
}


export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const corsHeaders = getCorsHeaders(request);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders,
      });
    }


    if (url.pathname === "/api/admin/login") {
      return handleAdminLogin(request, env);
    }

    if (url.pathname === "/api/admin/overview") {
      return handleAdminOverview(request, env);
    }

    if (url.pathname === "/api/admin/leads") {
      return handleAdminLeads(request, env, url);
    }

    const adminLeadStatusMatch = url.pathname.match(/^\/api\/admin\/leads\/([^/]+)$/);

    if (adminLeadStatusMatch) {
      let leadId;

      try {
        leadId = decodeURIComponent(adminLeadStatusMatch[1]);
      } catch {
        return adminJsonResponse(
          { success: false, error: "Invalid lead ID" },
          400,
          request
        );
      }

      return handleAdminLeadStatusUpdate(request, env, leadId);
    }

    if (url.pathname === "/api/admin/me") {
      return handleAdminMe(request, env);
    }

    if (url.pathname === "/api/admin/logout") {
      return handleAdminLogout(request, env);
    }

    if (url.pathname === ADMIN_BOOTSTRAP_PATH) {
      return handleOwnerBootstrap(request, env);
    }

    if (
      request.method === "GET" &&
      url.pathname === "/api/health"
    ) {
        try {
            const result = await env.DB
            .prepare("SELECT 1 AS connected")
            .first();

            return Response.json({
            success: true,
            message: "Empowering Minds API is running",
            database: result?.connected === 1
                ? "connected"
                : "unavailable",
            });
        } catch {
            return Response.json(
            {
                success: false,
                message: "Database connection failed",
            },
            { status: 503 }
            );
        }
    }

    if (
      request.method === "GET" &&
      url.pathname === "/api/sanity-health"
    ) {
      const query = '*[_type == "workshop"][0]{_id}';

      const sanityUrl = new URL(
        `https://${env.SANITY_PROJECT_ID}.api.sanity.io/v2025-02-19/data/query/${env.SANITY_DATASET}`
      );

      sanityUrl.searchParams.set("query", query);

      try {
        const response = await fetch(sanityUrl);

        if (!response.ok) {
          return Response.json(
            { success: false, message: "Sanity request failed" },
            { status: 502 }
          );
        }

        const data = await response.json();

        return Response.json({
          success: true,
          sanity: "connected",
          workshopFound: Boolean(data.result),
        });
      } catch {
        return Response.json(
          { success: false, message: "Could not reach Sanity" },
          { status: 502 }
        );
      }
    }

    if (
    request.method === "GET" &&
    url.pathname === "/api/workshop-registration"
    ) {
    const slug = url.searchParams.get("slug");

    if (!slug) {
        return Response.json(
        { success: false, error: "Workshop slug is required" },
        { status: 400 }
        );
    }

    try {
        const workshop = await getWorkshopBySlug(slug, env);

        if (!workshop) {
        return Response.json(
            { success: false, error: "Workshop not found" },
            { status: 404 }
        );
        }

        const opensAt = Date.parse(workshop.registration?.opensAt);
        const closesAt = Date.parse(workshop.registration?.closesAt);
        const now = Date.now();

        let registrationState = "not_configured";

        if (Number.isFinite(opensAt) && Number.isFinite(closesAt)) {
        if (now < opensAt) {
            registrationState = "not_yet_open";
        } else if (now > closesAt) {
            registrationState = "closed";
        } else {
            registrationState = "open";
        }
        }

        return Response.json({
        success: true,
        workshop: {
            id: workshop._id,
            slug: workshop.slug,
            name: workshop.name,
            eyebrow: workshop.eyebrow,
            description: workshop.description,
            format: workshop.format,
            pricing: workshop.pricing,
            schedule: workshop.schedule,
        },
        registration: {
            opensAt: workshop.registration?.opensAt ?? null,
            closesAt: workshop.registration?.closesAt ?? null,
            state: registrationState,
            isOpen: registrationState === "open",
        },
        });
    } catch {
        return Response.json(
        { success: false, error: "Unable to fetch workshop" },
        { status: 502 }
        );
    }
    }

    if (
      request.method === "GET" &&
      url.pathname === "/api/registration-status"
    ) {
      const registrationId = url.searchParams.get("id");

      if (!registrationId) {
        return Response.json(
          {
            success: false,
            error: "Registration ID is required",
          },
          {
            status: 400,
            headers: corsHeaders,
          }
        );
      }

      try {
        const registration = await env.DB
          .prepare(`
            SELECT
              id,
              status
            FROM registrations
            WHERE id = ?
            LIMIT 1
          `)
          .bind(registrationId)
          .first();

        if (!registration) {
          return Response.json(
            {
              success: false,
              error: "Registration not found",
            },
            {
              status: 404,
              headers: corsHeaders,
            }
          );
        }

        return Response.json(
          {
            success: true,
            registration: {
              id: registration.id,
              status: registration.status,
            },
          },
          {
            headers: corsHeaders,
          }
        );
      } catch (error) {
        console.error(
          "Registration status lookup failed:",
          error
        );

        return Response.json(
          {
            success: false,
            error: "Unable to check registration status",
          },
          {
            status: 500,
            headers: corsHeaders,
          }
        );
      }
    }


    if (
    request.method === "GET" &&
    url.pathname === "/api/workshop-price"
    ) {
    const slug = url.searchParams.get("slug");

    if (!slug) {
        return Response.json(
        { success: false, error: "Workshop slug is required" },
        { status: 400 }
        );
    }

    try {
        const workshop = await getWorkshopBySlug(slug, env);

        if (!workshop) {
        return Response.json(
            { success: false, error: "Workshop not found" },
            { status: 404 }
        );
        }

        const pricing = await calculateWorkshopPrice(workshop, env);

        return Response.json({
        success: true,
        workshop: {
            id: workshop._id,
            slug: workshop.slug,
            name: workshop.name,
        },
        pricing: {
            currency: pricing.currency,
            price: pricing.price,
            amountPaise: pricing.amountPaise,
            earlyBirdApplied: pricing.earlyBirdApplied,
            verifiedEarlyBirdPayments:
            pricing.verifiedEarlyBirdPayments,
        },
        });
    } catch {
        return Response.json(
        {
            success: false,
            error: "Unable to calculate workshop price",
        },
        { status: 500 }
        );
    }
    }

    if (
    request.method === "GET" &&
    url.pathname === "/api/razorpay-config"
    ) {
    return Response.json({
        success: true,
        razorpayConfigured: Boolean(
        env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET
        ),
        testMode: env.RAZORPAY_KEY_ID?.startsWith("rzp_test_") ?? false,
    });
    }

if (
  request.method === "POST" &&
  url.pathname === "/api/webhooks/razorpay"
) {
  try {
    const signature =
      request.headers.get("X-Razorpay-Signature");

    if (!signature) {
      return Response.json(
        {
          success: false,
          error: "Missing Razorpay signature",
        },
        { status: 400 }
      );
    }

    if (!env.RAZORPAY_WEBHOOK_SECRET) {
      console.error(
        "RAZORPAY_WEBHOOK_SECRET is not configured"
      );

      return Response.json(
        {
          success: false,
          error: "Webhook secret not configured",
        },
        { status: 500 }
      );
    }

    // IMPORTANT:
    // Read the raw body before parsing JSON.
    const rawBody = await request.text();

    const validSignature =
      await verifyRazorpayWebhookSignature(
        rawBody,
        signature,
        env.RAZORPAY_WEBHOOK_SECRET
      );

    if (!validSignature) {
      return Response.json(
        {
          success: false,
          error: "Invalid webhook signature",
        },
        { status: 401 }
      );
    }

    // Signature is valid.
    // Now parse and process the Razorpay event.
    const event = JSON.parse(rawBody);

    if (
      event.event === "payment.captured" ||
      event.event === "payment.failed"
    ) {
      const paymentEntity = event.payload?.payment?.entity;

      if (!paymentEntity) {
        console.error(
          `Razorpay ${event.event} event is missing payment entity`
        );

        return Response.json(
          {
            success: false,
            error: `Invalid ${event.event} payload`,
          },
          { status: 400 }
        );
      }

      const razorpayPaymentId = paymentEntity.id;
      const razorpayOrderId = paymentEntity.order_id;

      if (!razorpayPaymentId || !razorpayOrderId) {
        console.error(
          `Razorpay ${event.event} event is missing payment or order ID`
        );

        return Response.json(
          {
            success: false,
            error: "Missing Razorpay payment or order ID",
          },
          { status: 400 }
        );
      }

      // Find our payment attempt using the Razorpay order ID.
      const payment = await env.DB
        .prepare(`
          SELECT
            id,
            registration_id,
            status,
            amount,
            currency
          FROM payments
          WHERE provider = 'razorpay'
            AND provider_order_id = ?
          LIMIT 1
        `)
        .bind(razorpayOrderId)
        .first();

      if (!payment) {
        console.error(
          "No local payment found for Razorpay order:",
          razorpayOrderId
        );

        return Response.json(
          {
            success: false,
            error: "Payment record not found",
          },
          { status: 404 }
        );
      }

      // -------------------------
      // PAYMENT CAPTURED
      // -------------------------
      if (event.event === "payment.captured") {

        // Idempotency:
        // Razorpay may retry the same webhook.
        if (payment.status === "CAPTURED") {
          return Response.json({
            success: true,
            message: "Payment already processed",
          });
        }

        const webhookAmount = Number(paymentEntity.amount);
        const webhookCurrency = paymentEntity.currency;

        if (
          webhookAmount !== Number(payment.amount) ||
          webhookCurrency !== payment.currency
        ) {
          console.error("Razorpay payment amount/currency mismatch:", {
            expectedAmount: payment.amount,
            expectedCurrency: payment.currency,
            receivedAmount: webhookAmount,
            receivedCurrency: webhookCurrency,
            paymentId: payment.id,
          });

          return Response.json(
            {
              success: false,
              error: "Payment amount or currency mismatch",
            },
            { status: 400 }
          );
        }

        await env.DB
          .prepare(`
            UPDATE payments
            SET
              provider_payment_id = ?,
              status = 'CAPTURED',
              updated_at = datetime('now')
            WHERE id = ?
          `)
          .bind(
            razorpayPaymentId,
            payment.id
          )
          .run();

        await env.DB
          .prepare(`
            UPDATE registrations
            SET
              status = 'REGISTERED',
              updated_at = datetime('now')
            WHERE id = ?
              AND status = 'PENDING_PAYMENT'
          `)
          .bind(payment.registration_id)
          .run();

        return Response.json({
          success: true,
          message: "Payment captured and registration completed",
        });
      }

      // -------------------------
      // PAYMENT FAILED
      // -------------------------
      if (event.event === "payment.failed") {

        // Idempotency:
        // Don't overwrite a successfully captured payment.
        if (payment.status === "CAPTURED") {
          return Response.json({
            success: true,
            message: "Payment already captured",
          });
        }

        await env.DB
          .prepare(`
            UPDATE payments
            SET
              provider_payment_id = ?,
              status = 'FAILED',
              updated_at = datetime('now')
            WHERE id = ?
          `)
          .bind(
            razorpayPaymentId,
            payment.id
          )
          .run();

        // IMPORTANT:
        // Do NOT cancel the registration here.
        //
        // The registration remains PENDING_PAYMENT so the attendee
        // can make another payment attempt.

        return Response.json({
          success: true,
          message: "Payment failure recorded",
        });
      }
    }

    // Other Razorpay events are currently acknowledged
    // but not processed.
    return Response.json({
      success: true,
      message: "Webhook received",
    });

  } catch (error) {
    console.error(
      "Razorpay webhook processing failed:",
      error
    );

    return Response.json(
      {
        success: false,
        error: "Webhook processing failed",
      },
      { status: 500 }
    );
  }
}

    if (
    request.method === "POST" &&
    url.pathname === "/api/register"
    ) {
    try {
        
        let body = await request.json();

        const workshopSlug =
        typeof body.workshopSlug === "string"
            ? body.workshopSlug.trim()
            : "";

        const attendeeName =
        typeof body.attendeeName === "string"
            ? body.attendeeName.trim()
            : "";

        const attendeeEmail =
        typeof body.attendeeEmail === "string"
            ? body.attendeeEmail.trim().toLowerCase()
            : "";

        const attendeePhone =
        typeof body.attendeePhone === "string"
            ? body.attendeePhone.trim()
            : null;

        if (
        !workshopSlug ||
        !attendeeName ||
        !attendeeEmail ||
        attendeeName.length > 150 ||
        attendeeEmail.length > 254 ||
        (attendeePhone && attendeePhone.length > 30) ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(attendeeEmail)
        ) {
        return Response.json(
            { success: false, error: "Invalid registration details" },
            { status: 400 }
        );
        }

        if (
        !env.RAZORPAY_KEY_ID ||
        !env.RAZORPAY_KEY_SECRET
        ) {
        return Response.json(
            { success: false, error: "Payment provider is not configured" },
            { status: 500 }
        );
        }

        // 1. Fetch the workshop from Sanity
        const workshop = await getWorkshopBySlug(
        workshopSlug,
        env
        );

        if (!workshop) {
        return Response.json(
            { success: false, error: "Workshop not found" },
            { status: 404 }
        );
        }

        // 2. Validate registration dates
        const opensAt = Date.parse(
          workshop.registration?.opensAt
        );

        const closesAt = Date.parse(
          workshop.registration?.closesAt
        );

        const now = Date.now();

        const registrationConfigured =
          Number.isFinite(opensAt) &&
          Number.isFinite(closesAt) &&
          opensAt <= closesAt;

        if (!registrationConfigured) {
          console.error(
            "Invalid registration window configuration:",
            workshop._id
          );

          return Response.json(
            {
              success: false,
              error: "Registration is not configured correctly",
            },
            { status: 500 }
          );
        }

        const registrationNotYetOpen = now < opensAt;
        const registrationClosed = now > closesAt;

        // 3. Calculate price on the server
        const pricing = await calculateWorkshopPrice(
          workshop,
          env
        );

        // 4. Find an existing active registration for this workshop + attendee
        let registration = await env.DB
          .prepare(`
            SELECT
              id,
              status
            FROM registrations
            WHERE workshop_id = ?
              AND attendee_email = ?
              AND status != 'CANCELLED'
            LIMIT 1
          `)
          .bind(
            workshop._id,
            attendeeEmail
          )
          .first();

          // Registration has not opened yet.
          if (registrationNotYetOpen) {
            return Response.json(
              {
                success: false,
                error: "Registration is not open yet",
              },
              { status: 409 }
            );
          }

          // Registration has closed.
          // Any unfinished PENDING_PAYMENT registration is no longer valid.
          if (registrationClosed) {
            if (registration?.status === "PENDING_PAYMENT") {
              await env.DB
                .prepare(`
                  UPDATE registrations
                  SET
                    status = 'CANCELLED',
                    updated_at = datetime('now')
                  WHERE id = ?
                    AND status = 'PENDING_PAYMENT'
                `)
                .bind(registration.id)
                .run();
            }

            return Response.json(
              {
                success: false,
                error: "Registration is closed",
              },
              { status: 409 }
            );
          }

        // Registration is still open.
        // A successful registration cannot register again.
        if (registration?.status === "REGISTERED") {
          return Response.json(
            {
              success: false,
              error: "You are already registered for this workshop",
            },
            { status: 409 }
          );
        }

        // 5. Create a registration only if one does not already exist.
        let registrationId;
        let isNewRegistration = false;

        if (registration) {
          // Existing PENDING_PAYMENT registration.
          // Reuse it and create another payment attempt.
          registrationId = registration.id;
        } else {
          // No active registration exists.
          // Create a new registration.
          registrationId = crypto.randomUUID();
          isNewRegistration = true;

          try {
            await env.DB
              .prepare(`
                INSERT INTO registrations (
                  id,
                  workshop_id,
                  attendee_name,
                  attendee_email,
                  attendee_phone,
                  status,
                  amount,
                  currency
                )
                VALUES (?, ?, ?, ?, ?, 'PENDING_PAYMENT', ?, ?)
              `)
              .bind(
                registrationId,
                workshop._id,
                attendeeName,
                attendeeEmail,
                attendeePhone,
                pricing.amountPaise,
                pricing.currency
              )
              .run();
          } catch (error) {
            // The unique database index is the final protection
            // against two simultaneous registration requests.
            if (
              error?.message?.includes(
                "UNIQUE constraint failed: registrations.workshop_id, registrations.attendee_email"
              )
            ) {
              return Response.json(
                {
                  success: false,
                  error: "You are already registered for this workshop",
                },
                { status: 409 }
              );
            }

            throw error;
          }
        }

        // 6. Create a payment attempt.
        //
        // One registration can have multiple payment attempts.
        // Each attempt gets its own payment ID.
        const paymentId = crypto.randomUUID();

        try {
          await env.DB
            .prepare(`
              INSERT INTO payments (
                id,
                registration_id,
                provider,
                status,
                amount,
                currency
              )
              VALUES (?, ?, 'razorpay', 'CREATED', ?, ?)
            `)
            .bind(
              paymentId,
              registrationId,
              pricing.amountPaise,
              pricing.currency
            )
            .run();
        } catch (error) {
          // If this was a brand-new registration, we can safely cancel it.
          //
          // If this was an existing PENDING_PAYMENT registration,
          // leave it pending so the attendee can try again.
          if (isNewRegistration) {
            await env.DB
              .prepare(`
                UPDATE registrations
                SET status = 'CANCELLED',
                    updated_at = datetime('now')
                WHERE id = ?
              `)
              .bind(registrationId)
              .run();
          }

          throw error;
        }

        // 7. Create the Razorpay order.
        let order;

        try {
          order = await createRazorpayOrder({
            amount: pricing.amountPaise,
            currency: pricing.currency,

            // Each payment attempt gets its own Razorpay receipt.
            receipt: `pay_${paymentId}`,

            registrationId,
            paymentId,
            workshopId: workshop._id,
            env,
          });
        } catch (error) {
          // Record that this payment attempt failed.
          await env.DB
            .prepare(`
              UPDATE payments
              SET status = 'FAILED',
                  updated_at = datetime('now')
              WHERE id = ?
            `)
            .bind(paymentId)
            .run();

          // Only cancel the registration if this was a brand-new one.
          //
          // Existing PENDING_PAYMENT registrations remain reusable.
          if (isNewRegistration) {
            await env.DB
              .prepare(`
                UPDATE registrations
                SET status = 'CANCELLED',
                    updated_at = datetime('now')
                WHERE id = ?
              `)
              .bind(registrationId)
              .run();
          }

          throw error;
        }

        // 8. Save the Razorpay order ID against this payment attempt.
        try {
          await env.DB
            .prepare(`
              UPDATE payments
              SET provider_order_id = ?,
                  updated_at = datetime('now')
              WHERE id = ?
            `)
            .bind(
              order.id,
              paymentId
            )
            .run();
        } catch (error) {
          // The Razorpay order exists, but we failed to persist its ID.
          // Do not return an unusable checkout order to the frontend.
          await env.DB
            .prepare(`
              UPDATE payments
              SET status = 'FAILED',
                  updated_at = datetime('now')
              WHERE id = ?
            `)
            .bind(paymentId)
            .run();

          if (isNewRegistration) {
            await env.DB
              .prepare(`
                UPDATE registrations
                SET status = 'CANCELLED',
                    updated_at = datetime('now')
                WHERE id = ?
              `)
              .bind(registrationId)
              .run();
          }

          throw error;
        }

        // 9. Return only the details needed for checkout
        return Response.json(
        {
            success: true,
            registration: {
            id: registrationId,
            status: "PENDING_PAYMENT",
            },
            payment: {
            provider: "razorpay",
            orderId: order.id,
            amount: pricing.amountPaise,
            currency: pricing.currency,
            keyId: env.RAZORPAY_KEY_ID,
            },
            workshop: {
            id: workshop._id,
            name: workshop.name,
            slug: workshop.slug,
            },
        },
        { status: 201, headers: corsHeaders, }
        );
    } catch (error) {
        console.error("Registration creation failed:", error);
        return Response.json(
        {
            success: false,
            error: "Unable to create registration",
        },
        { status: 500 }
        );
    }
    }

    
    // -------------------------
    // CONTACT FORM / LEAD CREATION
    // -------------------------
    if (
      request.method === "POST" &&
      url.pathname === "/api/contact"
    ) {
      let body;

      try {
        body = await request.json();
      } catch {
        return Response.json(
          { success: false, error: "Invalid JSON request body" },
          { status: 400, headers: corsHeaders }
        );
      }

      if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body)
      ) {
        return Response.json(
          { success: false, error: "Invalid request body" },
          { status: 400, headers: corsHeaders }
        );
      }

      const name =
        typeof body.name === "string" ? body.name.trim() : "";

      const email =
        typeof body.email === "string"
          ? body.email.trim().toLowerCase()
          : "";

      const phone =
        typeof body.phone === "string" ? body.phone.trim() : "";

      const organization =
        typeof body.organization === "string"
          ? body.organization.trim()
          : "";

      const serviceGroup =
        typeof body.serviceGroup === "string"
          ? body.serviceGroup.trim()
          : "";

      const serviceId =
        typeof body.serviceId === "string"
          ? body.serviceId.trim()
          : "";

      const serviceTitle =
        typeof body.serviceTitle === "string"
          ? body.serviceTitle.trim()
          : "";

      const message =
        typeof body.message === "string"
          ? body.message.trim()
          : "";

      const intent = body.intent;

      if (
          !name ||
          !email ||
          !phone ||
          (intent !== "callback" && intent !== "demo")
        ) {
          return Response.json(
            {
              success: false,
              error:
                "Name, email, phone, and a valid request type are required.",
            },
            { status: 400, headers: corsHeaders }
          );
      }
      if (
        name.length > 150 ||
        email.length > 254 ||
        phone.length > 40 ||
        organization.length > 200 ||
        serviceGroup.length > 150 ||
        serviceId.length > 150 ||
        serviceTitle.length > 200 ||
        message.length > 5000 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      ) {
        return Response.json(
          {
            success: false,
            error: "Please check your submitted details.",
          },
          { status: 400, headers: corsHeaders }
        );
      }

      const enquiryId = crypto.randomUUID();

      try {
        await env.DB
          .prepare(`
            INSERT INTO callback_requests (
              id,
              name,
              email,
              phone,
              organization,
              service_group,
              service_id,
              service_title,
              message,
              intent
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .bind(
            enquiryId,
            name,
            email,
            phone,
            organization || null,
            serviceGroup,
            serviceId,
            serviceTitle,
            message || null,
            intent
          )
          .run();

        // Send notification and confirmation emails after the enquiry
        // has been successfully saved to D1.
        try {
          if (!env.RESEND_API_KEY) {
            throw new Error("RESEND_API_KEY is not configured");
          }

          const sendEmail = async ({ to, subject, text, reply_to }) => {
            const response = await fetch("https://api.resend.com/emails", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${env.RESEND_API_KEY}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                from: "Empowering Minds <hello@theempoweringminds.com>",
                to,
                subject,
                text,
                ...(reply_to ? { reply_to } : {}),
              }),
            });

            const result = await response.json();

            if (!response.ok) {
              throw new Error(
                `Resend returned ${response.status}: ${
                  result.message || JSON.stringify(result)
                }`
              );
            }

            return result;
          };

          const requestType =
            intent === "demo" ? "Discovery call" : "Callback";

          const adminEmail = sendEmail({
            to: "empoweringminds02@gmail.com",
            reply_to: email,
            subject: `New ${requestType} enquiry — ${name}`,
            text: `
              New enquiry received through the Empowering Minds website.

              Enquiry ID: ${enquiryId}
              Request type: ${requestType}

              Name: ${name}
              Email: ${email}
              Phone: ${phone}
              Organisation: ${organization || "Not provided"}

              Programme group: ${serviceGroup || "Not specified"}
              Programme: ${serviceTitle || "Not specified"}
              Programme ID: ${serviceId || "Not specified"}

              Message:
              ${message || "No message provided"}
                  `.trim(),
          });

          const visitorEmail = sendEmail({
            to: email,
            subject: "We've received your enquiry | Empowering Minds",
            text: `
              Hello ${name},

              Thank you for contacting Empowering Minds.

              We have received your ${requestType.toLowerCase()} request and our team will get in touch with you.

              If you need to share anything else in the meantime, you can reply to this email.

              Regards,
              Empowering Minds
              hello@theempoweringminds.com
                  `.trim(),
          });

          const emailResults = await Promise.allSettled([
            adminEmail,
            visitorEmail,
          ]);

          emailResults.forEach((result, index) => {
            if (result.status === "rejected") {
              console.error(
                index === 0
                  ? "Admin notification email failed:"
                  : "Visitor confirmation email failed:",
                result.reason
              );
            }
          });
        } catch (emailError) {
          console.error("Contact email delivery failed:", emailError);
        }

        return Response.json(
          {
            success: true,
            message:
              intent === "demo"
                ? "Your discovery call request has been received."
                : "Your callback request has been received.",
            enquiryId,
          },
          { status: 201, headers: corsHeaders }
        );
      } catch (error) {
        console.error("Contact enquiry insertion failed:", error);

        return Response.json(
          {
            success: false,
            error: "We couldn't save your request. Please try again.",
          },
          { status: 500, headers: corsHeaders }
        );
      }
    }


    return Response.json(
      {
        success: false,
        error: "Route not found",
      },
      {
        status: 404,
      }
    );
  },
};