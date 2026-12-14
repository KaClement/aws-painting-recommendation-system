import type { Friend, OAuthProvider } from "../types";

// Not wired to the backend yet. Later this should redirect the browser to the
// FastAPI OAuth login route for the chosen provider.
export function signIn(provider: OAuthProvider): void {
  console.info(`[auth] sign-in with ${provider} is not connected yet`);
}

/**
 * The signed-in member, or null. Mocked until the backend has a session
 * endpoint. To preview the signed-in header, run in the browser console:
 *   localStorage.setItem("videre.mockUser", "maya.k")
 */
export function getCurrentUser(): Friend | null {
  try {
    const handle = localStorage.getItem("videre.mockUser");
    return handle ? { handle, avatarColor: "#6b5b8a" } : null;
  } catch {
    return null;
  }
}
