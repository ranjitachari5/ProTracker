import json
import re
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlencode, urlparse
from urllib.request import urlopen

from django.conf import settings

YOUTUBE_API_BASE = "https://www.googleapis.com/youtube/v3"


class YouTubeIntegrationError(Exception):
    pass


def parse_youtube_url(url):
    parsed = urlparse((url or "").strip())
    host = parsed.netloc.lower()
    query = parse_qs(parsed.query)

    if "list" in query and query["list"]:
        return {"type": "playlist", "id": query["list"][0]}

    if host in ("youtu.be", "www.youtu.be"):
        video_id = parsed.path.lstrip("/").split("/")[0]
        if video_id:
            return {"type": "video", "id": video_id}

    if "youtube.com" in host or "youtube-nocookie.com" in host:
        if "v" in query and query["v"]:
            return {"type": "video", "id": query["v"][0]}
        parts = [p for p in parsed.path.split("/") if p]
        if len(parts) >= 2 and parts[0] in ("shorts", "embed", "live"):
            return {"type": "video", "id": parts[1]}

    raise YouTubeIntegrationError(
        "Invalid YouTube URL. Provide a YouTube video or playlist URL."
    )


def parse_iso8601_duration(duration_str):
    if not duration_str:
        return 0
    match = re.match(
        r"^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$",
        duration_str,
    )
    if not match:
        return 0
    hours = int(match.group(1) or 0)
    minutes = int(match.group(2) or 0)
    seconds = int(match.group(3) or 0)
    return hours * 3600 + minutes * 60 + seconds


def _yt_get(endpoint, params):
    api_key = getattr(settings, "YOUTUBE_API_KEY", "")
    if not api_key:
        raise YouTubeIntegrationError(
            "YOUTUBE_API_KEY is not configured on the backend."
        )

    query = urlencode({**params, "key": api_key})
    url = f"{YOUTUBE_API_BASE}/{endpoint}?{query}"

    try:
        with urlopen(url, timeout=10) as response:
            return json.loads(response.read().decode("utf-8"))
    except HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")
        try:
            err_msg = json.loads(body).get("error", {}).get("message")
        except Exception:
            err_msg = None
        raise YouTubeIntegrationError(
            err_msg or f"YouTube API error ({exc.code})."
        ) from exc
    except URLError as exc:
        raise YouTubeIntegrationError(
            "Unable to reach YouTube API. Check network connectivity."
        ) from exc


def _fetch_video_durations(video_ids):
    durations = {}
    for i in range(0, len(video_ids), 50):
        chunk = video_ids[i : i + 50]
        data = _yt_get(
            "videos",
            {
                "part": "contentDetails,snippet",
                "id": ",".join(chunk),
            },
        )
        for item in data.get("items", []):
            vid = item.get("id")
            iso = item.get("contentDetails", {}).get("duration", "")
            durations[vid] = {
                "duration_seconds": parse_iso8601_duration(iso),
                "title": item.get("snippet", {}).get("title", ""),
            }
    return durations


def fetch_youtube_lessons(url, max_items=200):
    target = parse_youtube_url(url)

    if target["type"] == "video":
        details = _fetch_video_durations([target["id"]])
        info = details.get(target["id"])
        if not info:
            raise YouTubeIntegrationError("YouTube video not found or is private.")
        return [
            {
                "video_id": target["id"],
                "title": info["title"][:200] or "YouTube Video",
                "duration_seconds": info["duration_seconds"],
                "order": 1,
            }
        ]

    # Playlist
    lessons = []
    page_token = None
    while len(lessons) < max_items:
        params = {
            "part": "snippet,contentDetails",
            "playlistId": target["id"],
            "maxResults": 50,
        }
        if page_token:
            params["pageToken"] = page_token

        data = _yt_get("playlistItems", params)
        items = data.get("items", [])
        if not items and not lessons:
            raise YouTubeIntegrationError(
                "YouTube playlist is empty, private, or not found."
            )

        for item in items:
            snippet = item.get("snippet", {})
            title = snippet.get("title", "")
            if title in ("Private video", "Deleted video"):
                continue
            video_id = item.get("contentDetails", {}).get("videoId", "")
            lessons.append(
                {
                    "video_id": video_id,
                    "title": title[:200] or f"Lesson {len(lessons) + 1}",
                    "duration_seconds": 0,
                    "order": len(lessons) + 1,
                }
            )
            if len(lessons) >= max_items:
                break

        page_token = data.get("nextPageToken")
        if not page_token:
            break

    video_ids = [item["video_id"] for item in lessons if item["video_id"]]
    if video_ids:
        durations = _fetch_video_durations(video_ids)
        for item in lessons:
            info = durations.get(item["video_id"])
            if info:
                item["duration_seconds"] = info["duration_seconds"]

    return lessons
