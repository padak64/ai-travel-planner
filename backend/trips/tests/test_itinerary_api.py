from datetime import date
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from trips.models import Place, TripPlace, ItineraryItem
from trips.services import create_trip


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
