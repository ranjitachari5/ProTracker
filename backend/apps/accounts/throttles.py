import hashlib
import logging

from rest_framework.throttling import SimpleRateThrottle

logger = logging.getLogger(__name__)


class FailOpenMixin:
    """Allow requests if the cache/Redis backend is unreachable."""

    def allow_request(self, request, view):
        try:
            return super().allow_request(request, view)
        except Exception as exc:
            logger.error(
                "Rate-limit cache error in %s (failing open): %s",
                self.__class__.__name__,
                exc,
            )
            return True


class IPRateThrottle(FailOpenMixin, SimpleRateThrottle):
    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        if not ident:
            return None
        return self.cache_format % {"scope": self.scope, "ident": ident}


class LoginIPThrottle(IPRateThrottle):
    scope = "auth_login_ip"


class LoginUsernameThrottle(FailOpenMixin, SimpleRateThrottle):
    scope = "auth_login_username"

    def get_cache_key(self, request, view):
        raw_username = ""
        try:
            raw_username = request.data.get("username") or ""
        except Exception:
            raw_username = ""

        normalized = str(raw_username).strip().lower()
        if not normalized:
            return None

        digest = hashlib.sha256(normalized.encode("utf-8")).hexdigest()
        return self.cache_format % {"scope": self.scope, "ident": digest}


class RegisterIPThrottle(IPRateThrottle):
    scope = "auth_register_ip"


class GoogleAuthIPThrottle(IPRateThrottle):
    scope = "auth_google_ip"


class RefreshIPThrottle(IPRateThrottle):
    scope = "auth_refresh_ip"


def is_non_admin_request(request, credentials=None):
    """Limit django-axes enforcement to /admin/ routes so API JWT logins use DRF throttles."""
    path = getattr(request, "path", "") or ""
    return not path.startswith("/admin/")
