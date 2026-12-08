import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Cache-Control": "no-store",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
const roles = ["nurse", "doctor", "consultant", "admin"];
const validEmail = (email: string) =>
  email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const generic =
  "If this account can receive a link, check your email. If nothing arrives, contact your administrator.";
const opts = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 8192) return json({ error: "Request too large" }, 413);
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw Error();
    body = parsed;
  } catch {
    return json({ error: "Invalid request" }, 400);
  }
  const action = String(body.action ?? "invite");
  const email = String(body.email ?? "")
    .trim()
    .toLowerCase();
  const started = Date.now();
  const publicReply = async () => {
    // Uniform response for unknown, ineligible, throttled, and mail-provider failures.
    // Timing padding reduces (but cannot eliminate) network timing side channels.
    await new Promise((r) =>
      setTimeout(r, Math.max(0, 850 - (Date.now() - started))),
    );
    return json({ ok: true, message: generic });
  };
  try {
    const url = Deno.env.get("SUPABASE_URL")!,
      anon = Deno.env.get("SUPABASE_ANON_KEY")!,
      secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const redirect = Deno.env.get("PAINTRACKER_AUTH_REDIRECT_URL") ?? "";
    const dest = new URL(redirect);
    // Development only: explicitly opt in to the single Vite loopback URL.
    // Never accept an arbitrary HTTP destination or a redirect from the request body.
    const localDevelopment =
      Deno.env.get("PAINTRACKER_ALLOW_LOCAL_REDIRECT") === "true" &&
      redirect === "http://localhost:5173/set-password";
    if (
      (!localDevelopment && dest.protocol !== "https:") ||
      dest.pathname !== "/set-password" ||
      dest.search ||
      dest.hash ||
      dest.username ||
      dest.password
    )
      throw Error("redirect configuration");
    const service = createClient(url, secret, opts);
    const mailer = createClient(url, anon, opts);
    const hmac = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    async function allow(
      scope: string,
      key: string,
      max: number,
      seconds: number,
    ) {
      const digest = await crypto.subtle.sign(
        "HMAC",
        hmac,
        new TextEncoder().encode(scope + ":" + key),
      );
      const bucket =
        scope +
        ":" +
        Array.from(new Uint8Array(digest), (n) =>
          n.toString(16).padStart(2, "0"),
        ).join("");
      const { data, error } = await service.rpc("account_rate_allow", {
        bucket_key: bucket,
        max_attempts: max,
        seconds_window: seconds,
      });
      if (error) throw Error("rate limiter unavailable");
      return data === true;
    }
    async function target(search: Record<string, string>) {
      const { data, error } = await service.rpc("account_mail_target", search);
      if (error) throw Error("account lookup unavailable");
      return data?.[0];
    }
    async function audit(
      actor: string | null,
      id: string | null,
      event: string,
    ) {
      const { error } = await service
        .from("account_audit")
        .insert({ actor_id: actor, target_id: id, action: event });
      if (error) console.error("account audit insert failed", error.code);
    }
    if (action === "recover") {
      // Use gateway-provided client IP where available; email and global buckets are independent.
      const ip = (req.headers.get("x-forwarded-for") ?? "unknown")
        .split(",")[0]
        .trim()
        .slice(0, 100);
      const ipAllowed = await allow("public-ip", ip, 10, 600);
      if (
        !validEmail(email) ||
        !ipAllowed ||
        !(await allow("public-email", email, 3, 3600)) ||
        !(await allow("public-global", "all", 100, 600))
      )
        return await publicReply();
      const account = await target({ search_email: email });
      if (account && ["pending", "approved"].includes(account.account_status)) {
        const { error } = await mailer.auth.resetPasswordForEmail(email, {
          redirectTo: redirect,
        });
        await audit(
          null,
          account.id,
          error ? "recovery_mail_failed" : "recovery_requested",
        );
      }
      return await publicReply();
    }
    // Every non-public branch verifies the bearer with Auth and the session-aware role RPC.
    const authorization = req.headers.get("Authorization") ?? "";
    if (!/^Bearer \S+$/i.test(authorization))
      return json({ error: "Sign in again." }, 401);
    const caller = createClient(url, anon, {
      ...opts,
      global: { headers: { Authorization: authorization } },
    });
    const {
      data: { user },
      error: userError,
    } = await caller.auth.getUser(authorization.slice(7));
    if (userError || !user) return json({ error: "Sign in again." }, 401);
    const { data: role, error: roleError } = await caller.rpc(
      "current_app_role",
    );
    if (roleError || role !== "admin")
      return json({ error: "Administrator access required." }, 403);
    if (!(await allow("admin", user.id, 20, 600)))
      return json(
        { error: "Too many requests. Try again in ten minutes." },
        429,
      );
    if (action === "invite") {
      const name = String(body.full_name ?? "").trim(),
        requestedRole = String(body.role ?? "");
      if (
        !validEmail(email) ||
        !name ||
        name.length > 150 ||
        !roles.includes(requestedRole)
      )
        return json({ error: "Enter a valid email, name and role." }, 400);
      if (!(await allow("invite-email", email, 1, 60)))
        return json({ error: "Please wait one minute before retrying." }, 429);
      if (await target({ search_email: email }))
        return json(
          {
            error:
              "An account already exists. Use its existing account controls; do not create a duplicate.",
          },
          409,
        );
      const { data, error } = await service.auth.admin.inviteUserByEmail(
        email,
        { data: { full_name: name }, redirectTo: redirect },
      );
      if (error || !data.user)
        return json(
          {
            error:
              "Could not send the invitation. Refresh the account list before retrying.",
          },
          400,
        );
      const { error: finishError } = await service.rpc(
        "account_finish_invite",
        {
          actor: user.id,
          target: data.user.id,
          display_name: name,
          requested_role: requestedRole,
        },
      );
      if (finishError)
        return json(
          {
            error:
              "Invitation may have been sent, but role assignment failed. Review the pending account in Team.",
          },
          409,
        );
      return json({ ok: true });
    }
    if (action === "resend_activation" || action === "admin_recover") {
      const id = String(body.target ?? "");
      if (
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          id,
        )
      )
        return json({ error: "Invalid account." }, 400);
      const account = await target({ search_id: id });
      if (
        !account ||
        !account.email ||
        !["pending", "approved"].includes(account.account_status)
      )
        return json(
          {
            error:
              "This account is not eligible. Repair or reactivate it first.",
          },
          409,
        );
      if (action === "resend_activation" && account.activated_at)
        return json(
          { error: "Already activated. Use password recovery." },
          409,
        );
      if (action === "admin_recover" && !account.activated_at)
        return json({ error: "Use Resend activation instead." }, 409);
      if (!(await allow("admin-mail", id, 2, 3600)))
        return json({ error: "Too many emails sent. Try again later." }, 429);
      // Recovery is also the supported reissue mechanism for an existing invited identity.
      const { error } = await mailer.auth.resetPasswordForEmail(account.email, {
        redirectTo: redirect,
      });
      await audit(user.id, id, error ? `${action}_failed` : action);
      if (error)
        return json(
          {
            error:
              "Email could not be sent. Check Auth email limits and SMTP configuration.",
          },
          502,
        );
      return json({ ok: true });
    }
    return json({ error: "Unsupported operation." }, 400);
  } catch {
    console.error(
      "Account mail operation failed; check function configuration and database availability",
    );
    if (action === "recover") return await publicReply();
    return json(
      { error: "Account service unavailable. Try again later." },
      503,
    );
  }
});
