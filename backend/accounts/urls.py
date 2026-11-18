from django.urls import path

from .views import RegistrationView, CSRFView

app_name = "accounts"

urlpatterns = [
    path("register/", RegistrationView.as_view(), name="register"),
    path("csrf/", CSRFView.as_view(), name="csrf"),
]
