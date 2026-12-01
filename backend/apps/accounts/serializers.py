from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from rest_framework import serializers

from .legal import PRIVACY_VERSION, TERMS_VERSION, get_user_consent_status
from .models import UserConsent, UserProfile

User = get_user_model()


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(
        write_only=True,
        validators=[validate_password]
    )
    terms_accepted = serializers.BooleanField(write_only=True, required=True)
    privacy_accepted = serializers.BooleanField(write_only=True, required=True)

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "password",
            "terms_accepted",
            "privacy_accepted",
        ]
        read_only_fields = ["id"]

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("Email already registered.")
        return value

    def validate_terms_accepted(self, value):
        if value is not True:
            raise serializers.ValidationError(
                "You must accept the Terms & Conditions to register."
            )
        return value

    def validate_privacy_accepted(self, value):
        if value is not True:
            raise serializers.ValidationError(
                "You must accept the Privacy Policy to register."
            )
        return value

    @transaction.atomic
    def create(self, validated_data):
        terms_accepted = validated_data.pop("terms_accepted")
        privacy_accepted = validated_data.pop("privacy_accepted")

        user = User.objects.create_user(**validated_data)
        UserProfile.objects.get_or_create(user=user)
        UserConsent.objects.create(
            user=user,
            terms_accepted=terms_accepted,
            privacy_accepted=privacy_accepted,
            terms_version=TERMS_VERSION,
            privacy_version=PRIVACY_VERSION,
        )
        return user


class UserSerializer(serializers.ModelSerializer):
    consent_status = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "consent_status",
        ]
        read_only_fields = fields

    def get_consent_status(self, obj):
        return get_user_consent_status(obj)


class LegalConsentAcceptSerializer(serializers.Serializer):
    terms_accepted = serializers.BooleanField(required=True)
    privacy_accepted = serializers.BooleanField(required=True)

    def validate_terms_accepted(self, value):
        if value is not True:
            raise serializers.ValidationError(
                "You must accept the Terms & Conditions."
            )
        return value

    def validate_privacy_accepted(self, value):
        if value is not True:
            raise serializers.ValidationError(
                "You must accept the Privacy Policy."
            )
        return value


class GoogleAuthSerializer(serializers.Serializer):
    credential = serializers.CharField(write_only=True, allow_blank=False)


class GoogleDesktopAuthSerializer(serializers.Serializer):
    code = serializers.CharField(write_only=True, allow_blank=False)
    code_verifier = serializers.CharField(write_only=True, allow_blank=False)
    redirect_uri = serializers.CharField(write_only=True, allow_blank=False)
    nonce = serializers.CharField(write_only=True, allow_blank=False)