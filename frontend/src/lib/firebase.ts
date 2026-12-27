/**
 * Zero-dependency Firebase Authentication client using the official
 * Firebase Identity Toolkit & Secure Token REST APIs.
 * Keeps Next.js static export bundles tiny and avoids heavy Firestore/gRPC deps.
 */

// Public Firebase Web App config for enivac-erp (safe to expose client-side per Firebase docs;
// can still be overridden via NEXT_PUBLIC_FIREBASE_API_KEY env var)
const FIREBASE_API_KEY = (
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "AIzaSyCpW2CGmkZ71eoMdj08hdGHEOFPNWz_Mzw"
).trim();
const REFRESH_TOKEN_KEY = "enivac_firebase_refresh_token";
const ID_TOKEN_KEY = "enivac_firebase_id_token";
const FB_PROFILE_KEY = "enivac_firebase_profile";

export const isFirebaseConfigured = Boolean(FIREBASE_API_KEY);

export interface FirebaseAuthResult {
  uid: string;
  email: string;
  displayName: string;
  idToken: string;
  refreshToken: string;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
}

const IDENTITY_BASE = "https://identitytoolkit.googleapis.com/v1";

async function firebasePost<T>(endpoint: string, body: Record<string, unknown>): Promise<T> {
  if (!FIREBASE_API_KEY) {
    throw new Error("Firebase Authentication is not configured (missing NEXT_PUBLIC_FIREBASE_API_KEY).");
  }
  const res = await fetch(`${IDENTITY_BASE}/${endpoint}?key=${encodeURIComponent(FIREBASE_API_KEY)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const rawMsg: string = data?.error?.message || `Firebase Auth error (${res.status})`;
    const friendlyMap: Record<string, string> = {
      EMAIL_NOT_FOUND: "No Firebase account found for this email.",
      INVALID_PASSWORD: "Incorrect password.",
      INVALID_LOGIN_CREDENTIALS: "Invalid email or password.",
      EMAIL_EXISTS: "An account with this email already exists.",
      WEAK_PASSWORD: "Password should be at least 6 characters.",
      USER_DISABLED: "This Firebase account has been disabled.",
      TOO_MANY_ATTEMPTS_TRY_LATER: "Too many failed attempts. Please try again later.",
    };
    const key = rawMsg.split(" ")[0].replace(/:$/, "");
    throw new Error(friendlyMap[key] || rawMsg);
  }
  return data as T;
}

function saveFirebaseTokens(idToken: string, refreshToken: string, profile?: { uid: string; email: string; displayName: string }) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(ID_TOKEN_KEY, idToken);
  if (refreshToken) window.localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  if (profile) window.localStorage.setItem(FB_PROFILE_KEY, JSON.stringify(profile));
}

export function getSavedFirebaseProfile(): { uid: string; email: string; displayName: string } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(FB_PROFILE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function refreshFirebaseIdToken(): Promise<string | null> {
  if (typeof window === "undefined" || !FIREBASE_API_KEY) return null;
  const refreshToken = window.localStorage.getItem(REFRESH_TOKEN_KEY);
  if (!refreshToken) return null;
  try {
    const res = await fetch(
      `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(FIREBASE_API_KEY)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(refreshToken)}`,
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (data.id_token) {
      saveFirebaseTokens(data.id_token, data.refresh_token || refreshToken);
      return data.id_token as string;
    }
  } catch {
    // ignore refresh failures
  }
  return null;
}

function buildResult(data: {
  localId: string;
  email?: string;
  displayName?: string;
  idToken: string;
  refreshToken?: string;
}): FirebaseAuthResult {
  saveFirebaseTokens(data.idToken, data.refreshToken || "", {
    uid: data.localId,
    email: data.email || "",
    displayName: data.displayName || "",
  });
  return {
    uid: data.localId,
    email: data.email || "",
    displayName: data.displayName || "",
    idToken: data.idToken,
    refreshToken: data.refreshToken || "",
    getIdToken: async (forceRefresh = false) => {
      if (forceRefresh) {
        const refreshed = await refreshFirebaseIdToken();
        if (refreshed) return refreshed;
      }
      return data.idToken;
    },
  };
}

export async function firebaseSignInWithEmail(email: string, password: string): Promise<FirebaseAuthResult> {
  const data = await firebasePost<{
    localId: string;
    email: string;
    displayName?: string;
    idToken: string;
    refreshToken: string;
  }>("accounts:signInWithPassword", {
    email: email.trim(),
    password,
    returnSecureToken: true,
  });
  return buildResult(data);
}

export async function firebaseSignUpWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<FirebaseAuthResult> {
  const data = await firebasePost<{
    localId: string;
    email: string;
    idToken: string;
    refreshToken: string;
  }>("accounts:signUp", {
    email: email.trim(),
    password,
    returnSecureToken: true,
  });

  if (displayName?.trim()) {
    await firebasePost("accounts:update", {
      idToken: data.idToken,
      displayName: displayName.trim(),
      returnSecureToken: false,
    }).catch(() => {});
  }
  return buildResult({ ...data, displayName: displayName?.trim() || "" });
}

export async function firebaseSendResetEmail(email: string): Promise<void> {
  await firebasePost("accounts:sendOobCode", {
    requestType: "PASSWORD_RESET",
    email: email.trim(),
  });
}

export async function firebaseSignOut(): Promise<void> {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(ID_TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_TOKEN_KEY);
  window.localStorage.removeItem(FB_PROFILE_KEY);
}

export function subscribeFirebaseAuth(cb: (user: { getIdToken: () => Promise<string> } | null) => void): () => void {
  if (typeof window === "undefined" || !isFirebaseConfigured) return () => {};
  const existingRefresh = window.localStorage.getItem(REFRESH_TOKEN_KEY);
  if (existingRefresh) {
    cb({
      getIdToken: async () => {
        const refreshed = await refreshFirebaseIdToken();
        return refreshed || window.localStorage.getItem(ID_TOKEN_KEY) || "";
      },
    });
  }
  return () => {};
}
