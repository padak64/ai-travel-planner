from datetime import date
from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase
from trips.models import Place, TripPlace, ItineraryItem, ItineraryRoute
from trips.services import create_trip, sync_itinerary_routes


class ItineraryRouteSyncAPITest(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            email="route-sync@example.com",
            password="testpassword123",
        )
        self.client.force_authenticate(user=self.user)

        self.trip = create_trip(
            user=self.user,
            validated_data={
                "title": "제주 여행",
                "start_date": date(2027, 1, 10),
                "end_date": date(2027, 1, 12),
                "default_transport_mode": "driving",
            },
        )
        self.day = self.trip.days.get(day_number=1)

        self.items = []

        for order, name in enumerate(["카페", "식당", "해변"], start=1):
            place = Place.objects.create(name=name)
            trip_place = TripPlace.objects.create(
                trip=self.trip,
                place=place,
            )
            item = ItineraryItem.objects.create(
                day=self.day,
                trip_place=trip_place,
                order=order,
            )
            self.items.append(item)

        self.url = reverse(
            "itinerary-route-sync",
            kwargs={
                "trip_id": self.trip.id,
                "day_id": self.day.id,
            },
        )

    def test_new_routes_use_trip_default_transport(self):
        response = self.client.post(self.url, format="json")

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        routes = list(ItineraryRoute.objects.order_by("from_item__order"))

        self.assertEqual(len(routes), 2)

        for route in routes:
            self.assertEqual(
                route.transport_mode,
                "driving",
            )

    def test_existing_transport_mode_is_preserved(self):
        self.client.post(self.url, format="json")

        route = ItineraryRoute.objects.get(
            from_item=self.items[0],
            to_item=self.items[1],
        )

        route.transport_mode = "walking"
        route.save(update_fields=["transport_mode"])

        self.client.post(self.url, format="json")

        route.refresh_from_db()

        self.assertEqual(
            route.transport_mode,
            "walking",
        )

    def test_obsolete_routes_are_removed(self):
        self.client.post(self.url, format="json")

        # 마지막 장소를 삭제하면 두 번째 경로는 불필요해짐
        self.items[2].delete()

        self.client.post(self.url, format="json")

        routes = list(ItineraryRoute.objects.all())

        self.assertEqual(len(routes), 1)
        self.assertEqual(
            routes[0].from_item_id,
            self.items[0].id,
        )
        self.assertEqual(
            routes[0].to_item_id,
            self.items[1].id,
        )


class ItineraryRouteTransportAPITest(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            email="transport-test@example.com",
            password="testpassword123",
        )
        self.client.force_authenticate(user=self.user)

        self.trip = create_trip(
            user=self.user,
            validated_data={
                "title": "제주 여행",
                "start_date": date(2027, 1, 10),
                "end_date": date(2027, 1, 12),
                "default_transport_mode": "driving",
            },
        )
        self.day = self.trip.days.get(day_number=1)

        self.items = []
        for order, name in enumerate(["카페", "식당"], start=1):
            place = Place.objects.create(name=name)
            trip_place = TripPlace.objects.create(
                trip=self.trip,
                place=place,
            )
            self.items.append(
                ItineraryItem.objects.create(
                    day=self.day,
                    trip_place=trip_place,
                    order=order,
                )
            )

        sync_itinerary_routes(self.day)

        self.route = ItineraryRoute.objects.get(
            from_item=self.items[0],
            to_item=self.items[1],
        )

        self.url = reverse(
            "itinerary-route-transport",
            kwargs={
                "trip_id": self.trip.id,
                "day_id": self.day.id,
                "pk": self.route.pk,
            },
        )

    def test_change_transport_mode(self):
        response = self.client.patch(
            self.url,
            {"transport_mode": "walking"},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        self.route.refresh_from_db()
        self.assertEqual(self.route.transport_mode, "walking")

    def test_invalid_transport_mode(self):
        response = self.client.patch(
            self.url,
            {"transport_mode": "airplane"},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_other_user_cannot_change_route(self):
        other_user = get_user_model().objects.create_user(
            email="other-transport@example.com",
            password="testpassword123",
        )
        self.client.force_authenticate(user=other_user)

        response = self.client.patch(
            self.url,
            {"transport_mode": "walking"},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_change_transport_mode_clears_route_data(self):
        self.route.duration_minutes = 25
        self.route.distance_meters = 3200
        self.route.provider = "test-provider"
        self.route.fetched_at = timezone.now()
        self.route.save()

        response = self.client.patch(
            self.url,
            {"transport_mode": "walking"},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        self.route.refresh_from_db()

        self.assertEqual(self.route.transport_mode, "walking")
        self.assertIsNone(self.route.duration_minutes)
        self.assertIsNone(self.route.distance_meters)
        self.assertEqual(self.route.provider, "")
        self.assertIsNone(self.route.fetched_at)
