import base64
import json
import posixpath
import re
from urllib.parse import urlparse

import requests
from django.conf import settings

GITHUB_API_BASE = "https://api.github.com"
REQUEST_TIMEOUT_SECONDS = 10
MAX_MANIFEST_BYTES = 100 * 1024

IGNORED_DIRS = {
    "node_modules",
    ".git",
    "venv",
    ".venv",
    "env",
    "__pycache__",
    "dist",
    "build",
    ".next",
    "target",
    "vendor",
    ".idea",
    ".vscode",
    "coverage",
}

EXTENSION_TECH_MAP = {
    ".py": "Python",
    ".js": "JavaScript",
    ".mjs": "JavaScript",
    ".cjs": "JavaScript",
    ".jsx": "React",
    ".ts": "TypeScript",
    ".tsx": "React with TypeScript",
    ".html": "HTML",
    ".htm": "HTML",
    ".css": "CSS",
    ".scss": "SCSS",
    ".sass": "Sass",
    ".java": "Java",
    ".cpp": "C++",
    ".cc": "C++",
    ".cxx": "C++",
    ".hpp": "C++",
    ".h": "C++",
    ".c": "C",
    ".sql": "SQL",
    ".go": "Go",
    ".rs": "Rust",
    ".php": "PHP",
    ".ipynb": "Jupyter Notebook",
    ".rb": "Ruby",
    ".kt": "Kotlin",
    ".swift": "Swift",
    ".dart": "Dart",
    ".vue": "Vue.js",
    ".svelte": "Svelte",
}

NPM_PACKAGE_MAP = {
    "react": "React",
    "react-dom": "React",
    "react-router-dom": "React Router",
    "next": "Next.js",
    "vue": "Vue.js",
    "@angular/core": "Angular",
    "svelte": "Svelte",
    "vite": "Vite",
    "tailwindcss": "Tailwind CSS",
    "@tailwindcss/vite": "Tailwind CSS",
    "typescript": "TypeScript",
    "express": "Express.js",
    "@nestjs/core": "NestJS",
    "axios": "Axios",
    "electron": "Electron",
    "prisma": "Prisma",
    "@prisma/client": "Prisma",
    "mongoose": "MongoDB",
    "redux": "Redux",
    "@reduxjs/toolkit": "Redux",
    "jest": "Jest",
    "vitest": "Vitest",
    "eslint": "ESLint",
}

PYTHON_PACKAGE_MAP = {
    "django": "Django",
    "djangorestframework": "Django REST Framework",
    "fastapi": "FastAPI",
    "flask": "Flask",
    "sqlalchemy": "SQLAlchemy",
    "celery": "Celery",
    "pytest": "Pytest",
    "numpy": "NumPy",
    "pandas": "Pandas",
    "torch": "PyTorch",
    "tensorflow": "TensorFlow",
    "scikit-learn": "Scikit-learn",
    "psycopg": "PostgreSQL",
    "psycopg2": "PostgreSQL",
    "psycopg2-binary": "PostgreSQL",
    "redis": "Redis",
}


class GitHubDetectionError(Exception):
    def __init__(self, message, status_code=400):
        super().__init__(message)
        self.status_code = status_code


def parse_github_url(url):
    if not url or not isinstance(url, str):
        raise GitHubDetectionError("GitHub repository URL is required.", status_code=400)

    parsed = urlparse(url.strip())
    if parsed.scheme not in ("http", "https"):
        raise GitHubDetectionError(
            "GitHub URL must start with http:// or https://.",
            status_code=400,
        )

    host = (parsed.netloc or "").lower()
    if host not in ("github.com", "www.github.com"):
        raise GitHubDetectionError(
            "Only github.com repository URLs are supported.",
            status_code=400,
        )

    parts = [part for part in parsed.path.split("/") if part]
    if len(parts) < 2:
        raise GitHubDetectionError(
            "GitHub URL must include both owner and repository name.",
            status_code=400,
        )

    owner = parts[0]
    repo = parts[1]
    if repo.endswith(".git"):
        repo = repo[:-4]

    if not owner or not repo:
        raise GitHubDetectionError(
            "Invalid GitHub repository owner or name.",
            status_code=400,
        )

    return owner, repo


def _github_headers():
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "ProTracker-App",
    }
    token = getattr(settings, "GITHUB_TOKEN", "")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _handle_github_response_error(response):
    if response.status_code == 404:
        raise GitHubDetectionError(
            "GitHub repository was not found or is private.",
            status_code=404,
        )
    if response.status_code in (403, 429):
        raise GitHubDetectionError(
            "GitHub API rate limit exceeded or access forbidden. Try again later or configure GITHUB_TOKEN on the server.",
            status_code=429,
        )
    if response.status_code >= 400:
        raise GitHubDetectionError(
            f"GitHub API returned an error ({response.status_code}).",
            status_code=502,
        )


def _is_ignored_path(file_path):
    parts = file_path.split("/")
    return any(part in IGNORED_DIRS for part in parts[:-1])


def _add_tech(tech_list, seen_lower, label):
    if not label:
        return
    key = label.strip().lower()
    if key and key not in seen_lower:
        seen_lower.add(key)
        tech_list.append(label.strip())


def _fetch_file_text(owner, repo, branch, file_path, headers):
    url = f"{GITHUB_API_BASE}/repos/{owner}/{repo}/contents/{file_path}"
    try:
        resp = requests.get(
            url,
            headers=headers,
            params={"ref": branch},
            timeout=REQUEST_TIMEOUT_SECONDS,
        )
    except requests.RequestException:
        return ""

    if resp.status_code != 200:
        return ""

    data = resp.json()
    if not isinstance(data, dict):
        return ""
    if (data.get("size") or 0) > MAX_MANIFEST_BYTES:
        return ""

    content = data.get("content") or ""
    encoding = data.get("encoding") or ""
    if encoding == "base64" and content:
        try:
            return base64.b64decode(content).decode("utf-8", errors="ignore")
        except Exception:
            return ""
    return ""


def _parse_package_json(raw_text, tech_list, seen_lower):
    try:
        data = json.loads(raw_text)
    except (ValueError, TypeError):
        return

    deps = {}
    for section in ("dependencies", "devDependencies", "peerDependencies"):
        section_data = data.get(section)
        if isinstance(section_data, dict):
            deps.update(section_data)

    for pkg_name in deps:
        normalized = pkg_name.strip().lower()
        if normalized in NPM_PACKAGE_MAP:
            _add_tech(tech_list, seen_lower, NPM_PACKAGE_MAP[normalized])


def _parse_python_manifest(raw_text, tech_list, seen_lower):
    for line in raw_text.splitlines():
        cleaned = line.strip()
        if not cleaned or cleaned.startswith("#") or cleaned.startswith("["):
            continue
        match = re.match(r'^["\']?([A-Za-z0-9_.\-]+)', cleaned)
        if not match:
            continue
        pkg_name = match.group(1).lower().replace("_", "-")
        if pkg_name in PYTHON_PACKAGE_MAP:
            _add_tech(tech_list, seen_lower, PYTHON_PACKAGE_MAP[pkg_name])


def detect_technologies_from_github(github_url):
    owner, repo = parse_github_url(github_url)
    headers = _github_headers()

    try:
        repo_resp = requests.get(
            f"{GITHUB_API_BASE}/repos/{owner}/{repo}",
            headers=headers,
            timeout=REQUEST_TIMEOUT_SECONDS,
        )
    except requests.RequestException as exc:
        raise GitHubDetectionError(
            "Unable to reach GitHub API. Please check your internet connection.",
            status_code=503,
        ) from exc

    _handle_github_response_error(repo_resp)
    repo_data = repo_resp.json()
    default_branch = repo_data.get("default_branch") or "main"

    try:
        tree_resp = requests.get(
            f"{GITHUB_API_BASE}/repos/{owner}/{repo}/git/trees/{default_branch}",
            headers=headers,
            params={"recursive": "1"},
            timeout=REQUEST_TIMEOUT_SECONDS,
        )
    except requests.RequestException as exc:
        raise GitHubDetectionError(
            "Unable to fetch repository file tree from GitHub.",
            status_code=503,
        ) from exc

    _handle_github_response_error(tree_resp)
    tree_data = tree_resp.json()
    tree_items = tree_data.get("tree") or []

    tech_list = []
    seen_lower = set()
    manifest_paths = {"package.json": [], "requirements.txt": [], "pyproject.toml": []}

    for item in tree_items:
        if item.get("type") != "blob":
            continue
        file_path = item.get("path") or ""
        if not file_path or _is_ignored_path(file_path):
            continue

        filename = posixpath.basename(file_path)
        lower_name = filename.lower()
        _, ext = posixpath.splitext(lower_name)

        if ext in EXTENSION_TECH_MAP:
            _add_tech(tech_list, seen_lower, EXTENSION_TECH_MAP[ext])

        if lower_name == "manage.py":
            _add_tech(tech_list, seen_lower, "Django")
        elif lower_name.startswith("vite.config."):
            _add_tech(tech_list, seen_lower, "Vite")
        elif lower_name.startswith("tailwind.config."):
            _add_tech(tech_list, seen_lower, "Tailwind CSS")
        elif lower_name.startswith("next.config."):
            _add_tech(tech_list, seen_lower, "Next.js")
        elif lower_name == "tsconfig.json":
            _add_tech(tech_list, seen_lower, "TypeScript")
        elif lower_name == "dockerfile" or lower_name.startswith("dockerfile."):
            _add_tech(tech_list, seen_lower, "Docker")
        elif lower_name in ("docker-compose.yml", "docker-compose.yaml", "compose.yml", "compose.yaml"):
            _add_tech(tech_list, seen_lower, "Docker Compose")
        elif lower_name == "pom.xml":
            _add_tech(tech_list, seen_lower, "Maven")
            _add_tech(tech_list, seen_lower, "Java")
        elif lower_name in ("build.gradle", "build.gradle.kts"):
            _add_tech(tech_list, seen_lower, "Gradle")
            _add_tech(tech_list, seen_lower, "Java")
        elif lower_name == "cargo.toml":
            _add_tech(tech_list, seen_lower, "Cargo")
            _add_tech(tech_list, seen_lower, "Rust")
        elif lower_name == "go.mod":
            _add_tech(tech_list, seen_lower, "Go")
        elif lower_name in manifest_paths:
            manifest_paths[lower_name].append(file_path)

    # Analyze shallowest manifest files (capped to keep large monorepos fast)
    for manifest_name in ("package.json", "requirements.txt", "pyproject.toml"):
        candidates = sorted(manifest_paths[manifest_name], key=lambda p: (p.count("/"), p))[:2]
        for path in candidates:
            raw_text = _fetch_file_text(owner, repo, default_branch, path, headers)
            if not raw_text:
                continue
            if manifest_name == "package.json":
                _parse_package_json(raw_text, tech_list, seen_lower)
            else:
                _parse_python_manifest(raw_text, tech_list, seen_lower)

    primary_language = repo_data.get("language")
    if primary_language:
        _add_tech(tech_list, seen_lower, primary_language)

    return {
        "owner": owner,
        "repo": repo,
        "technologies": tech_list,
        "truncated": bool(tree_data.get("truncated")),
        "repo_metadata": {
            "title": repo_data.get("name") or repo,
            "description": (repo_data.get("description") or "").strip(),
            "live_url": (repo_data.get("homepage") or "").strip(),
        },
    }
