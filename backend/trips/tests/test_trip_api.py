import uuid
from datetime import date
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from trips.models import Trip, TripDay, Country, Destination, TripDestination
from trips.services import create_trip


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
        original_day_ids = list(self.trip.days.values_list("id", flat=True))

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
            list(self.trip.days.order_by("day_number").values_list("id", flat=True))[
                :3
            ],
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

        country = Country.objects.create(
            code="KR",
            name_ko="대한민국",
            name_en="South Korea",
        )

        destination = Destination.objects.create(
            country=country,
            name_ko="서울",
            name_en="Seoul",
        )

        response = self.client.post(
            url,
            {
                "title": "제주 렌터카 여행",
                "start_date": "2027-01-10",
                "end_date": "2027-01-12",
                "default_transport_mode": "driving",
                "destination_ids": [str(destination.id)],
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

    def test_create_trip_with_multiple_destinations(self):
        country = Country.objects.create(
            code="JP",
            name_ko="일본",
            name_en="Japan",
        )

        osaka = Destination.objects.create(
            country=country,
            name_ko="오사카",
            name_en="Osaka",
        )

        kyoto = Destination.objects.create(
            country=country,
            name_ko="교토",
            name_en="Kyoto",
        )

        response = self.client.post(
            "/api/trips/",
            {
                "title": "겨울 일본 여행",
                "start_date": "2026-12-20",
                "end_date": "2026-12-22",
                "destination_ids": [
                    str(osaka.id),
                    str(kyoto.id),
                ],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

        trip = Trip.objects.get(id=response.data["id"])

        # 여행 날짜가 3개 생성되었는지
        self.assertEqual(trip.days.count(), 3)

        # 선택한 도시가 2개 저장되었는지
        trip_destinations = list(
            TripDestination.objects.filter(trip=trip).order_by("order")
        )

        self.assertEqual(len(trip_destinations), 2)

        # 선택 순서가 유지되는지
        self.assertEqual(trip_destinations[0].destination, osaka)
        self.assertEqual(trip_destinations[0].order, 0)

        self.assertEqual(trip_destinations[1].destination, kyoto)
        self.assertEqual(trip_destinations[1].order, 1)

    def test_create_trip_without_destinations(self):
        trip_count_before = Trip.objects.count()

        response = self.client.post(
            "/api/trips/",
            {
                "title": "여행지 없는 여행",
                "start_date": "2026-12-20",
                "end_date": "2026-12-22",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertIn("destination_ids", response.data)
        self.assertEqual(Trip.objects.count(), trip_count_before)

    def test_create_trip_with_duplicate_destinations(self):
        country = Country.objects.create(
            code="JP",
            name_ko="일본",
            name_en="Japan",
        )
        osaka = Destination.objects.create(
            country=country,
            name_ko="오사카",
            name_en="Osaka",
        )
        trip_count_before = Trip.objects.count()

        response = self.client.post(
            "/api/trips/",
            {
                "title": "일본 여행",
                "start_date": "2026-12-20",
                "end_date": "2026-12-22",
                "destination_ids": [
                    str(osaka.id),
                    str(osaka.id),
                ],
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertIn("destination_ids", response.data)
        self.assertEqual(Trip.objects.count(), trip_count_before)

    def test_create_trip_with_invalid_destination(self):
        import uuid

        trip_count_before = Trip.objects.count()

        response = self.client.post(
            "/api/trips/",
            {
                "title": "잘못된 여행지",
                "start_date": "2026-12-20",
                "end_date": "2026-12-22",
                "destination_ids": [str(uuid.uuid4())],
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertIn("destination_ids", response.data)
        self.assertEqual(Trip.objects.count(), trip_count_before)
