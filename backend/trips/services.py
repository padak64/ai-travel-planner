from datetime import timedelta

from django.core.exceptions import ValidationError
from django.db import transaction
from rest_framework.exceptions import ValidationError as DRFValidationError

from .models import Trip, TripDay, ItineraryItem, ItineraryRoute


@transaction.atomic
def create_trip(*, user, validated_data):
    trip = Trip.objects.create(
        user=user,
        **validated_data,
    )

    total_days = (
        trip.end_date - trip.start_date
    ).days + 1

    trip_days = [
        TripDay(
            trip=trip,
            date=trip.start_date + timedelta(days=index),
            day_number=index + 1,
        )
        for index in range(total_days)
    ]

    TripDay.objects.bulk_create(trip_days)

    return trip

@transaction.atomic
def sync_trip_days(trip):
    existing_dates = set(
        trip.days.values_list("date", flat=True)
    )

    total_days = (
        trip.end_date - trip.start_date
    ).days + 1

    new_days = []

    for index in range(total_days):
        date = trip.start_date + timedelta(days=index)

        if date not in existing_dates:
            new_days.append(
                TripDay(
                    trip=trip,
                    date=date,
                    day_number=index + 1,
                )
            )

    TripDay.objects.bulk_create(new_days)

@transaction.atomic
def sync_itinerary_routes(day: TripDay):
    items = list(
        ItineraryItem.objects
        .filter(day=day)
        .order_by("order")
    )

    # 일정 변경 시 기존 이동 경로를 무효화
    ItineraryRoute.objects.filter(
        from_item__day=day,
    ).delete()

    routes = []

    for from_item, to_item in zip(items, items[1:]):
        if from_item.id == to_item.id:
            raise ValidationError(
                "출발 일정과 도착 일정이 같습니다."
            )

        if from_item.day_id != to_item.day_id:
            raise ValidationError(
                "서로 다른 날짜의 일정입니다."
            )

        if (
            from_item.trip_place.trip_id
            != day.trip_id
            or to_item.trip_place.trip_id
            != day.trip_id
        ):
            raise ValidationError(
                "다른 여행의 장소가 포함되어 있습니다."
            )

        routes.append(
            ItineraryRoute(
                from_item=from_item,
                to_item=to_item,
                transport_mode=(
                    ItineraryRoute.TransportMode.WALKING
                ),
            )
        )

    ItineraryRoute.objects.bulk_create(routes)

    return routes

@transaction.atomic
def reorder_itinerary_items(day: TripDay, item_ids: list):
    # 같은 날짜에 대한 순서 변경 요청을 직렬화
    TripDay.objects.select_for_update().get(pk=day.pk)

    items = list(
        ItineraryItem.objects
        .filter(day=day)
        .order_by("order")
    )

    existing_ids = {item.id for item in items}

    if len(item_ids) != len(items) or set(item_ids) != existing_ids:
        raise DRFValidationError(
            "해당 날짜의 모든 방문 일정 ID를 정확히 전달해야 합니다."
        )

    # 현재 방문 순서와 요청한 순서 비교
    current_ids = [item.id for item in items]

    if current_ids == item_ids:
        return items

    # 현재 최대 순서보다 큰 임시 번호를 사용
    max_order = max(
        (item.order for item in items),
        default=0,
    )

    item_map = {item.id: item for item in items}

    for index, item in enumerate(items, start=1):
        item.order = max_order + index
        item.save(update_fields=["order"])

    # 최종 순서 적용
    for index, item_id in enumerate(item_ids, start=1):
        item = item_map[item_id]
        item.order = index
        item.save(update_fields=["order"])

    # 순서 변경으로 기존 자동 계산 시간은 더 이상 유효하지 않음
    ItineraryItem.objects.filter(
        day=day,
        time_mode=ItineraryItem.TimeMode.AUTO,
    ).update(
        start_time=None,
        end_time=None,
    )

    # 기존 경로는 변경된 방문 순서와 맞지 않을 수 있음
    ItineraryRoute.objects.filter(
        from_item__day=day,
    ).delete()

    return list(
        ItineraryItem.objects
        .filter(day=day)
        .order_by("order")
    )