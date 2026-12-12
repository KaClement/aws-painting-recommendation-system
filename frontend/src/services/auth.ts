import type { OAuthProvider } from "../types";

// Not wired to the backend yet. Later this should redirect the browser to the
// FastAPI OAuth login route for the chosen provider.
export function signIn(provider: OAuthProvider): void {
  console.info(`[auth] sign-in with ${provider} is not connected yet`);
}
