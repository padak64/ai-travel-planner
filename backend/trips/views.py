from rest_framework import viewsets, mixins, status, viewsets
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import ValidationError
from rest_framework.decorators import action
from rest_framework.response import Response
from django.db import transaction, IntegrityError
from django.shortcuts import get_object_or_404

from .models import ItineraryItem, Trip, TripDay, TripPlace, ItineraryRoute
from .serializers import (
    ItineraryItemSerializer,
    TripPlaceSerializer,
    TripSerializer,
    ItineraryRouteSyncSerializer,
    ItineraryReorderSerializer,
    ItineraryRouteUpdateSerializer,
)
from .services import create_trip, sync_trip_days, sync_itinerary_routes, reorder_itinerary_items


class TripViewSet(viewsets.ModelViewSet):
    serializer_class = TripSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Trip.objects.filter(
            user=self.request.user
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

        new_start_date = serializer.validated_data.get(
            "start_date", old_start_date
        )
        new_end_date = serializer.validated_data.get(
            "end_date", old_end_date
        )

        if new_start_date != old_start_date:
            raise ValidationError({
                "start_date": "시작일 변경은 아직 지원하지 않습니다."
            })

        if new_end_date < old_end_date:
            raise ValidationError({
                "end_date": "여행 기간 단축은 아직 지원하지 않습니다."
            })

        serializer.save()

        if new_end_date > old_end_date:
            sync_trip_days(trip)

class TripPlaceViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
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
            raise ValidationError({
                "place": "이미 여행에 추가한 장소입니다."
            })

        serializer.save(trip=trip)

class ItineraryItemViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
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
            ItineraryItem.objects
            .filter(day=day)
            .select_related("trip_place__place")
            .order_by("order")
        )

    def perform_create(self, serializer):
        day = self.get_day()
        trip_place = serializer.validated_data["trip_place"]
        order = serializer.validated_data["order"]

        if trip_place.trip_id != day.trip_id:
            raise ValidationError({
                "trip_place": "다른 여행에서 선택한 장소입니다."
            })

        if ItineraryItem.objects.filter(
            day=day,
            order=order,
        ).exists():
            raise ValidationError({
                "order": "이미 사용 중인 방문 순서입니다."
            })

        serializer.save(day=day)

    @action(detail=False, methods=["post"])
    def reorder(self, request, *args, **kwargs):
        day = self.get_day()

        serializer = ItineraryReorderSerializer(
            data=request.data
        )
        serializer.is_valid(raise_exception=True)

        items = reorder_itinerary_items(
            day=day,
            item_ids=serializer.validated_data["item_ids"],
        )

        return Response({
            "message": "방문 순서가 변경되었습니다.",
            "items": ItineraryItemSerializer(
                items,
                many=True,
            ).data,
        })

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

    @action(detail=False, methods=["post"])
    def sync(self, request, *args, **kwargs):
        day = self.get_day()
        routes = sync_itinerary_routes(day)

        return Response({
            "route_count": len(routes),
            "message": "이동 구간이 동기화되었습니다.",
        })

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

            route.save(update_fields=[
                "transport_mode",
                "duration_minutes",
                "distance_meters",
                "provider",
                "fetched_at",
            ])

        return Response(
            ItineraryRouteUpdateSerializer(route).data
        )