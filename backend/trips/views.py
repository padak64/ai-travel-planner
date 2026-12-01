import json
import os
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from uuid import UUID


from rest_framework import viewsets, mixins, status, viewsets, serializers
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.exceptions import ValidationError
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.exceptions import APIException
from django.db import transaction, IntegrityError
from django.db.models import Exists, Max, OuterRef
from django.db.models.deletion import ProtectedError
from django.shortcuts import get_object_or_404
from django.contrib.gis.geos import Point
from django.core import signing

from .models import (
    ItineraryItem,
    Trip,
    TripDay,
    TripPlace,
    ItineraryRoute,
    Country,
    Destination,
    TripDestination,
    Place,
)
from .serializers import (
    ItineraryItemSerializer,
    TripPlaceSerializer,
    TripSerializer,
    ItineraryRouteSyncSerializer,
    ItineraryReorderSerializer,
    ItineraryRouteUpdateSerializer,
    CountrySerializer,
    DestinationSerializer,
    GenerateDraftSerializer,
    ItineraryItemTimeSerializer,
)
from .services import (
    create_trip,
    sync_trip_days,
    sync_itinerary_routes,
    reorder_itinerary_items,
    generate_itinerary_draft,
)
from .scheduling import (
    FixedStartConflict,
    calculate_day_timeline,
    estimate_walking_minutes,
    move_previous_visit_after_fixed,
)
from .routing import fetch_tmap_walking_minutes


class CountryViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Country.objects.all()
    serializer_class = CountrySerializer
    permission_classes = [AllowAny]
    lookup_field = "code"


class DestinationViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = DestinationSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        queryset = Destination.objects.select_related("country")

        country = self.request.query_params.get("country")
        search = self.request.query_params.get("search")

        if country:
            queryset = queryset.filter(country_id=country.upper())

        if search:
            queryset = queryset.filter(name_ko__icontains=search)

        return queryset

    @action(detail=False, methods=["get"])
    def featured(self, request):
        queryset = self.get_queryset().filter(is_featured=True)
        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)


class TripViewSet(viewsets.ModelViewSet):
    serializer_class = TripSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        itinerary_items = ItineraryItem.objects.filter(day__trip_id=OuterRef("pk"))

        return Trip.objects.filter(user=self.request.user).annotate(
            has_itinerary=Exists(itinerary_items),
        )

    @action(detail=True, methods=["post"], url_path="generate-draft")
    def generate_draft(self, request, pk=None):
        trip = self.get_object()
        serializer = GenerateDraftSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        created = generate_itinerary_draft(
            trip,
            reservation=serializer.validated_data.get("reservation"),
        )

        return Response(
            {"created": created},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    @action(detail=True, methods=["get"], url_path="place-search")
    def place_search(self, request, pk=None):
        trip = self.get_object()
        query = request.query_params.get("q", "").strip()
        destination_id = request.query_params.get("destination_id", "")

        if not query:
            raise ValidationError({"q": "장소 이름을 입력해 주세요."})

        # 여행에 저장된 도시 중에서만 검색할 도시를 고른다.
        destination = get_object_or_404(
            TripDestination.objects.select_related("destination"),
            trip=trip,
            destination_id=self._parse_destination_id(destination_id),
        )

        api_key = os.getenv("KAKAO_REST_API_KEY")
        if not api_key:
            return Response(
                {"detail": "장소 검색 API 키가 설정되지 않았어요."},
                status=503,
            )

        params = urlencode(
            {
                "query": f"{destination.destination.name_ko} {query}",
                "size": 10,
            }
        )
        kakao_request = Request(
            f"https://dapi.kakao.com/v2/local/search/keyword.json?{params}",
            headers={"Authorization": f"KakaoAK {api_key}"},
        )

        try:
            with urlopen(kakao_request, timeout=5) as response:
                documents = json.load(response)["documents"]
        except (URLError, TimeoutError, ValueError, KeyError):
            return Response(
                {"detail": "장소 검색 결과를 불러오지 못했어요."},
                status=502,
            )

        results = []

        for place in documents:
            result = {
                "id": place["id"],
                "name": place["place_name"],
                "address": place["road_address_name"] or place["address_name"],
                "longitude": place["x"],
                "latitude": place["y"],
            }

            result["save_token"] = signing.dumps(
                {"trip_id": str(trip.pk), "place": result},
                salt="trips.kakao-place",
            )
            results.append(result)

        return Response(results)

    @action(detail=True, methods=["get"], url_path="days")
    def list_days(self, request, pk=None):
        trip = self.get_object()
        days = trip.days.order_by("day_number")

        return Response(
            [
                {
                    "id": str(day.pk),
                    "date": day.date.isoformat(),
                    "day_number": day.day_number,
                }
                for day in days
            ]
        )

    @action(detail=True, methods=["post"], url_path="save-place")
    def save_place(self, request, pk=None):
        trip = self.get_object()
        token = request.data.get("save_token")

        if not isinstance(token, str) or not token:
            raise ValidationError({"save_token": "담을 장소를 선택해 주세요."})

        try:
            selection = signing.loads(
                token,
                salt="trips.kakao-place",
                max_age=1800,
            )
        except signing.BadSignature:
            raise ValidationError({"save_token": "장소를 다시 검색해 주세요."})

        if selection["trip_id"] != str(trip.pk):
            raise ValidationError({"save_token": "이 여행에서 다시 검색해 주세요."})

        result = selection["place"]
        longitude = float(result["longitude"])
        latitude = float(result["latitude"])

        with transaction.atomic():
            place, _ = Place.objects.get_or_create(
                kakao_place_id=result["id"],
                defaults={
                    "name": result["name"],
                    "address": result["address"],
                    "location": Point(longitude, latitude, srid=4326),
                },
            )
            trip_place, created = TripPlace.objects.get_or_create(
                trip=trip,
                place=place,
            )

        return Response(
            TripPlaceSerializer(trip_place).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    @staticmethod
    def _parse_destination_id(value):
        from uuid import UUID

        try:
            return UUID(value)
        except ValueError:
            raise ValidationError(
                {"destination_id": "검색할 도시의 ID를 확인해 주세요."}
            )

    def perform_create(self, serializer):
        trip = create_trip(
            user=self.request.user,
            validated_data=serializer.validated_data,
        )
        serializer.instance = trip

    @transaction.atomic
    def perform_update(self, serializer):
        trip = serializer.instance

        old_start_date = trip.start_date
        old_end_date = trip.end_date

        new_start_date = serializer.validated_data.get("start_date", old_start_date)
        new_end_date = serializer.validated_data.get("end_date", old_end_date)

        if new_start_date != old_start_date:
            raise ValidationError(
                {"start_date": "시작일 변경은 아직 지원하지 않습니다."}
            )

        if new_end_date < old_end_date:
            raise ValidationError(
                {"end_date": "여행 기간 단축은 아직 지원하지 않습니다."}
            )

        serializer.save()

        if new_end_date > old_end_date:
            sync_trip_days(trip)

    @transaction.atomic
    def perform_destroy(self, instance):
        trip = Trip.objects.select_for_update().get(pk=instance.pk)

        # 일정 추가·이동과 겹치지 않도록 날짜를 먼저 잠근다.
        day_ids = list(
            TripDay.objects.select_for_update()
            .filter(trip=trip)
            .order_by("pk")
            .values_list("pk", flat=True)
        )

        ItineraryItem.objects.filter(day_id__in=day_ids).delete()
        trip.delete()


class TripPlaceInUse(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "일정에 들어간 장소예요. 일정에서 먼저 빼 주세요."


class TripPlaceViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = TripPlaceSerializer
    permission_classes = [IsAuthenticated]

    def get_trip(self):
        return get_object_or_404(
            Trip,
            pk=self.kwargs["trip_id"],
            user=self.request.user,
        )

    def get_queryset(self):
        trip = self.get_trip()

        return TripPlace.objects.filter(
            trip=trip,
        ).select_related("place")

    def perform_create(self, serializer):
        trip = self.get_trip()
        place = serializer.validated_data["place"]

        if TripPlace.objects.filter(
            trip=trip,
            place=place,
        ).exists():
            raise ValidationError({"place": "이미 여행에 추가한 장소입니다."})

        serializer.save(trip=trip)

    def perform_destroy(self, instance):
        try:
            instance.delete()
        except ProtectedError as error:
            raise TripPlaceInUse() from error


class ItineraryItemViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = ItineraryItemSerializer
    permission_classes = [IsAuthenticated]

    def get_day(self):
        return get_object_or_404(
            TripDay,
            pk=self.kwargs["day_id"],
            trip_id=self.kwargs["trip_id"],
            trip__user=self.request.user,
        )

    def get_queryset(self):
        day = self.get_day()

        return (
            ItineraryItem.objects.filter(day=day)
            .select_related("trip_place__place")
            .order_by("order")
        )

    @transaction.atomic
    def update_time(self, request, *args, **kwargs):
        serializer = ItineraryItemTimeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        day = self.get_day()
        TripDay.objects.select_for_update().get(pk=day.pk)
        item = self.get_object()

        data = serializer.validated_data
        update_fields = ["end_time"]

        # 시작 시각이나 체류시간이 바뀌면 종료 시각은 다시 계산한다.
        item.end_time = None

        if "start_time" in data:
            item.start_time = data["start_time"]
            item.time_mode = (
                ItineraryItem.TimeMode.FIXED
                if item.start_time is not None
                else ItineraryItem.TimeMode.AUTO
            )
            update_fields.extend(["start_time", "time_mode"])

        if "duration_minutes" in data:
            item.duration_minutes = data["duration_minutes"]
            update_fields.append("duration_minutes")

        item.save(update_fields=update_fields)

        return Response(self.get_serializer(item).data)

    def timeline_preview(self, request, *args, **kwargs):
        items = list(self.get_queryset())
        day = items[0].day if items else None
        start_time = serializers.TimeField(input_formats=["%H:%M"]).run_validation(
            request.query_params.get("start_time")
        )

        item_ids = [item.pk for item in items]
        route_by_pair = {
            (route.from_item_id, route.to_item_id): route
            for route in ItineraryRoute.objects.filter(
                from_item_id__in=item_ids,
                to_item_id__in=item_ids,
            )
        }

        def calculate_for_order(ordered_items):
            stays = []
            travel = []
            fixed_starts = {}
            estimated_stays = []
            travel_sources = []

            for index, item in enumerate(ordered_items):
                duration = item.duration_minutes
                estimated_stays.append(duration is None)
                stays.append(60 if duration is None else duration)

                if item.time_mode == ItineraryItem.TimeMode.FIXED:
                    if item.start_time is None:
                        raise ValidationError(
                            {
                                "detail": f"{item.trip_place.place.name}의 예약 시각이 비어 있어요."
                            }
                        )
                    fixed_starts[index] = (
                        item.start_time.hour * 60 + item.start_time.minute
                    )

                if index + 1 < len(ordered_items):
                    next_item = ordered_items[index + 1]

                    if item.trip_place.place_id == next_item.trip_place.place_id:
                        travel.append(0)
                        travel_sources.append("no_travel")
                        continue

                    route = route_by_pair.get((item.pk, next_item.pk))
                    saved_duration = route.duration_minutes if route else None

                    if saved_duration is not None:
                        travel.append(saved_duration)
                        travel_sources.append("saved")
                        continue

                    mode = (
                        route.transport_mode
                        if route
                        else day.trip.default_transport_mode
                    )
                    origin = item.trip_place.place.location
                    destination = next_item.trip_place.place.location

                    if (
                        mode == "walking"
                        and origin is not None
                        and destination is not None
                    ):
                        walking_minutes = fetch_tmap_walking_minutes(
                            origin, destination
                        )

                        if walking_minutes is not None:
                            travel.append(walking_minutes)
                            travel_sources.append("tmap")
                        else:
                            distance_meters = origin.transform(
                                5179, clone=True
                            ).distance(destination.transform(5179, clone=True))
                            travel.append(estimate_walking_minutes(distance_meters))
                            travel_sources.append("straight_line")
                    else:
                        travel.append(20)
                        travel_sources.append("fallback")

            timeline = calculate_day_timeline(
                start_time.hour * 60 + start_time.minute,
                stays,
                travel,
                fixed_start_minutes=fixed_starts,
            )

            return timeline, travel, fixed_starts, estimated_stays, travel_sources

        try:
            timeline, travel, fixed_starts, estimated_stays, travel_sources = (
                calculate_for_order(items)
            )
        except FixedStartConflict as error:
            item = items[error.visit_index]

            fixed_indices = {
                index
                for index, visit in enumerate(items)
                if visit.time_mode == ItineraryItem.TimeMode.FIXED
            }
            candidate_order = move_previous_visit_after_fixed(
                len(items), error.visit_index, fixed_indices
            )
            suggestion = None

            if candidate_order is not None:
                candidate_items = [items[index] for index in candidate_order]
                try:
                    calculate_for_order(candidate_items)
                except FixedStartConflict:
                    pass
                else:
                    suggestion = {
                        "item_ids": [str(visit.pk) for visit in candidate_items],
                        "place_names": [
                            visit.trip_place.place.name for visit in candidate_items
                        ],
                    }

            return Response(
                {
                    "code": "fixed_start_conflict",
                    "item_id": str(item.pk),
                    "delay_minutes": error.delay_minutes,
                    "detail": (
                        f"{item.trip_place.place.name} 예약에 "
                        f"{error.delay_minutes}분 늦어요."
                    ),
                    "suggestion": suggestion,
                },
                status=status.HTTP_409_CONFLICT,
            )
        except ValueError as error:
            raise ValidationError({"detail": str(error)}) from error

        visits = []
        for index, (item, (arrival, departure)) in enumerate(zip(items, timeline)):
            source = travel_sources[index] if index < len(travel_sources) else None
            visits.append(
                {
                    "item_id": str(item.pk),
                    "place_name": item.trip_place.place.name,
                    "start_minute": arrival,
                    "end_minute": departure,
                    "is_fixed": index in fixed_starts,
                    "stay_is_estimated": estimated_stays[index],
                    "travel_minutes_to_next": travel[index]
                    if index < len(travel)
                    else None,
                    "travel_to_next_source": source,
                    "travel_to_next_is_estimated": (
                        source in {"tmap", "straight_line", "fallback"}
                        if source is not None
                        else None
                    ),
                }
            )

        return Response(
            {
                "visits": visits,
                "end_minute": timeline[-1][1] if timeline else None,
            }
        )

    @transaction.atomic
    def perform_create(self, serializer):
        day = get_object_or_404(
            TripDay.objects.select_for_update(),
            pk=self.kwargs["day_id"],
            trip_id=self.kwargs["trip_id"],
            trip__user=self.request.user,
        )
        trip_place = serializer.validated_data["trip_place"]
        order = serializer.validated_data["order"]

        if trip_place.trip_id != day.trip_id:
            raise ValidationError({"trip_place": "다른 여행에서 선택한 장소입니다."})

        if ItineraryItem.objects.filter(
            day=day,
            order=order,
        ).exists():
            raise ValidationError({"order": "이미 사용 중인 방문 순서입니다."})

        serializer.save(day=day)

    @action(detail=False, methods=["post"])
    def reorder(self, request, *args, **kwargs):
        day = self.get_day()

        serializer = ItineraryReorderSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        items = reorder_itinerary_items(
            day=day,
            item_ids=serializer.validated_data["item_ids"],
        )

        return Response(
            {
                "message": "방문 순서가 변경되었습니다.",
                "items": ItineraryItemSerializer(
                    items,
                    many=True,
                ).data,
            }
        )

    @transaction.atomic
    def move(self, request, *args, **kwargs):
        source_day = self.get_day()

        try:
            target_day_id = UUID(str(request.data.get("target_day_id")))
        except ValueError:
            raise ValidationError({"target_day_id": "옮길 날짜를 선택해 주세요."})

        if target_day_id == source_day.pk:
            raise ValidationError({"target_day_id": "다른 날짜를 선택해 주세요."})

        # 두 날짜를 같은 순서로 잠가 반대 방향의 이동 요청도 순차 처리한다.
        days = {
            day.pk: day
            for day in TripDay.objects.select_for_update()
            .filter(trip_id=source_day.trip_id, pk__in=[source_day.pk, target_day_id])
            .order_by("pk")
        }
        target_day = days.get(target_day_id)
        if target_day is None:
            raise ValidationError({"target_day_id": "이 여행의 날짜를 선택해 주세요."})

        item = self.get_object()

        has_same_place = target_day.items.filter(
            trip_place_id=item.trip_place_id,
        ).exists()

        if has_same_place and request.data.get("confirm_duplicate") is not True:
            return Response(
                {
                    "code": "duplicate_visit",
                    "detail": (
                        f"{target_day.day_number}일차에 이미 "
                        f"{item.trip_place.place.name} 방문이 있어요. "
                        "그래도 옮길까요?"
                    ),
                },
                status=409,
            )

        last_order = target_day.items.aggregate(last=Max("order"))["last"]

        item.day = target_day
        item.order = (last_order or 0) + 1
        item.save(update_fields=["day", "order"])

        sync_itinerary_routes(source_day)
        sync_itinerary_routes(target_day)

        return Response(self.get_serializer(item).data)


class ItineraryRouteViewSet(viewsets.GenericViewSet):
    serializer_class = ItineraryRouteSyncSerializer
    permission_classes = [IsAuthenticated]

    def get_day(self):
        return get_object_or_404(
            TripDay,
            pk=self.kwargs["day_id"],
            trip_id=self.kwargs["trip_id"],
            trip__user=self.request.user,
        )

    def get_queryset(self):
        day = self.get_day()

        return ItineraryRoute.objects.filter(
            from_item__day=day,
            to_item__day=day,
        )

    def list(self, request, *args, **kwargs):
        return Response(
            [
                {
                    "id": str(route.pk),
                    "from_item": str(route.from_item_id),
                    "to_item": str(route.to_item_id),
                    "transport_mode": route.transport_mode,
                    "transport_mode_label": route.get_transport_mode_display(),
                }
                for route in self.get_queryset()
            ]
        )

    @action(detail=False, methods=["post"])
    def sync(self, request, *args, **kwargs):
        day = self.get_day()
        routes = sync_itinerary_routes(day)

        return Response(
            {
                "route_count": len(routes),
                "message": "이동 구간이 동기화되었습니다.",
                "routes": [
                    {
                        "id": str(route.pk),
                        "from_item": str(route.from_item_id),
                        "to_item": str(route.to_item_id),
                        "transport_mode": route.transport_mode,
                        "transport_mode_label": route.get_transport_mode_display(),
                    }
                    for route in routes
                ],
            }
        )

    @action(detail=True, methods=["patch"])
    def transport(self, request, *args, **kwargs):
        route = self.get_object()

        serializer = ItineraryRouteUpdateSerializer(
            route,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)

        new_mode = serializer.validated_data.get(
            "transport_mode",
            route.transport_mode,
        )

        if new_mode != route.transport_mode:
            route.transport_mode = new_mode
            route.duration_minutes = None
            route.distance_meters = None
            route.provider = ""
            route.fetched_at = None

            route.save(
                update_fields=[
                    "transport_mode",
                    "duration_minutes",
                    "distance_meters",
                    "provider",
                    "fetched_at",
                ]
            )

        return Response(ItineraryRouteUpdateSerializer(route).data)
