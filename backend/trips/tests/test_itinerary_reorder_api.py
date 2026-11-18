from datetime import date
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from trips.models import Place, TripPlace, ItineraryItem, ItineraryRoute
from trips.services import create_trip, sync_itinerary_routes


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
            {"item_ids": [str(item.id) for item in self.items]},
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
        self.assertTrue(ItineraryRoute.objects.filter(pk=route.pk).exists())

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
