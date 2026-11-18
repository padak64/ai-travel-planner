from django.urls import path

from .views import RegistrationView, CSRFView, LoginView, CurrentAccountView

app_name = "accounts"

urlpatterns = [
    path("register/", RegistrationView.as_view(), name="register"),
    path("csrf/", CSRFView.as_view(), name="csrf"),
    path("login/", LoginView.as_view(), name="login"),
    path("current/", CurrentAccountView.as_view(), name="current"),
]
