"""Reproducible local cache benchmark for ProTracker dashboard endpoints.

Measures latency (p50, p95, mean in ms) and DB queries per request for:
  - GET /api/dashboard/
  - GET /api/dashboard/analytics/

Compares:
  1. Cache OFF (USE_CACHE=False): 10 warm-up + 200 measured requests
  2. Cache ON  (USE_CACHE=True):  1 cold request + 200 warm-cache requests

Safety: refuses to run unless DB_HOST and REDIS_URL point to localhost/127.0.0.1.
"""

import argparse
import os
import statistics
import sys
import time
from pathlib import Path
from urllib.parse import urlparse

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

import django  # noqa: E402

django.setup()

from django.conf import settings  # noqa: E402
from django.contrib.auth import get_user_model  # noqa: E402
from django.db import connection  # noqa: E402
from django.test.utils import CaptureQueriesContext, override_settings  # noqa: E402
from rest_framework.test import APIClient  # noqa: E402
from rest_framework_simplejwt.tokens import RefreshToken  # noqa: E402

from apps.courses.models import Course  # noqa: E402
from apps.dashboard.cache import invalidate_user_dashboard_cache  # noqa: E402
from apps.internships.models import Internship  # noqa: E402
from apps.progress.models import Progress  # noqa: E402
from apps.projects.models import Project  # noqa: E402

User = get_user_model()

ENDPOINTS = [
    "/api/dashboard/",
    "/api/dashboard/analytics/",
]


def assert_local_environment() -> tuple[str, str]:
    db_cfg = settings.DATABASES["default"]
    db_host = db_cfg.get("HOST", "")
    if db_host not in ("localhost", "127.0.0.1", ""):
        raise RuntimeError(
            f"Refusing to run benchmark against non-local DB_HOST={db_host!r}."
        )
    redis_url = getattr(settings, "REDIS_URL", "")
    if not redis_url:
        raise RuntimeError("REDIS_URL must be set to a local Redis instance.")
    parsed_redis = urlparse(redis_url)
    if parsed_redis.hostname not in ("localhost", "127.0.0.1"):
        raise RuntimeError(
            f"Refusing to run benchmark against non-local REDIS_URL host={parsed_redis.hostname!r}."
        )
    return db_host or "localhost", redis_url


def percentile(sorted_values: list[float], pct: float) -> float:
    if not sorted_values:
        return 0.0
    idx = (len(sorted_values) - 1) * (pct / 100.0)
    lo = int(idx)
    hi = min(lo + 1, len(sorted_values) - 1)
    frac = idx - lo
    return sorted_values[lo] * (1.0 - frac) + sorted_values[hi] * frac


def summarize(latencies_ms: list[float], query_counts: list[int]) -> dict:
    ordered = sorted(latencies_ms)
    return {
        "p50": percentile(ordered, 50),
        "p95": percentile(ordered, 95),
        "mean": statistics.mean(latencies_ms),
        "queries_min": min(query_counts),
        "queries_max": max(query_counts),
    }


def seed_benchmark_user(
    courses_n: int,
    projects_n: int,
    internships_n: int,
    progress_per_course: int,
):
    username = "bench_cache_user"
    User.objects.filter(username=username).delete()
    user = User.objects.create_user(
        username=username,
        email="bench_cache_user@example.com",
        password="BenchPassword123!",
    )

    course_statuses = ["not_started", "in_progress", "completed"]
    courses = []
    for i in range(courses_n):
        prog = 100 if i % 3 == 2 else (50 if i % 3 == 1 else 0)
        courses.append(
            Course.objects.create(
                user=user,
                title=f"Benchmark Course {i + 1}",
                platform="Udemy" if i % 2 == 0 else "Coursera",
                course_url=f"https://example.com/course/{i + 1}",
                progress=prog,
                status=course_statuses[i % 3],
            )
        )

    for course in courses:
        for step in range(1, progress_per_course + 1):
            Progress.objects.create(
                user=user,
                course=course,
                progress=min(100, step * (100 // max(1, progress_per_course))),
            )

    project_statuses = ["not_started", "in_progress", "completed"]
    for i in range(projects_n):
        Project.objects.create(
            user=user,
            title=f"Benchmark Project {i + 1}",
            short_description="Benchmark project description",
            technologies=["Python", "Django", "React"],
            status=project_statuses[i % 3],
            progress=(i * 17) % 101,
        )

    internship_statuses = ["applied", "interview_scheduled", "selected", "rejected"]
    for i in range(internships_n):
        Internship.objects.create(
            user=user,
            company_name=f"Company {i + 1}",
            company_website=f"https://company{i + 1}.example.com",
            role="Software Engineer Intern",
            status=internship_statuses[i % 4],
        )

    invalidate_user_dashboard_cache(user.id)
    return user


def run_endpoint_benchmark(client: APIClient, endpoint: str, user_id: int, warmup: int, iterations: int):
    # 1. Cache OFF
    with override_settings(USE_CACHE=False):
        for _ in range(warmup):
            resp = client.get(endpoint)
            assert resp.status_code == 200, f"{endpoint} failed: {resp.status_code}"

        off_latencies = []
        off_queries = []
        for _ in range(iterations):
            with CaptureQueriesContext(connection) as ctx:
                t0 = time.perf_counter()
                resp = client.get(endpoint)
                t1 = time.perf_counter()
            assert resp.status_code == 200
            off_latencies.append((t1 - t0) * 1000.0)
            off_queries.append(len(ctx))

    # 2. Cache ON (cold request + warm requests)
    invalidate_user_dashboard_cache(user_id)
    with override_settings(USE_CACHE=True):
        with CaptureQueriesContext(connection) as cold_ctx:
            t0 = time.perf_counter()
            cold_resp = client.get(endpoint)
            t1 = time.perf_counter()
        assert cold_resp.status_code == 200
        cold_ms = (t1 - t0) * 1000.0
        cold_queries = len(cold_ctx)

        for _ in range(warmup):
            resp = client.get(endpoint)
            assert resp.status_code == 200

        on_latencies = []
        on_queries = []
        for _ in range(iterations):
            with CaptureQueriesContext(connection) as ctx:
                t0 = time.perf_counter()
                resp = client.get(endpoint)
                t1 = time.perf_counter()
            assert resp.status_code == 200
            on_latencies.append((t1 - t0) * 1000.0)
            on_queries.append(len(ctx))

    return {
        "off": summarize(off_latencies, off_queries),
        "cold": {"ms": cold_ms, "queries": cold_queries},
        "on": summarize(on_latencies, on_queries),
    }


def main():
    parser = argparse.ArgumentParser(description="Benchmark dashboard Redis caching locally.")
    parser.add_argument("--courses", type=int, default=25)
    parser.add_argument("--projects", type=int, default=15)
    parser.add_argument("--internships", type=int, default=20)
    parser.add_argument("--progress-per-course", type=int, default=4)
    parser.add_argument("--warmup", type=int, default=10)
    parser.add_argument("--iterations", type=int, default=200)
    args = parser.parse_args()

    db_host, redis_url = assert_local_environment()

    with connection.cursor() as cursor:
        cursor.execute("SELECT version();")
        pg_version = cursor.fetchone()[0]

    print("=== Environment ===")
    print(f"DB_HOST: {db_host}")
    print(f"PostgreSQL: {pg_version}")
    print(f"REDIS_URL: {redis_url}")
    print(
        f"Dataset: courses={args.courses}, projects={args.projects}, "
        f"internships={args.internships}, progress_rows={args.courses * args.progress_per_course}"
    )
    print(f"Requests: warmup={args.warmup}, measured={args.iterations}")

    user = seed_benchmark_user(
        courses_n=args.courses,
        projects_n=args.projects,
        internships_n=args.internships,
        progress_per_course=args.progress_per_course,
    )

    try:
        access_token = str(RefreshToken.for_user(user).access_token)
        client = APIClient(HTTP_HOST="127.0.0.1")
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {access_token}")

        for endpoint in ENDPOINTS:
            res = run_endpoint_benchmark(
                client, endpoint, user.id, args.warmup, args.iterations
            )
            off = res["off"]
            on = res["on"]
            cold = res["cold"]
            p50_imp = ((off["p50"] - on["p50"]) / off["p50"] * 100.0) if off["p50"] else 0.0
            print(f"\n--- {endpoint} ---")
            print(
                f"Cache OFF: p50={off['p50']:.3f} ms, p95={off['p95']:.3f} ms, "
                f"mean={off['mean']:.3f} ms, queries={off['queries_min']}..{off['queries_max']}"
            )
            print(
                f"Cache ON (cold): {cold['ms']:.3f} ms, queries={cold['queries']}"
            )
            print(
                f"Cache ON (warm): p50={on['p50']:.3f} ms, p95={on['p95']:.3f} ms, "
                f"mean={on['mean']:.3f} ms, queries={on['queries_min']}..{on['queries_max']}"
            )
            print(f"p50 change: {p50_imp:.1f}%")
    finally:
        invalidate_user_dashboard_cache(user.id)
        User.objects.filter(id=user.id).delete()


if __name__ == "__main__":
    main()
