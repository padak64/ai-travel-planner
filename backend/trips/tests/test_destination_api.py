from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase
from trips.models import Country, Destination


class DestinationAPITests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            email="test@example.com",
            password="testpassword123",
        )

        # self.client.force_authenticate(user=self.user)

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
            is_featured=True,
        )
        self.tokyo = Destination.objects.create(
            country=self.japan,
            name_ko="도쿄",
        )

    def test_country_list(self):
        response = self.client.get("/api/trips/countries/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 2)

    def test_filter_destinations_by_country(self):
        response = self.client.get(
            "/api/trips/destinations/",
            {"country": "JP"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["name_ko"], "도쿄")

    def test_search_destinations(self):
        response = self.client.get(
            "/api/trips/destinations/",
            {"country": "KR", "search": "부"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["name_ko"], "부산")

    def test_featured_destinations(self):
        response = self.client.get("/api/trips/destinations/featured/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["name_ko"], "부산")

    # def test_unauthenticated_user_cannot_access_destinations(self):
    #     self.client.force_authenticate(user=None)
    #     response = self.client.get("/api/trips/destinations/")
    #     self.assertIn(response.status_code, [401, 403])

    def test_unauthenticated_user_can_access_destinations(self):
        response = self.client.get("/api/trips/destinations/")
        self.assertEqual(response.status_code, 200)
