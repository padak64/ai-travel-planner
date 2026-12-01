import uuid

from django.conf import settings
from django.contrib.gis.db import models


# 국가 마스터 데이터
class Country(models.Model):
    code = models.CharField(
        max_length=2,
        primary_key=True,
    )

    name_ko = models.CharField(
        max_length=100,
    )

    name_en = models.CharField(
        max_length=100,
    )

    class Meta:
        ordering = ["name_ko"]

    def __str__(self):
        return self.name_ko


# 선택 가능한 여행지 마스터 데이터
class Destination(models.Model):
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    country = models.ForeignKey(
        Country,
        on_delete=models.PROTECT,
        related_name="destinations",
    )

    name_ko = models.CharField(max_length=100)
    name_en = models.CharField(max_length=100, blank=True)

    region_name = models.CharField(
        max_length=100,
        blank=True,
        default="",
    )

    latitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
    )

    longitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
    )

    is_featured = models.BooleanField(default=False)

    class Meta:
        ordering = ["name_ko"]

    def __str__(self):
        return f"{self.country.name_ko} - {self.name_ko}"


# 여행 기본 정보
class Trip(models.Model):
    class TransportMode(models.TextChoices):
        WALKING = "walking", "도보"
        TRANSIT = "transit", "대중교통"
        DRIVING = "driving", "자동차"
        CYCLING = "cycling", "자전거"

    default_transport_mode = models.CharField(
        max_length=10,
        choices=TransportMode.choices,
        default=TransportMode.TRANSIT,
    )

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="trips",
    )

    title = models.CharField(max_length=200)
    start_date = models.DateField()
    end_date = models.DateField()

    timezone = models.CharField(
        max_length=64,
        default="Asia/Seoul",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.title


# 여행에서 선택한 도시 및 지역
class TripDestination(models.Model):
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    trip = models.ForeignKey(
        Trip,
        on_delete=models.CASCADE,
        related_name="destinations",
    )

    destination = models.ForeignKey(
        Destination,
        on_delete=models.PROTECT,
        related_name="trip_destinations",
    )

    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "id"]

    def __str__(self):
        return f"{self.trip.title} - {self.destination.name_ko}"


# 여행 날짜
class TripDay(models.Model):
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    trip = models.ForeignKey(
        Trip,
        on_delete=models.CASCADE,
        related_name="days",
    )

    date = models.DateField()
    day_number = models.PositiveSmallIntegerField()

    class Meta:
        ordering = ["day_number"]
        constraints = [
            models.UniqueConstraint(
                fields=["trip", "date"],
                name="unique_trip_day_date",
            ),
            models.UniqueConstraint(
                fields=["trip", "day_number"],
                name="unique_trip_day_number",
            ),
        ]

    def __str__(self):
        return f"{self.trip.title} - Day {self.day_number}"


# 실제 장소
class Place(models.Model):
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    name = models.CharField(max_length=200)

    address = models.CharField(
        max_length=500,
        blank=True,
    )

    category = models.CharField(
        max_length=50,
        blank=True,
    )

    location = models.PointField(
        geography=True,
        srid=4326,
        null=True,
        blank=True,
    )

    kakao_place_id = models.CharField(
        max_length=100,
        unique=True,
        null=True,
        blank=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


# 사용자가 선택한 장소
class TripPlace(models.Model):
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    trip = models.ForeignKey(
        Trip,
        on_delete=models.CASCADE,
        related_name="selected_places",
    )

    place = models.ForeignKey(
        Place,
        on_delete=models.PROTECT,
        related_name="trip_selections",
    )

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["trip", "place"],
                name="unique_trip_selected_place",
            ),
        ]

    def __str__(self):
        return f"{self.trip.title} - {self.place.name}"


# 날짜별 방문 일정
class ItineraryItem(models.Model):
    class TimeMode(models.TextChoices):
        AUTO = "auto", "자동 계산"
        PREFERRED = "preferred", "사용자 선호"
        FIXED = "fixed", "고정 시간"

    start_time = models.TimeField(
        null=True,
        blank=True,
    )

    end_time = models.TimeField(
        null=True,
        blank=True,
    )

    time_mode = models.CharField(
        max_length=10,
        choices=TimeMode.choices,
        default=TimeMode.AUTO,
    )

    duration_minutes = models.PositiveIntegerField(
        null=True,
        blank=True,
    )

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    day = models.ForeignKey(
        TripDay,
        on_delete=models.CASCADE,
        related_name="items",
    )

    trip_place = models.ForeignKey(
        TripPlace,
        on_delete=models.PROTECT,
        related_name="itinerary_items",
    )

    order = models.PositiveIntegerField()

    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["order"]
        constraints = [
            models.UniqueConstraint(
                fields=["day", "order"],
                name="unique_itinerary_day_order",
            ),
        ]

    def __str__(self):
        return f"Day {self.day.day_number} - {self.trip_place.place.name}"


# 여행별 취향
class TripPreference(models.Model):
    class Pace(models.TextChoices):
        RELAXED = "relaxed", "여유롭게"
        NORMAL = "normal", "보통"
        PACKED = "packed", "빡빡하게"

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    trip = models.OneToOneField(
        Trip,
        on_delete=models.CASCADE,
        related_name="preference",
    )

    category_weights = models.JSONField(default=dict)

    pace = models.CharField(
        max_length=10,
        choices=Pace.choices,
        default=Pace.NORMAL,
    )

    notes = models.TextField(blank=True)

    def __str__(self):
        return f"{self.trip.title} - 여행 취향"


# 항공, 기차 등 예약 교통편
class TripTransport(models.Model):
    class TransportType(models.TextChoices):
        FLIGHT = "flight", "비행기"
        TRAIN = "train", "기차"
        BUS = "bus", "버스"
        FERRY = "ferry", "선박"
        OTHER = "other", "기타"

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    trip = models.ForeignKey(
        Trip,
        on_delete=models.CASCADE,
        related_name="transports",
    )

    transport_type = models.CharField(
        max_length=20,
        choices=TransportType.choices,
    )

    departure_place = models.CharField(max_length=255)
    arrival_place = models.CharField(max_length=255)

    departure_at = models.DateTimeField()
    arrival_at = models.DateTimeField()

    reference_number = models.CharField(
        max_length=100,
        blank=True,
    )

    class Meta:
        ordering = ["departure_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(arrival_at__gt=models.F("departure_at")),
                name="transport_arrival_after_departure",
            ),
        ]

    def __str__(self):
        return f"{self.departure_place} → {self.arrival_place}"


# 숙소
class TripAccommodation(models.Model):
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    trip = models.ForeignKey(
        Trip,
        on_delete=models.CASCADE,
        related_name="accommodations",
    )

    name = models.CharField(
        max_length=255,
        blank=True,
    )

    address = models.CharField(
        max_length=500,
        blank=True,
    )

    location = models.PointField(
        geography=True,
        srid=4326,
        null=True,
        blank=True,
    )

    check_in = models.DateField()
    check_out = models.DateField()

    is_booked = models.BooleanField(default=False)

    class Meta:
        ordering = ["check_in"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(check_out__gt=models.F("check_in")),
                name="accommodation_checkout_after_checkin",
            ),
        ]

    def __str__(self):
        return self.name or f"{self.trip.title} 숙소"


# 방문 장소 간 이동 경로
class ItineraryRoute(models.Model):
    class TransportMode(models.TextChoices):
        WALKING = "walking", "도보"
        TRANSIT = "transit", "대중교통"
        DRIVING = "driving", "자동차"
        CYCLING = "cycling", "자전거"

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    from_item = models.ForeignKey(
        ItineraryItem,
        on_delete=models.CASCADE,
        related_name="outgoing_routes",
    )

    to_item = models.ForeignKey(
        ItineraryItem,
        on_delete=models.CASCADE,
        related_name="incoming_routes",
    )

    transport_mode = models.CharField(
        max_length=20,
        choices=TransportMode.choices,
    )

    duration_minutes = models.PositiveIntegerField(
        null=True,
        blank=True,
    )

    distance_meters = models.PositiveIntegerField(
        null=True,
        blank=True,
    )

    provider = models.CharField(
        max_length=50,
        blank=True,
    )

    fetched_at = models.DateTimeField(
        null=True,
        blank=True,
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["from_item", "to_item"],
                name="unique_itinerary_route",
            ),
        ]

    def __str__(self):
        return f"{self.from_item} → {self.to_item}"


class TmapDailyUsage(models.Model):
    date = models.DateField(primary_key=True)
    attempts = models.PositiveIntegerField(default=0)
