from datetime import date
from django.contrib.auth import get_user_model
from django.test import TestCase
from trips.models import Trip, Country, Destination, TripDestination


class TripDestinationModelTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            email="test@example.com",
            password="testpassword123",
        )

        self.trip = Trip.objects.create(
            user=self.user,
            title="아시아 여행",
            start_date=date(2026, 12, 20),
            end_date=date(2026, 12, 22),
        )

        self.korea = Country.objects.create(
            code="KR",
            name_ko="대한민국",
            name_en="South Korea",
        )
        self.japan = Country.objects.create(
            code="JP",
            name_ko="일본",
            name_en="Japan",
        )

        self.busan = Destination.objects.create(
            country=self.korea,
            name_ko="부산",
            name_en="Busan",
            is_featured=True,
        )
        self.tokyo = Destination.objects.create(
            country=self.japan,
            name_ko="도쿄",
            name_en="Tokyo",
        )

    def test_filter_destinations_by_country(self):
        """국가별 도시 조회"""

        results = Destination.objects.filter(country=self.korea)

        self.assertEqual(results.count(), 1)
        self.assertEqual(results.first(), self.busan)

    def test_filter_featured_destinations(self):
        """인기 여행지 조회"""

        results = Destination.objects.filter(is_featured=True)

        self.assertEqual(list(results), [self.busan])

    def test_trip_can_have_multiple_destinations(self):
        """하나의 여행에 여러 국가의 도시 추가"""

        TripDestination.objects.create(
            trip=self.trip,
            destination=self.busan,
            order=0,
        )
        TripDestination.objects.create(
            trip=self.trip,
            destination=self.tokyo,
            order=1,
        )

        results = list(self.trip.destinations.select_related("destination__country"))

        self.assertEqual(len(results), 2)
        self.assertEqual(
            results[0].destination.name_ko,
            "부산",
        )
        self.assertEqual(
            results[1].destination.country.code,
            "JP",
        )

    def test_destination_order(self):
        """선택한 여행지의 표시 순서 확인"""

        TripDestination.objects.create(
            trip=self.trip,
            destination=self.tokyo,
            order=1,
        )
        TripDestination.objects.create(
            trip=self.trip,
            destination=self.busan,
            order=0,
        )

        results = list(self.trip.destinations.all())

        self.assertEqual(
            [item.destination for item in results],
            [self.busan, self.tokyo],
        )
