from datetime import date

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User
from trips.models import (
    Trip,
    TripDay,
    Place,
    TripPlace,
    ItineraryItem,
    ItineraryRoute,
)
from .services import create_trip, sync_itinerary_routes


class TripAPITest(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            email="test@example.com",
            password="testpassword123",
        )

        self.client.force_authenticate(user=self.user)

        self.trip = create_trip(
            user=self.user,
            validated_data={
                "title": "제주도 여행",
                "start_date": date(2026, 12, 20),
                "end_date": date(2026, 12, 22),
            },
        )

    def test_sync_trip_creates_new_day(self):
        original_day_ids = list(
            self.trip.days.values_list("id", flat=True)
        )

        url = reverse(
            "trip-detail",
            kwargs={"pk": self.trip.pk},
        )

        response = self.client.patch(
            url,
            {"end_date": "2026-12-23"},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        self.trip.refresh_from_db()

        self.assertEqual(
            self.trip.end_date,
            date(2026, 12, 23),
        )

        self.assertEqual(
            TripDay.objects.filter(trip=self.trip).count(),
            4,
        )

        self.assertEqual(
            list(
                self.trip.days.order_by("day_number")
                .values_list("id", flat=True)
            )[:3],
            original_day_ids,
        )

    def test_shorten_trip_is_rejected(self):
        url = reverse(
            "trip-detail",
            kwargs={"pk": self.trip.pk},
        )

        response = self.client.patch(
            url,
            {"end_date": "2026-12-21"},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        self.trip.refresh_from_db()

        self.assertEqual(
            self.trip.end_date,
            date(2026, 12, 22),
        )

        self.assertEqual(
            self.trip.days.count(),
            3,
        )

    def test_create_trip_with_transport_mode(self):
        url = reverse("trip-list")

        response = self.client.post(
            url,
            {
                "title": "제주 렌터카 여행",
                "start_date": "2027-01-10",
                "end_date": "2027-01-12",
                "default_transport_mode": "driving",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_201_CREATED,
        )

        trip = Trip.objects.get(id=response.data["id"])

        self.assertEqual(
            trip.default_transport_mode,
            Trip.TransportMode.DRIVING,
        )


    def test_invalid_transport_mode_is_rejected(self):
        url = reverse("trip-list")

        response = self.client.post(
            url,
            {
                "title": "제주 여행",
                "start_date": "2027-01-10",
                "end_date": "2027-01-12",
                "default_transport_mode": "airplane",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

class ItineraryItemAPITest(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            email="itinerary@example.com",
            password="testpassword123",
        )
        self.client.force_authenticate(user=self.user)

        self.trip = create_trip(
            user=self.user,
            validated_data={
                "title": "부산 여행",
                "start_date": date(2026, 12, 10),
                "end_date": date(2026, 12, 12),
            },
        )

        self.day = self.trip.days.get(day_number=1)

        self.place = Place.objects.create(
            name="해운대 해수욕장",
        )
        self.trip_place = TripPlace.objects.create(
            trip=self.trip,
            place=self.place,
        )

        self.url = reverse(
            "itinerary-item-list",
            kwargs={
                "trip_id": self.trip.id,
                "day_id": self.day.id,
            },
        )

    def test_same_place_can_be_visited_twice(self):
        for order in [1, 2]:
            response = self.client.post(
                self.url,
                {
                    "trip_place": str(self.trip_place.id),
                    "order": order,
                },
                format="json",
            )

            self.assertEqual(
                response.status_code,
                status.HTTP_201_CREATED,
            )

        self.assertEqual(
            ItineraryItem.objects.filter(
                day=self.day,
                trip_place=self.trip_place,
            ).count(),
            2,
        )

    def test_duplicate_order_is_rejected(self):
        ItineraryItem.objects.create(
            day=self.day,
            trip_place=self.trip_place,
            order=1,
        )

        response = self.client.post(
            self.url,
            {
                "trip_place": str(self.trip_place.id),
                "order": 1,
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_place_from_another_trip_is_rejected(self):
        another_trip = create_trip(
            user=self.user,
            validated_data={
                "title": "제주 여행",
                "start_date": date(2026, 12, 20),
                "end_date": date(2026, 12, 22),
            },
        )

        another_trip_place = TripPlace.objects.create(
            trip=another_trip,
            place=self.place,
        )

        response = self.client.post(
            self.url,
            {
                "trip_place": str(another_trip_place.id),
                "order": 1,
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

class ItineraryReorderAPITest(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            email="reorder@example.com",
            password="testpassword123",
        )
        self.client.force_authenticate(user=self.user)

        self.trip = create_trip(
            user=self.user,
            validated_data={
                "title": "부산 여행",
                "start_date": date(2026, 12, 10),
                "end_date": date(2026, 12, 12),
            },
        )

        self.day = self.trip.days.get(day_number=1)

        self.items = []

        for order, name in enumerate(
            ["해운대", "식당", "광안리"],
            start=1,
        ):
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
            "itinerary-item-reorder",
            kwargs={
                "trip_id": self.trip.id,
                "day_id": self.day.id,
            },
        )

    def test_reorder_success(self):
        new_order = [
            self.items[2].id,
            self.items[0].id,
            self.items[1].id,
        ]

        response = self.client.post(
            self.url,
            {"item_ids": [str(pk) for pk in new_order]},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        actual_order = list(
            ItineraryItem.objects.filter(day=self.day)
            .order_by("order")
            .values_list("id", flat=True)
        )

        self.assertEqual(actual_order, new_order)

    def test_reorder_missing_item_returns_400(self):
        response = self.client.post(
            self.url,
            {
                "item_ids": [
                    str(self.items[0].id),
                    str(self.items[1].id),
                ]
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_reorder_duplicate_item_returns_400(self):
        response = self.client.post(
            self.url,
            {
                "item_ids": [
                    str(self.items[0].id),
                    str(self.items[0].id),
                    str(self.items[1].id),
                ]
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_same_order_preserves_times_and_routes(self):
        first_item = self.items[0]

        first_item.start_time = "10:00"
        first_item.end_time = "11:00"
        first_item.save(update_fields=["start_time", "end_time"])

        route = ItineraryRoute.objects.create(
            from_item=self.items[0],
            to_item=self.items[1],
            transport_mode=ItineraryRoute.TransportMode.WALKING,
        )

        response = self.client.post(
            self.url,
            {
                "item_ids": [
                    str(item.id) for item in self.items
                ]
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        first_item.refresh_from_db()

        self.assertEqual(
            first_item.start_time.strftime("%H:%M"),
            "10:00",
        )
        self.assertEqual(
            first_item.end_time.strftime("%H:%M"),
            "11:00",
        )
        self.assertTrue(
            ItineraryRoute.objects.filter(pk=route.pk).exists()
        )

    def test_reorder_clears_auto_times_but_preserves_fixed_times(self):
        auto_item = self.items[0]
        fixed_item = self.items[1]

        # 자동 계산 일정
        auto_item.time_mode = ItineraryItem.TimeMode.AUTO
        auto_item.start_time = "10:00"
        auto_item.end_time = "11:00"
        auto_item.duration_minutes = 60
        auto_item.save(
            update_fields=[
                "time_mode",
                "start_time",
                "end_time",
                "duration_minutes",
            ]
        )

        # 고정 시간 일정
        fixed_item.time_mode = ItineraryItem.TimeMode.FIXED
        fixed_item.start_time = "12:00"
        fixed_item.end_time = "13:00"
        fixed_item.save(
            update_fields=[
                "time_mode",
                "start_time",
                "end_time",
            ]
        )

        # 실제 방문 순서 변경: 1, 2, 3 → 3, 1, 2
        response = self.client.post(
            self.url,
            {
                "item_ids": [
                    str(self.items[2].id),
                    str(self.items[0].id),
                    str(self.items[1].id),
                ]
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        auto_item.refresh_from_db()
        fixed_item.refresh_from_db()

        # 자동 계산 시간은 초기화
        self.assertIsNone(auto_item.start_time)
        self.assertIsNone(auto_item.end_time)

        # 체류시간은 유지
        self.assertEqual(auto_item.duration_minutes, 60)

        # 고정 시간은 유지
        self.assertEqual(
            fixed_item.start_time.strftime("%H:%M"),
            "12:00",
        )
        self.assertEqual(
            fixed_item.end_time.strftime("%H:%M"),
            "13:00",
        )

    def test_reorder_preserves_unchanged_route(self):
        # 최초 이동 구간 생성
        sync_itinerary_routes(self.day)

        # 첫 번째 이동 구간을 도보로 변경
        route = ItineraryRoute.objects.get(
            from_item=self.items[0],
            to_item=self.items[1],
        )
        route.transport_mode = "walking"
        route.save(update_fields=["transport_mode"])

        original_route_id = route.id

        # 기존: 카페 → 식당 → 해변
        # 변경: 해변 → 카페 → 식당
        response = self.client.post(
            self.url,
            {
                "item_ids": [
                    str(self.items[2].id),
                    str(self.items[0].id),
                    str(self.items[1].id),
                ]
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        # 카페 → 식당 구간이 그대로 유지되는지 확인
        route.refresh_from_db()

        self.assertEqual(route.id, original_route_id)
        self.assertEqual(route.transport_mode, "walking")

        # 기존 식당 → 해변 구간은 삭제됐는지 확인
        self.assertFalse(
            ItineraryRoute.objects.filter(
                from_item=self.items[1],
                to_item=self.items[2],
            ).exists()
        )

        # 새로운 해변 → 카페 구간이 생성됐는지 확인
        self.assertTrue(
            ItineraryRoute.objects.filter(
                from_item=self.items[2],
                to_item=self.items[0],
            ).exists()
        )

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

        for order, name in enumerate(
            ["카페", "식당", "해변"], start=1
        ):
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

        routes = list(
            ItineraryRoute.objects.order_by(
                "from_item__order"
            )
        )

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