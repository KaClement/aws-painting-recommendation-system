import { useSyncExternalStore } from "react";
import type { Member, OAuthProvider } from "../types";

interface AuthState {
  /** "loading" until the first answer from /api/me and /api/auth/providers. */
  status: "loading" | "ready";
  member: Member | null;
  /** Only the providers the backend has credentials for. */
  providers: OAuthProvider[];
  /** The sign-in popover in the header is open. */
  promptOpen: boolean;
}

let state: AuthState = { status: "loading", member: null, providers: [], promptOpen: false };
const listeners = new Set<() => void>();

function set(patch: Partial<AuthState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

const toMember = (me: ApiMember): Member => ({
  id: me.user_id,
  name: me.display_name ?? "Member",
  handle: me.handle,
  avatarUrl: me.avatar_url,
});

async function load() {
  const [me, providers] = await Promise.all([
    fetch("/api/me").then(async (r) => (r.ok ? ((await r.json()) as ApiMember) : null)),
    fetch("/api/auth/providers").then(async (r) => (r.ok ? ((await r.json()) as OAuthProvider[]) : [])),
  ]);
  set({ status: "ready", member: me && toMember(me), providers });
}

interface ApiMember {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  handle: string | null;
}

/** Puts a saved profile's name, handle and picture in the header. */
export function updateMember(me: { userId: string; displayName: string | null; avatarUrl: string | null; handle: string | null }): void {
  set({ member: toMember({ user_id: me.userId, display_name: me.displayName, avatar_url: me.avatarUrl, handle: me.handle }) });
}

load().catch(() => set({ status: "ready" }));

/** The signed-in member and the providers to offer; re-renders when either changes. */
export function useAuth(): AuthState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

/** Sends the browser to the provider's consent page, then back to `next` signed in. */
export function signIn(provider: OAuthProvider, next = window.location.pathname + window.location.search): void {
  window.location.assign(`/api/auth/${provider}/login?next=${encodeURIComponent(next)}`);
}

export async function signOut(): Promise<void> {
  await fetch("/api/auth/logout", { method: "POST" });
  set({ member: null, promptOpen: false });
  // Page data that belongs to the member (ratings, lists) must not stay on screen.
  window.location.reload();
}

/** Opens the header's sign-in popover. Member actions call this when nobody is signed in. */
export function promptSignIn(open = true): void {
  set({ promptOpen: open });
}
