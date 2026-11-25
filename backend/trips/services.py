from datetime import timedelta

from django.core.exceptions import ValidationError
from django.db import transaction
from rest_framework.exceptions import ValidationError as DRFValidationError

from .models import (
    Trip,
    TripDay,
    ItineraryItem,
    ItineraryRoute,
    TripDestination,
    TripPlace,
)


@transaction.atomic
def create_trip(*, user, validated_data):
    destination_ids = validated_data.pop("destination_ids", [])

    trip = Trip.objects.create(
        user=user,
        **validated_data,
    )

    total_days = (trip.end_date - trip.start_date).days + 1

    trip_days = [
        TripDay(
            trip=trip,
            date=trip.start_date + timedelta(days=index),
            day_number=index + 1,
        )
        for index in range(total_days)
    ]

    TripDay.objects.bulk_create(trip_days)

    trip_destinations = [
        TripDestination(
            trip=trip,
            destination=destination,
            order=index,
        )
        for index, destination in enumerate(destination_ids)
    ]

    TripDestination.objects.bulk_create(trip_destinations)

    return trip


@transaction.atomic
def sync_trip_days(trip):
    existing_dates = set(trip.days.values_list("date", flat=True))

    total_days = (trip.end_date - trip.start_date).days + 1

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
        ItineraryItem.objects.filter(day=day)
        .select_related("trip_place")
        .order_by("order")
    )

    existing_routes = {
        (route.from_item_id, route.to_item_id): route
        for route in ItineraryRoute.objects.filter(from_item__day=day)
    }

    valid_pairs = set()
    routes_to_create = []

    for from_item, to_item in zip(items, items[1:]):
        if from_item.id == to_item.id:
            raise ValidationError("출발 일정과 도착 일정이 같습니다.")

        if from_item.day_id != to_item.day_id:
            raise ValidationError("서로 다른 날짜의 일정입니다.")

        if (
            from_item.trip_place.trip_id != day.trip_id
            or to_item.trip_place.trip_id != day.trip_id
        ):
            raise ValidationError("다른 여행의 장소가 포함되어 있습니다.")

        pair = (from_item.id, to_item.id)
        valid_pairs.add(pair)

        # 이미 존재하는 이동 구간은 그대로 유지
        if pair in existing_routes:
            continue

        # 새로운 이동 구간은 여행 기본 이동수단 적용
        routes_to_create.append(
            ItineraryRoute(
                from_item=from_item,
                to_item=to_item,
                transport_mode=day.trip.default_transport_mode,
            )
        )

    # 더 이상 연결되지 않는 구간만 삭제
    obsolete_route_ids = [
        route.id for pair, route in existing_routes.items() if pair not in valid_pairs
    ]

    if obsolete_route_ids:
        ItineraryRoute.objects.filter(id__in=obsolete_route_ids).delete()

    ItineraryRoute.objects.bulk_create(routes_to_create)

    return list(
        ItineraryRoute.objects.filter(from_item__day=day).order_by("from_item__order")
    )


@transaction.atomic
def reorder_itinerary_items(day: TripDay, item_ids: list):
    # 같은 날짜에 대한 순서 변경 요청을 직렬화
    TripDay.objects.select_for_update().get(pk=day.pk)

    items = list(ItineraryItem.objects.filter(day=day).order_by("order"))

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

    # 변경된 방문 순서에 맞춰 이동 구간 동기화
    sync_itinerary_routes(day)

    return list(ItineraryItem.objects.filter(day=day).order_by("order"))


@transaction.atomic
def generate_itinerary_draft(trip: Trip, *, reservation=None) -> bool:
    # 날짜 이동 API와 같은 PK 순서로 잠근다.
    days = list(TripDay.objects.select_for_update().filter(trip=trip).order_by("pk"))
    if not days:
        raise DRFValidationError("여행 날짜가 없어요.")

    if ItineraryItem.objects.filter(day__trip=trip).exists():
        return False

    places = list(
        TripPlace.objects.filter(trip=trip)
        .select_related("place")
        .order_by("created_at", "pk")
    )
    if not places:
        raise DRFValidationError("일정을 만들려면 장소를 먼저 담아 주세요.")

    reserved_place = None
    reserved_day = None

    if reservation is not None:
        reserved_place = next(
            (place for place in places if place.pk == reservation["trip_place_id"]),
            None,
        )
        reserved_day = next(
            (day for day in days if day.date == reservation["date"]),
            None,
        )

        if reserved_place is None:
            raise DRFValidationError({"detail": "이 여행에 담은 장소를 선택해 주세요."})
        if reserved_day is None:
            raise DRFValidationError({"detail": "여행 기간 안의 날짜를 선택해 주세요."})

        places.remove(reserved_place)

    # 좌표가 있는 장소는 가까운 장소부터 이어 붙이고,
    # 좌표가 없는 장소는 담은 순서대로 뒤에 붙인다.
    remaining = [place for place in places if place.place.location is not None]
    without_coordinates = [place for place in places if place.place.location is None]
    ordered_places = []

    if remaining:
        ordered_places.append(remaining.pop(0))

    while remaining:
        previous = ordered_places[-1].place.location
        nearest = min(
            remaining,
            key=lambda place: previous.distance(place.place.location),
        )
        remaining.remove(nearest)
        ordered_places.append(nearest)

    ordered_places.extend(without_coordinates)
    days.sort(key=lambda day: day.day_number)
    total_places = len(ordered_places) + int(reserved_place is not None)
    per_day, extra = divmod(total_places, len(days))
    day_counts = [per_day + int(index < extra) for index in range(len(days))]

    if reserved_day is not None:
        reserved_index = days.index(reserved_day)
        if day_counts[reserved_index] == 0:
            donor_index = day_counts.index(max(day_counts))
            day_counts[donor_index] -= 1
            day_counts[reserved_index] += 1

    items = []
    offset = 0

    for day, count in zip(days, day_counts):
        has_reservation = day == reserved_day

        if has_reservation:
            items.append(
                ItineraryItem(
                    day=day,
                    trip_place=reserved_place,
                    order=1,
                    time_mode=ItineraryItem.TimeMode.FIXED,
                    start_time=reservation["start_time"],
                )
            )

        flexible_count = count - int(has_reservation)
        day_places = ordered_places[offset : offset + flexible_count]
        items.extend(
            ItineraryItem(day=day, trip_place=place, order=order)
            for order, place in enumerate(day_places, start=1 + int(has_reservation))
        )
        offset += flexible_count

    ItineraryItem.objects.bulk_create(items)
    return True
