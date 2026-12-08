import type { Session } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Profile } from "../../domain/clinical/models";
import {
  supabase,
  authStorageKey,
} from "../../infrastructure/supabase/supabase";
import { queryClient } from "../../app/queryClient";
import { expired, IDLE_MS, sessionIdentity } from "./accountApi";
import {
  cancelShiftNotices,
  reportReminderStatus,
} from "../shifts/shiftNotifications";
interface AuthState {
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  profileError: string | null;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
  signOutAll: () => Promise<void>;
}
const Ctx = createContext<AuthState | null>(null);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const current = useRef<Session | null>(null);
  const identity = useRef<string | null>(null);
  const closing = useRef(false);
  const generation = useRef(0);
  const last = useRef(0);
  const started = useRef(0);
  const verified = useRef(0);
  const lastSent = useRef(0);
  const inFlight = useRef<number | null>(null);
  const clockKey = (id: string) => `paintracker-session-clock-${id}`;
  const key = session ? sessionIdentity(session.access_token) : null;
  const clear = useCallback(() => {
    generation.current++;
    current.current = null;
    identity.current = null;
    setSession(null);
    setProfile(null);
    setLoaded(null);
    setProfileError(null);
    queryClient.clear();
  }, []);
  const signOut = useCallback(
    async (reason: "explicit" | "idle" | "revoked" = "explicit") => {
      if (closing.current) return;
      closing.current = true;
      const old = identity.current;
      if (old)
        try {
          localStorage.removeItem(clockKey(old));
        } catch {
          /* unavailable */
        }
      setSessionLoading(true);
      clear();
      // Generic, opted-in local shift reminders survive routine idle/absolute expiry.
      // Explicit logout and known server revocation cancel them.
      if (reason !== "idle")
        void cancelShiftNotices().catch(() =>
          reportReminderStatus(
            "Could not cancel device reminders. Check Android notification settings.",
          ),
        );
      try {
        // Record server revocation before clearing the Auth token. Local logout does not log out other devices.
        await supabase.rpc("account_logout");
        const { error } = await supabase.auth.signOut({ scope: "local" });
        if (error) throw error;
      } catch {
        // An offline device must still lock immediately. Remove only this client's stored session.
        try {
          localStorage.removeItem(authStorageKey);
        } catch {
          /* unavailable */
        }
        window.location.replace("/login");
      } finally {
        closing.current = false;
        setSessionLoading(false);
      }
    },
    [clear],
  );
  const signOutAll = useCallback(async () => {
    const { error } = await supabase.rpc("account_revoke_all");
    if (error)
      throw new Error("Could not revoke other sessions. Try again online.");
    try {
      await supabase.auth.signOut({ scope: "global" });
    } finally {
      await signOut();
    }
  }, [signOut]);
  useEffect(() => {
    let disposed = false;
    const accept = (s: Session | null) => {
      if (disposed || closing.current) return;
      if (!s) {
        if (current.current) void cancelShiftNotices().catch(() => {});
        clear();
        setSessionLoading(false);
        return;
      }
      try {
        const owner = localStorage.getItem("paintracker:reminder-owner");
        if (owner && owner !== s.user.id) {
          void cancelShiftNotices().catch(() => {});
          localStorage.removeItem("paintracker:reminder-owner");
        }
      } catch {
        /* storage unavailable */
      }
      const next = sessionIdentity(s.access_token);
      if (identity.current !== next) {
        generation.current++;
        queryClient.clear();
        setProfile(null);
        setProfileError(null);
        setLoaded(null);
        identity.current = next;
        const now = Date.now();
        last.current = now;
        started.current = now;
        verified.current = 0;
        lastSent.current = 0;
        try {
          const stored = JSON.parse(
            localStorage.getItem(clockKey(next)) ?? "null",
          );
          if (
            stored &&
            Number.isFinite(stored.started) &&
            Number.isFinite(stored.last)
          ) {
            started.current = stored.started;
            last.current = stored.last;
          }
        } catch {
          /* server still enforces expiry */
        }
      }
      current.current = s;
      setSession(s);
      setSessionLoading(false);
    };
    const { data } = supabase.auth.onAuthStateChange((_event, s) => accept(s));
    // INITIAL_SESSION is delivered by the SDK; no duplicate getSession race.
    return () => {
      disposed = true;
      data.subscription.unsubscribe();
    };
  }, [clear]);
  const refresh = useCallback(
    async (activity = false) => {
      const s = current.current;
      const id = identity.current;
      const stamp = generation.current;
      if (!s || !id || inFlight.current === stamp || closing.current) return;
      const now = Date.now();
      if (
        expired(last.current, started.current, now) ||
        (verified.current > 0 && now - verified.current >= IDLE_MS)
      ) {
        void signOut("idle");
        return;
      }
      inFlight.current = stamp;
      try {
        const { data: allowed, error: sessionError } = await supabase.rpc(
          "account_touch",
          { activity },
        );
        if (stamp !== generation.current) return;
        if (sessionError) {
          if (["PGRST301", "42501", "PGRST303"].includes(sessionError.code)) {
            void signOut("revoked");
            return;
          }
          throw sessionError;
        }
        if (allowed !== true) {
          void signOut("revoked");
          return;
        }
        verified.current = Date.now();
        if (activity) lastSent.current = now;
        const { data, error } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", s.user.id)
          .maybeSingle();
        if (stamp !== generation.current) return;
        if (error) throw error;
        if (
          !data ||
          !data.active ||
          !data.activated_at ||
          data.account_status !== "approved"
        )
          void cancelShiftNotices().catch(() => {});
        setProfile(data as Profile | null);
        setProfileError(null);
        setLoaded(id);
      } catch {
        if (stamp !== generation.current) return;
        // Preserve the existing offline outbox workflow for a previously verified session, but never unlock a new session offline.
        if (!verified.current) {
          setProfile(null);
          setProfileError(
            "Could not verify your account. Check your connection and try again.",
          );
          setLoaded(id);
        } else if (!loaded) {
          setProfileError(
            "Could not load your account. Check your connection and try again.",
          );
          setLoaded(id);
        }
      } finally {
        if (inFlight.current === stamp) inFlight.current = null;
      }
    },
    [signOut, loaded],
  );
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useEffect(() => {
    if (!key) return;
    void refreshRef.current(true);
    const record = () => {
      const now = Date.now();
      if (expired(last.current, started.current, now)) {
        void signOut("idle");
        return;
      }
      last.current = now;
      try {
        localStorage.setItem(
          clockKey(key),
          JSON.stringify({ started: started.current, last: now }),
        );
      } catch {
        /* unavailable */
      }
    };
    const events = ["pointerdown", "keydown", "touchstart", "scroll"] as const;
    events.forEach((e) =>
      window.addEventListener(e, record, { passive: true }),
    );
    const tick = () => {
      const now = Date.now();
      if (
        expired(last.current, started.current, now) ||
        (verified.current > 0 && now - verified.current >= IDLE_MS)
      ) {
        void signOut("idle");
        return;
      }
      // Background polling is not counted as activity. Real input is batched.
      void refreshRef.current(last.current > lastSent.current);
    };
    const visible = () => {
      if (document.visibilityState === "visible") tick();
    };
    const timer = window.setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", visible);
    return () => {
      events.forEach((e) => window.removeEventListener(e, record));
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [key, signOut]);
  const refreshProfile = useCallback(() => refreshRef.current(false), []);
  const value = useMemo<AuthState>(
    () => ({
      loading: sessionLoading || (!!key && loaded !== key),
      session,
      profile: profile?.id === session?.user.id ? profile : null,
      profileError,
      refreshProfile,
      signOut,
      signOutAll,
    }),
    [
      sessionLoading,
      key,
      loaded,
      session,
      profile,
      profileError,
      refreshProfile,
      signOut,
      signOutAll,
    ],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used inside AuthProvider");
  return v;
}
