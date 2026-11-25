from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    ItineraryItemViewSet,
    TripPlaceViewSet,
    TripViewSet,
    ItineraryRouteViewSet,
    CountryViewSet,
    DestinationViewSet,
)


router = DefaultRouter()
router.register("countries", CountryViewSet, basename="country")
router.register("destinations", DestinationViewSet, basename="destination")
router.register("", TripViewSet, basename="trip")


trip_place_list = TripPlaceViewSet.as_view(
    {
        "get": "list",
        "post": "create",
    }
)

itinerary_item_list = ItineraryItemViewSet.as_view(
    {
        "get": "list",
        "post": "create",
    }
)

itinerary_item_reorder = ItineraryItemViewSet.as_view(
    {
        "post": "reorder",
    }
)

itinerary_route_sync = ItineraryRouteViewSet.as_view(
    {
        "post": "sync",
    }
)

itinerary_route_transport = ItineraryRouteViewSet.as_view(
    {
        "patch": "transport",
    }
)

urlpatterns = [
    path(
        "<uuid:trip_id>/days/<uuid:day_id>/items/",
        itinerary_item_list,
        name="itinerary-item-list",
    ),
    path(
        "<uuid:trip_id>/days/<uuid:day_id>/items/reorder/",
        itinerary_item_reorder,
        name="itinerary-item-reorder",
    ),
    path(
        "<uuid:trip_id>/days/<uuid:day_id>/items/<uuid:pk>/",
        ItineraryItemViewSet.as_view({"delete": "destroy"}),
        name="itinerary-item-detail",
    ),
    path(
        "<uuid:trip_id>/days/<uuid:day_id>/items/<uuid:pk>/move/",
        ItineraryItemViewSet.as_view({"post": "move"}),
        name="itinerary-item-move",
    ),
    path(
        "<uuid:trip_id>/days/<uuid:day_id>/items/<uuid:pk>/time/",
        ItineraryItemViewSet.as_view({"patch": "update_time"}),
        name="itinerary-item-time",
    ),
    path(
        "<uuid:trip_id>/days/<uuid:day_id>/timeline-preview/",
        ItineraryItemViewSet.as_view({"get": "timeline_preview"}),
        name="itinerary-timeline-preview",
    ),
    path(
        "<uuid:trip_id>/places/",
        trip_place_list,
        name="trip-place-list",
    ),
    path(
        "<uuid:trip_id>/places/<uuid:pk>/",
        TripPlaceViewSet.as_view({"delete": "destroy"}),
        name="trip-place-detail",
    ),
    path(
        "<uuid:trip_id>/days/<uuid:day_id>/routes/",
        ItineraryRouteViewSet.as_view({"get": "list"}),
        name="itinerary-route-list",
    ),
    path(
        "<uuid:trip_id>/days/<uuid:day_id>/routes/sync/",
        itinerary_route_sync,
        name="itinerary-route-sync",
    ),
    path(
        "<uuid:trip_id>/days/<uuid:day_id>/routes/<uuid:pk>/transport/",
        itinerary_route_transport,
        name="itinerary-route-transport",
    ),
] + router.urls
