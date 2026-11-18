from rest_framework import serializers
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction


class RegistrationSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs):
        user = get_user_model()(email=attrs["email"])

        try:
            validate_password(attrs["password"], user=user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": exc.messages}) from exc

        return attrs

    def validate_email(self, value):
        user_model = get_user_model()
        email = user_model.objects.normalize_email(value)

        if user_model.objects.filter(email=email).exists():
            raise serializers.ValidationError("이미 사용 중인 이메일입니다.")

        return email

    def create(self, validated_data):
        user_model = get_user_model()

        try:
            with transaction.atomic():
                return user_model.objects.create_user(**validated_data)
        except IntegrityError as exc:
            if user_model.objects.filter(email=validated_data["email"]).exists():
                raise serializers.ValidationError(
                    {"email": "이미 사용 중인 이메일입니다."}
                ) from exc
            raise


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_email(self, value):
        return get_user_model().objects.normalize_email(value)
