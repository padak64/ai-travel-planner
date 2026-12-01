from datetime import date, time
from django.contrib.auth import get_user_model
from django.urls import reverse
from django.core import signing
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

    def test_generate_draft_again_preserves_edited_visit(self):
        url = reverse("trip-generate-draft", kwargs={"pk": self.trip.id})
        target_day = self.trip.days.get(day_number=2)

        first_response = self.client.post(url, {}, format="json")

        self.assertEqual(first_response.status_code, status.HTTP_201_CREATED)
        self.assertIs(first_response.data["created"], True)

        visits = ItineraryItem.objects.filter(day__trip=self.trip)
        visit = visits.get(trip_place=self.trip_place)
        visit.day = target_day
        visit.save(update_fields=["day"])

        second_response = self.client.post(url, {}, format="json")

        self.assertEqual(second_response.status_code, status.HTTP_200_OK)
        self.assertIs(second_response.data["created"], False)
        self.assertEqual(visits.count(), 1)
        visit.refresh_from_db()
        self.assertEqual(visit.day_id, target_day.id)

    def test_move_to_day_with_same_place_requires_confirmation(self):
        target_day = self.trip.days.get(day_number=2)
        visit = ItineraryItem.objects.create(
            day=self.day,
            trip_place=self.trip_place,
            order=1,
        )
        ItineraryItem.objects.create(
            day=target_day,
            trip_place=self.trip_place,
            order=1,
        )
        url = reverse(
            "itinerary-item-move",
            kwargs={
                "trip_id": self.trip.id,
                "day_id": self.day.id,
                "pk": visit.id,
            },
        )
        payload = {"target_day_id": str(target_day.id)}

        response = self.client.post(url, payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["code"], "duplicate_visit")
        visit.refresh_from_db()
        self.assertEqual(visit.day_id, self.day.id)

        confirmed_response = self.client.post(
            url,
            {**payload, "confirm_duplicate": True},
            format="json",
        )

        self.assertEqual(confirmed_response.status_code, status.HTTP_200_OK)
        visit.refresh_from_db()
        self.assertEqual(visit.day_id, target_day.id)
        self.assertEqual(visit.order, 2)

    def test_saving_the_same_search_result_twice_keeps_one_trip_place(self):
        url = reverse("trip-save-place", kwargs={"pk": self.trip.id})

        # 장소 검색 API가 발급하는 형식으로 테스트용 토큰을 만든다.
        token = signing.dumps(
            {
                "trip_id": str(self.trip.id),
                "place": {
                    "id": "123456789",
                    "name": "경복궁",
                    "address": "서울 종로구 사직로 161",
                    "longitude": "126.9770",
                    "latitude": "37.5796",
                },
            },
            salt="trips.kakao-place",
        )

        first = self.client.post(url, {"save_token": token}, format="json")
        second = self.client.post(url, {"save_token": token}, format="json")

        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(first.data["id"], second.data["id"])
        self.assertEqual(
            TripPlace.objects.filter(
                trip=self.trip,
                place__kakao_place_id="123456789",
            ).count(),
            1,
        )

    def test_deleting_a_saved_place_in_use_preserves_the_place_and_visit(self):
        visit = ItineraryItem.objects.create(
            day=self.day,
            trip_place=self.trip_place,
            order=1,
        )
        url = reverse(
            "trip-place-detail",
            kwargs={"trip_id": self.trip.id, "pk": self.trip_place.id},
        )

        response = self.client.delete(url)

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(TripPlace.objects.filter(pk=self.trip_place.id).exists())
        self.assertTrue(
            ItineraryItem.objects.filter(
                pk=visit.id,
                trip_place=self.trip_place,
            ).exists(),
        )

    def test_timeline_suggestion_only_changes_order_when_applied(self):
        beach = ItineraryItem.objects.create(
            day=self.day,
            trip_place=self.trip_place,
            order=1,
            duration_minutes=60,
        )
        cafe_place = TripPlace.objects.create(
            trip=self.trip,
            place=Place.objects.create(name="카페"),
        )
        museum_place = TripPlace.objects.create(
            trip=self.trip,
            place=Place.objects.create(name="미술관"),
        )
        cafe = ItineraryItem.objects.create(
            day=self.day,
            trip_place=cafe_place,
            order=2,
            duration_minutes=60,
        )
        museum = ItineraryItem.objects.create(
            day=self.day,
            trip_place=museum_place,
            order=3,
            duration_minutes=60,
            time_mode=ItineraryItem.TimeMode.FIXED,
            start_time=time(11, 30),
        )

        day_kwargs = {"trip_id": self.trip.id, "day_id": self.day.id}
        preview_url = reverse("itinerary-timeline-preview", kwargs=day_kwargs)
        reorder_url = reverse("itinerary-item-reorder", kwargs=day_kwargs)

        # 10시에 시작하면 카페를 예약 뒤로 옮기는 안이 나온다.
        preview = self.client.get(preview_url, {"start_time": "10:00"})
        self.assertEqual(preview.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(preview.data["code"], "fixed_start_conflict")
        self.assertEqual(preview.data["delay_minutes"], 70)

        suggestion = preview.data["suggestion"]
        self.assertIsNotNone(suggestion)
        suggested_ids = [str(beach.pk), str(museum.pk), str(cafe.pk)]
        self.assertEqual(suggestion["item_ids"], suggested_ids)

        # 10시 15분에 출발하면 순서를 바꿔도 예약에 늦는다.
        late_preview = self.client.get(preview_url, {"start_time": "10:15"})
        self.assertEqual(late_preview.status_code, status.HTTP_409_CONFLICT)
        self.assertIsNone(late_preview.data["suggestion"])

        # 미리보기 두 번을 요청해도 DB에는 원래 순서가 남아 있다.
        saved_ids = self.day.items.order_by("order").values_list("pk", flat=True)
        self.assertEqual(list(saved_ids), [beach.pk, cafe.pk, museum.pk])

        # 화면에서 ‘이 순서 적용’을 눌렀을 때와 같은 요청이다.
        applied = self.client.post(
            reorder_url,
            {"item_ids": suggestion["item_ids"]},
            format="json",
        )
        self.assertEqual(applied.status_code, status.HTTP_200_OK)

        recalculated = self.client.get(preview_url, {"start_time": "10:00"})
        self.assertEqual(recalculated.status_code, status.HTTP_200_OK)
        visits = recalculated.data["visits"]
        self.assertEqual([visit["item_id"] for visit in visits], suggested_ids)
        self.assertEqual(visits[1]["start_minute"], 11 * 60 + 30)
        self.assertTrue(visits[1]["is_fixed"])
