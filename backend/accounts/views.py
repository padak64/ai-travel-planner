from django.contrib.auth import authenticate, login, logout
from django.middleware.csrf import get_token
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from rest_framework import status
from rest_framework.authentication import SessionAuthentication
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import AccountSerializer, LoginSerializer, RegistrationSerializer


@method_decorator(never_cache, name="dispatch")
@method_decorator(csrf_protect, name="dispatch")
class PublicAccountView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]


class CSRFView(PublicAccountView):
    def get(self, request):
        return Response({"csrfToken": get_token(request)})


class RegistrationView(PublicAccountView):
    def post(self, request):
        serializer = RegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(AccountSerializer(user).data, status=status.HTTP_201_CREATED)


class LoginView(PublicAccountView):
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = authenticate(request, **serializer.validated_data)
        if user is None:
            return Response(
                {"detail": "이메일 또는 비밀번호를 확인해 주세요."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        login(request, user)
        return Response(
            {"user": AccountSerializer(user).data, "csrfToken": get_token(request)}
        )


@method_decorator(never_cache, name="dispatch")
class SessionAccountView(APIView):
    authentication_classes = [SessionAuthentication]
    permission_classes = [IsAuthenticated]


class LogoutView(SessionAccountView):
    def post(self, request):
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(SessionAccountView):
    def get(self, request):
        return Response(AccountSerializer(request.user).data)
