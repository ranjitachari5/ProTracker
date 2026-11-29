import hmac
import logging
import re
import uuid
from urllib.parse import urlparse

import requests as http_requests
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from google.auth.exceptions import GoogleAuthError as BaseGoogleAuthError
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from requests.exceptions import RequestException

from .models import GoogleIdentity, UserProfile

User = get_user_model()
logger = logging.getLogger(__name__)

VALID_ISSUERS = ("accounts.google.com", "https://accounts.google.com")
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"


class GoogleAuthError(Exception):
    def __init__(self, message, status_code=400):
        super().__init__(message)
        self.status_code = status_code


def verify_google_id_token(credential, audience=None, expected_nonce=None):
    client_id = (audience or getattr(settings, "GOOGLE_CLIENT_ID", "")).strip()
    if not client_id:
        raise GoogleAuthError(
            "GOOGLE_CLIENT_ID is not configured on the backend.",
            status_code=503,
        )

    if not credential or not isinstance(credential, str):
        raise GoogleAuthError("Google credential token is required.", status_code=400)

    try:
        idinfo = id_token.verify_oauth2_token(
            credential,
            google_requests.Request(),
            client_id,
        )
    except ValueError as exc:
        logger.warning("Google ID token verification failed: %s", exc)
        detail = (
            f"Invalid, expired, or mismatched Google ID token ({exc})."
            if settings.DEBUG
            else "Invalid, expired, or mismatched Google ID token."
        )
        raise GoogleAuthError(detail, status_code=400) from exc
    except (BaseGoogleAuthError, RequestException) as exc:
        raise GoogleAuthError(
            "Unable to verify Google token with Google servers.",
            status_code=503,
        ) from exc

    if idinfo.get("iss") not in VALID_ISSUERS:
        raise GoogleAuthError("Invalid Google token issuer.", status_code=400)

    if expected_nonce is not None:
        token_nonce = idinfo.get("nonce")
        if not token_nonce or not hmac.compare_digest(
            str(token_nonce), str(expected_nonce)
        ):
            raise GoogleAuthError("Invalid or missing Google token nonce.", status_code=400)

    google_sub = idinfo.get("sub")
    email = (idinfo.get("email") or "").strip().lower()
    if not google_sub or not email:
        raise GoogleAuthError(
            "Google token is missing required account identity fields.",
            status_code=400,
        )

    if not idinfo.get("email_verified", False):
        raise GoogleAuthError(
            "Google account email is not verified.",
            status_code=400,
        )

    return {
        "sub": google_sub,
        "email": email,
        "given_name": (idinfo.get("given_name") or "").strip(),
        "family_name": (idinfo.get("family_name") or "").strip(),
        "name": (idinfo.get("name") or "").strip(),
        "picture": (idinfo.get("picture") or "").strip(),
    }


def _validate_loopback_redirect_uri(redirect_uri):
    try:
        parsed = urlparse(redirect_uri or "")
    except ValueError as exc:
        raise GoogleAuthError("Invalid redirect_uri.", status_code=400) from exc

    if parsed.scheme != "http" or parsed.hostname not in ("127.0.0.1", "localhost"):
        raise GoogleAuthError(
            "Desktop OAuth redirect_uri must use http://127.0.0.1 or http://localhost.",
            status_code=400,
        )
    if not parsed.port:
        raise GoogleAuthError(
            "Desktop OAuth redirect_uri must include an ephemeral port.",
            status_code=400,
        )


def exchange_desktop_google_code(code, code_verifier, redirect_uri, nonce):
    desktop_client_id = getattr(settings, "GOOGLE_DESKTOP_CLIENT_ID", "").strip()
    if not desktop_client_id:
        raise GoogleAuthError(
            "GOOGLE_DESKTOP_CLIENT_ID is not configured on the backend.",
            status_code=503,
        )

    _validate_loopback_redirect_uri(redirect_uri)

    token_payload = {
        "code": code,
        "client_id": desktop_client_id,
        "code_verifier": code_verifier,
        "redirect_uri": redirect_uri,
        "grant_type": "authorization_code",
    }
    desktop_secret = getattr(settings, "GOOGLE_DESKTOP_CLIENT_SECRET", "").strip()
    if desktop_secret:
        token_payload["client_secret"] = desktop_secret

    try:
        token_resp = http_requests.post(
            GOOGLE_TOKEN_URL,
            data=token_payload,
            timeout=10,
        )
    except RequestException as exc:
        raise GoogleAuthError(
            "Unable to reach Google token endpoint.",
            status_code=503,
        ) from exc

    if not token_resp.ok:
        err_detail = "Google authorization code exchange failed."
        try:
            err_json = token_resp.json()
            if err_json.get("error_description"):
                err_detail = err_json["error_description"]
            elif err_json.get("error"):
                err_detail = f"Google OAuth error: {err_json['error']}."
        except Exception:
            pass
        raise GoogleAuthError(err_detail, status_code=400)

    try:
        token_data = token_resp.json()
    except ValueError as exc:
        raise GoogleAuthError(
            "Invalid response from Google token endpoint.",
            status_code=502,
        ) from exc

    raw_id_token = token_data.get("id_token")
    if not raw_id_token:
        raise GoogleAuthError(
            "Google token response did not include an ID token.",
            status_code=400,
        )

    return verify_google_id_token(
        raw_id_token,
        audience=desktop_client_id,
        expected_nonce=nonce,
    )


def _generate_unique_username(email):
    local_part = email.split("@")[0] if "@" in email else "user"
    base = re.sub(r"[^a-zA-Z0-9._-]", "", local_part)[:120] or "user"
    candidate = base
    while User.objects.filter(username__iexact=candidate).exists():
        candidate = f"{base[:135]}_{uuid.uuid4().hex[:6]}"
    return candidate


def authenticate_or_create_google_user(idinfo):
    google_sub = idinfo["sub"]
    email = idinfo["email"]

    existing_identity = (
        GoogleIdentity.objects.select_related("user")
        .filter(google_sub=google_sub)
        .first()
    )
    if existing_identity:
        user = existing_identity.user
        if not user.is_active:
            raise GoogleAuthError("This user account is disabled.", status_code=403)
        if existing_identity.email != email:
            existing_identity.email = email
            existing_identity.save(update_fields=["email", "updated_at"])
        return user, False

    # Prevent insecure automatic linking to an existing password-based account.
    if User.objects.filter(email__iexact=email).exists():
        raise GoogleAuthError(
            "An account with this email already exists. Sign in with your username and password first.",
            status_code=409,
        )

    with transaction.atomic():
        username = _generate_unique_username(email)
        user = User.objects.create_user(
            username=username,
            email=email,
            password=None,
            first_name=idinfo.get("given_name", "")[:150],
            last_name=idinfo.get("family_name", "")[:150],
        )
        UserProfile.objects.get_or_create(
            user=user,
            defaults={"avatar_url": idinfo.get("picture", "")[:200]},
        )
        GoogleIdentity.objects.create(
            user=user,
            google_sub=google_sub,
            email=email,
        )

    return user, True
