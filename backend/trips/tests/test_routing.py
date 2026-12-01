import os
from unittest.mock import patch

from django.contrib.gis.geos import Point
from django.test import TestCase, override_settings

from trips.models import TmapDailyUsage
from trips.routing import fetch_tmap_walking_minutes


@override_settings(
    CACHES={
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "LOCATION": "test-tmap-daily-limit",
        },
    }
)
class TmapWalkingMinutesTests(TestCase):
    def test_cached_route_is_available_after_daily_limit(self):
        origin = Point(126.9770, 37.5796, srid=4326)
        destination_a = Point(126.9849, 37.5826, srid=4326)
        destination_b = Point(126.9850, 37.5700, srid=4326)

        with (
            patch.dict(
                os.environ, {"TMAP_APP_KEY": "test-key", "TMAP_DAILY_CALL_LIMIT": "1"}
            ),
            patch(
                "trips.routing._request_tmap_walking_minutes", return_value=12
            ) as request,
        ):
            self.assertEqual(fetch_tmap_walking_minutes(origin, destination_a), 12)
            self.assertEqual(fetch_tmap_walking_minutes(origin, destination_a), 12)
            self.assertIsNone(fetch_tmap_walking_minutes(origin, destination_b))

        request.assert_called_once_with(origin, destination_a)
        self.assertEqual(TmapDailyUsage.objects.get().attempts, 1)
