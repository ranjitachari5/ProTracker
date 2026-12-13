import logging

from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)


def is_dashboard_cache_enabled() -> bool:
    return bool(getattr(settings, "USE_CACHE", True))


def get_dashboard_ttl() -> int:
    return int(getattr(settings, "DASHBOARD_CACHE_TTL", 120))


def stats_cache_key(user_id: int) -> str:
    return f"dashboard:stats:v1:user:{user_id}"


def analytics_cache_key(user_id: int) -> str:
    return f"dashboard:analytics:v1:user:{user_id}"


def get_cached_payload(key: str):
    if not is_dashboard_cache_enabled():
        return None
    try:
        return cache.get(key)
    except Exception as exc:
        logger.warning("Dashboard cache get failed for %s: %s", key, exc)
        return None


def set_cached_payload(key: str, payload) -> None:
    if not is_dashboard_cache_enabled():
        return
    try:
        cache.set(key, payload, timeout=get_dashboard_ttl())
    except Exception as exc:
        logger.warning("Dashboard cache set failed for %s: %s", key, exc)


def invalidate_user_dashboard_cache(user_id: int) -> None:
    if not user_id:
        return
    keys = [stats_cache_key(user_id), analytics_cache_key(user_id)]
    try:
        cache.delete_many(keys)
    except Exception as exc:
        logger.warning("Dashboard cache invalidation failed for user %s: %s", user_id, exc)
