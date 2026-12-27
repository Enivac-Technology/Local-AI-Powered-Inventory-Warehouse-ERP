"""Lightweight zero-dependency RBAC authentication & HMAC token utilities."""

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
import urllib.error
import urllib.request
from typing import Dict, Any, Optional

from fastapi import Depends, HTTPException, Header
from sqlalchemy.orm import Session

from database import get_db
from models import User

ROLES = ("ADMIN", "WAREHOUSE_MANAGER", "PROCUREMENT", "VIEWER")

_SECRET = os.getenv("JWT_SECRET", "enivac-local-erp-dev-secret-change-in-prod").encode("utf-8")
_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7  # 7 days


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=2**14, r=8, p=1)
    return f"scrypt${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, salt, hex_dk = stored_hash.split("$", 2)
        if scheme != "scrypt":
            return False
        dk = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=2**14, r=8, p=1)
        return hmac.compare_digest(dk.hex(), hex_dk)
    except Exception:
        return False


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(s: str) -> bytes:
    pad = "=" * (-len(s) % 4)
    return base64.urlsafe_b64decode(s + pad)


def create_access_token(user: User) -> str:
    payload = {
        "sub": user.id,
        "username": user.username,
        "role": user.role,
        "exp": int(time.time()) + _TOKEN_TTL_SECONDS,
    }
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    sig = hmac.new(_SECRET, payload_b64.encode("ascii"), hashlib.sha256).digest()
    return f"{payload_b64}.{_b64url_encode(sig)}"


def decode_access_token(token: str) -> Optional[dict]:
    try:
        parts = token.split(".")
        if len(parts) != 2:
            return None
        payload_b64, sig_b64 = parts
        expected_sig = hmac.new(_SECRET, payload_b64.encode("ascii"), hashlib.sha256).digest()
        if not hmac.compare_digest(_b64url_decode(sig_b64), expected_sig):
            return None
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def get_optional_user(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> Optional[User]:
    if not authorization or not authorization.lower().startswith("bearer "):
        return None
    token = authorization.split(" ", 1)[1].strip()
    payload = decode_access_token(token)
    if not payload or "sub" not in payload:
        return None
    user = db.query(User).filter(User.id == int(payload["sub"]), User.is_active == True).first()  # noqa: E712
    return user


def require_roles(*allowed_roles: str):
    """Enforce role-based permissions when authenticated (or always if ENFORCE_AUTH=true)."""
    enforce_strict = os.getenv("ENFORCE_AUTH", "false").lower() == "true"

    def _checker(user: Optional[User] = Depends(get_optional_user)) -> Optional[User]:
        if user is None:
            if enforce_strict:
                raise HTTPException(status_code=401, detail="Authentication required")
            return None
        if allowed_roles and user.role not in allowed_roles:
            raise HTTPException(
                status_code=403,
                detail=f"Role '{user.role}' is not permitted for this action (requires: {', '.join(allowed_roles)})",
            )
        return user

    return _checker


def verify_firebase_id_token(id_token: str) -> Dict[str, Any]:
    """Verify a Firebase Authentication ID token via Google Identity Toolkit REST API
    and validate project audience/issuer claims (zero external Python SDK required)."""
    token = (id_token or "").strip()
    parts = token.split(".")
    if len(parts) != 3:
        raise HTTPException(status_code=401, detail="Malformed Firebase ID token")

    try:
        claims = json.loads(_b64url_decode(parts[1]).decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Invalid Firebase token payload") from exc

    project_id = os.getenv("FIREBASE_PROJECT_ID", "enivac-erp").strip()
    aud = claims.get("aud")
    iss = claims.get("iss")
    exp = int(claims.get("exp", 0))
    uid = claims.get("user_id") or claims.get("sub")

    if not uid:
        raise HTTPException(status_code=401, detail="Firebase token missing subject UID")
    if project_id and aud != project_id:
        raise HTTPException(status_code=401, detail=f"Firebase token audience mismatch (expected {project_id})")
    if project_id and iss != f"https://securetoken.google.com/{project_id}":
        raise HTTPException(status_code=401, detail="Firebase token issuer mismatch")
    if exp < int(time.time()):
        raise HTTPException(status_code=401, detail="Firebase token has expired")

    api_key = (
        os.getenv("FIREBASE_WEB_API_KEY")
        or os.getenv("NEXT_PUBLIC_FIREBASE_API_KEY")
        or ""
    ).strip()

    if api_key:
        url = f"https://identitytoolkit.googleapis.com/v1/accounts:lookup?key={api_key}"
        req = urllib.request.Request(
            url,
            data=json.dumps({"idToken": token}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=8) as resp:
                body = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            raise HTTPException(status_code=401, detail="Firebase rejected ID token") from exc
        except Exception as exc:
            raise HTTPException(status_code=503, detail=f"Could not reach Firebase Auth servers: {exc}") from exc

        users = body.get("users") or []
        if not users:
            raise HTTPException(status_code=401, detail="Firebase user account not found")
        fb_user = users[0]
        if fb_user.get("disabled"):
            raise HTTPException(status_code=403, detail="Firebase account is disabled")
        return {
            "uid": fb_user.get("localId") or uid,
            "email": (fb_user.get("email") or claims.get("email") or "").lower(),
            "name": fb_user.get("displayName") or claims.get("name") or "",
        }

    # If backend FIREBASE_WEB_API_KEY is not configured, require it in production unless explicitly allowed
    if os.getenv("ALLOW_UNVERIFIED_FIREBASE_DEV", "false").lower() != "true":
        raise HTTPException(
            status_code=500,
            detail="Backend FIREBASE_WEB_API_KEY is not configured. Set FIREBASE_WEB_API_KEY in backend/.env or Render env vars.",
        )

    return {
        "uid": uid,
        "email": (claims.get("email") or "").lower(),
        "name": claims.get("name") or "",
    }


def ensure_default_users(db: Session) -> None:
    """Seed 4 default RBAC demo accounts if the users table is empty."""
    if db.query(User).count() > 0:
        return
    defaults = [
        ("admin", "Alex Rivera (Admin)", "admin@enivac.local", "ADMIN", "admin123"),
        ("warehouse", "Maya Chen (Warehouse Mgr)", "warehouse@enivac.local", "WAREHOUSE_MANAGER", "warehouse123"),
        ("buyer", "Jordan Patel (Procurement)", "buyer@enivac.local", "PROCUREMENT", "buyer123"),
        ("viewer", "Sam Taylor (Read-Only)", "viewer@enivac.local", "VIEWER", "viewer123"),
    ]
    for uname, full_name, email, role, pwd in defaults:
        db.add(
            User(
                username=uname,
                full_name=full_name,
                email=email,
                role=role,
                password_hash=hash_password(pwd),
                is_active=True,
            )
        )
    db.commit()
