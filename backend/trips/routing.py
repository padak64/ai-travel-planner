import json
import os
from math import ceil
from zoneinfo import ZoneInfo

from urllib.error import URLError
from urllib.parse import quote
from urllib.request import Request, urlopen
from django.core.cache import cache
from django.db.models import F
from django.utils import timezone

from .models import TmapDailyUsage


def _request_tmap_walking_minutes(origin, destination) -> int | None:
    app_key = os.getenv("TMAP_APP_KEY")
    if not app_key:
        return None

    payload = {
        "startX": origin.x,
        "startY": origin.y,
        "endX": destination.x,
        "endY": destination.y,
        "startName": quote("출발"),
        "endName": quote("도착"),
        "reqCoordType": "WGS84GEO",
    }
    request = Request(
        "https://apis.openapi.sk.com/tmap/routes/pedestrian?version=1",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "appKey": app_key,
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        method="POST",
    )

    try:
        with urlopen(request, timeout=3) as response:
            payload = json.load(response)
    except (URLError, TimeoutError, ValueError):
        return None

    if not isinstance(payload, dict):
        return None

    features = payload.get("features")
    if not isinstance(features, list):
        return None

    for feature in features:
        properties = feature.get("properties") if isinstance(feature, dict) else None
        if not isinstance(properties, dict):
            continue

        seconds = properties.get("totalTime")
        if type(seconds) is int and seconds >= 0:
            return ceil(seconds / 60)

    return None


def fetch_tmap_walking_minutes(origin, destination) -> int | None:
    cache_key = f"tmap:walking:v1:{origin.x}:{origin.y}:{destination.x}:{destination.y}"
    cached_minutes = cache.get(cache_key)
    if cached_minutes is not None:
        return cached_minutes

    if not os.getenv("TMAP_APP_KEY"):
        return None

    daily_limit = int(os.getenv("TMAP_DAILY_CALL_LIMIT", "900"))
    if daily_limit <= 0:
        return None

    today = timezone.localdate(timezone=ZoneInfo("Asia/Seoul"))
    TmapDailyUsage.objects.get_or_create(date=today)

    reserved = TmapDailyUsage.objects.filter(
        date=today,
        attempts__lt=daily_limit,
    ).update(attempts=F("attempts") + 1)

    if not reserved:
        return None

    minutes = _request_tmap_walking_minutes(origin, destination)
    if minutes is not None:
        cache.set(cache_key, minutes, timeout=3600)

    return minutes
