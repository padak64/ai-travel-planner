from rest_framework import serializers

from .models import (
    ItineraryItem,
    Place,
    Trip,
    TripPlace,
    ItineraryRoute,
    Country,
    Destination,
)


class CountrySerializer(serializers.ModelSerializer):
    class Meta:
        model = Country
        fields = ["code", "name_ko", "name_en"]


class DestinationSerializer(serializers.ModelSerializer):
    country_code = serializers.CharField(
        source="country_id",
        read_only=True,
    )

    class Meta:
        model = Destination
        fields = [
            "id",
            "country_code",
            "name_ko",
            "name_en",
            "region_name",
            "latitude",
            "longitude",
            "is_featured",
        ]


class TripSerializer(serializers.ModelSerializer):
    destinations = serializers.SerializerMethodField()

    def get_destinations(self, trip):
        return [
            {
                "id": str(item.destination_id),
                "name_ko": item.destination.name_ko,
            }
            for item in trip.destinations.select_related("destination").all()
        ]

    destination_ids = serializers.PrimaryKeyRelatedField(
        queryset=Destination.objects.all(),
        many=True,
        write_only=True,
        required=True,
        allow_empty=False,
    )

    has_itinerary = serializers.BooleanField(read_only=True)

    class Meta:
        model = Trip
        fields = [
            "id",
            "title",
            "start_date",
            "end_date",
            "timezone",
            "default_transport_mode",
            "destination_ids",
            "destination_ids",
            "destinations",
            "has_itinerary",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "created_at",
            "updated_at",
        ]

    def validate(self, attrs):
        start_date = attrs.get(
            "start_date",
            getattr(self.instance, "start_date", None),
        )
        end_date = attrs.get(
            "end_date",
            getattr(self.instance, "end_date", None),
        )

        if start_date and end_date and end_date < start_date:
            raise serializers.ValidationError(
                {"end_date": "종료일은 시작일보다 빠를 수 없습니다."}
            )

        if self.instance is None and not attrs.get("destination_ids"):
            raise serializers.ValidationError(
                {"destination_ids": "여행지를 하나 이상 선택해 주세요."}
            )

        if self.instance is not None and "destination_ids" in attrs:
            raise serializers.ValidationError(
                {"destination_ids": "여행지 수정은 아직 지원하지 않습니다."}
            )

        destinations = attrs.get("destination_ids", [])

        destination_ids = [destination.pk for destination in destinations]

        if len(destination_ids) != len(set(destination_ids)):
            raise serializers.ValidationError(
                {"destination_ids": "같은 여행지를 중복 선택할 수 없습니다."}
            )

        return attrs


class TripPlaceSerializer(serializers.ModelSerializer):
    place = serializers.PrimaryKeyRelatedField(
        queryset=Place.objects.all(),
    )

    place_name = serializers.CharField(
        source="place.name",
        read_only=True,
    )

    latitude = serializers.FloatField(
        source="place.location.y",
        read_only=True,
        allow_null=True,
    )
    longitude = serializers.FloatField(
        source="place.location.x",
        read_only=True,
        allow_null=True,
    )

    kakao_place_id = serializers.CharField(
        source="place.kakao_place_id",
        read_only=True,
        allow_null=True,
    )

    class Meta:
        model = TripPlace
        fields = [
            "id",
            "place",
            "place_name",
            "latitude",
            "longitude",
            "kakao_place_id",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "created_at",
        ]


class ItineraryItemSerializer(serializers.ModelSerializer):
    trip_place = serializers.PrimaryKeyRelatedField(
        queryset=TripPlace.objects.all(),
    )

    place_name = serializers.CharField(
        source="trip_place.place.name",
        read_only=True,
    )

    latitude = serializers.FloatField(
        source="trip_place.place.location.y",
        read_only=True,
        allow_null=True,
    )
    longitude = serializers.FloatField(
        source="trip_place.place.location.x",
        read_only=True,
        allow_null=True,
    )

    class Meta:
        model = ItineraryItem
        fields = [
            "id",
            "trip_place",
            "place_name",
            "latitude",
            "longitude",
            "order",
            "start_time",
            "end_time",
            "time_mode",
            "duration_minutes",
            "notes",
        ]
        read_only_fields = ["id", "place_name"]

    def validate(self, attrs):
        start_time = attrs.get(
            "start_time",
            getattr(self.instance, "start_time", None),
        )
        end_time = attrs.get(
            "end_time",
            getattr(self.instance, "end_time", None),
        )
        time_mode = attrs.get(
            "time_mode",
            getattr(self.instance, "time_mode", "auto"),
        )
        duration_minutes = attrs.get(
            "duration_minutes",
            getattr(self.instance, "duration_minutes", None),
        )

        if duration_minutes is not None and duration_minutes <= 0:
            raise serializers.ValidationError(
                {"duration_minutes": "체류시간은 1분 이상이어야 합니다."}
            )

        if time_mode in ("fixed", "preferred") and start_time is None:
            raise serializers.ValidationError(
                {"start_time": "고정 또는 선호 시간에는 시작 시간이 필요합니다."}
            )

        if start_time is not None and end_time is not None and end_time <= start_time:
            raise serializers.ValidationError(
                {"end_time": "종료 시간은 시작 시간보다 늦어야 합니다."}
            )

        return attrs


class ItineraryRouteSyncSerializer(serializers.Serializer):
    pass


class ItineraryReorderSerializer(serializers.Serializer):
    item_ids = serializers.ListField(
        child=serializers.UUIDField(),
        allow_empty=True,
    )

    def validate_item_ids(self, value):
        if len(value) != len(set(value)):
            raise serializers.ValidationError("중복된 방문 일정 ID가 있습니다.")

        return value


class ItineraryRouteUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = ItineraryRoute
        fields = ["transport_mode"]


class DraftReservationSerializer(serializers.Serializer):
    trip_place_id = serializers.UUIDField()
    date = serializers.DateField()
    start_time = serializers.TimeField(input_formats=["%H:%M"])


class GenerateDraftSerializer(serializers.Serializer):
    reservation = DraftReservationSerializer(required=False)


class ItineraryItemTimeSerializer(serializers.Serializer):
    start_time = serializers.TimeField(
        allow_null=True,
        required=False,
        input_formats=["%H:%M"],
    )
    duration_minutes = serializers.IntegerField(
        min_value=1,
        allow_null=True,
        required=False,
    )

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError("예약 시각이나 체류시간을 입력해 주세요.")
        return attrs
