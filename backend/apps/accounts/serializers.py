from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from .models import UserProfile

User = get_user_model()


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(
        write_only=True,
        validators=[validate_password]
    )

    class Meta:
        model = User
        fields = ["id", "username", "email", "password"]
        read_only_fields = ["id"]

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("Email already registered.")
        return value

    def create(self, validated_data):
        user = User.objects.create_user(**validated_data)
        UserProfile.objects.get_or_create(user=user)
        return user


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "username", "email", "first_name", "last_name"]
        read_only_fields = fields


class GoogleAuthSerializer(serializers.Serializer):
    credential = serializers.CharField(write_only=True, allow_blank=False)


class GoogleDesktopAuthSerializer(serializers.Serializer):
    code = serializers.CharField(write_only=True, allow_blank=False)
    code_verifier = serializers.CharField(write_only=True, allow_blank=False)
    redirect_uri = serializers.CharField(write_only=True, allow_blank=False)
    nonce = serializers.CharField(write_only=True, allow_blank=False)