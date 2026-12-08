import { createClient, FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "../../infrastructure/supabase/supabase";
import type { Database } from "../../infrastructure/supabase/database.types";

export * from "./accountPolicy";
/** Every temporary operation has its own memory-only storage. Never uses main credentials. */
export function isolatedAuthClient() {
  return createClient<Database>(
    import.meta.env.VITE_SUPABASE_URL || "http://localhost:54321",
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "missing-key",
    {
      auth: {
        storageKey: `paintracker-transient-${crypto.randomUUID()}`,
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        flowType: "implicit",
      },
    },
  );
}
export async function accountMail(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("invite-user", {
    body,
  });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = await error.context.json().catch(() => null);
      throw new Error(
        typeof payload?.error === "string"
          ? payload.error
          : "Account service unavailable.",
      );
    }
    throw new Error("Account service unavailable. Check your connection.");
  }
  return data;
}
export async function verifyCurrentPassword(
  email: string,
  password: string,
  userId: string,
) {
  const client = isolatedAuthClient();
  const { data, error } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (error || data.user?.id !== userId) {
    await client.auth.signOut({ scope: "local" }).catch(() => undefined);
    throw new Error("Current password is incorrect or verification failed.");
  }
  return client;
}
