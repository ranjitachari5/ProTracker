from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import (
    TokenObtainPairView,
    TokenRefreshView,
)

from .google_auth import (
    GoogleAuthError,
    authenticate_or_create_google_user,
    exchange_desktop_google_code,
    verify_google_id_token,
)
from .legal import PRIVACY_VERSION, TERMS_VERSION, get_current_legal_versions
from .models import UserConsent
from .serializers import (
    GoogleAuthSerializer,
    GoogleDesktopAuthSerializer,
    LegalConsentAcceptSerializer,
    RegisterSerializer,
    UserSerializer,
)
from .throttles import (
    GoogleAuthIPThrottle,
    LoginIPThrottle,
    LoginUsernameThrottle,
    RefreshIPThrottle,
    RegisterIPThrottle,
)


class RegisterView(generics.CreateAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]
    throttle_classes = [RegisterIPThrottle]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        refresh = RefreshToken.for_user(user)

        return Response({
            "user": UserSerializer(user).data,
            "refresh": str(refresh),
            "access": str(refresh.access_token),
        }, status=status.HTTP_201_CREATED)


class LoginView(TokenObtainPairView):
    permission_classes = [AllowAny]
    throttle_classes = [LoginIPThrottle, LoginUsernameThrottle]


class RefreshView(TokenRefreshView):
    permission_classes = [AllowAny]
    throttle_classes = [RefreshIPThrottle]


class CurrentUserView(generics.RetrieveAPIView):
    serializer_class = UserSerializer
    permission_classes = [IsAuthenticated]

    def get_object(self):
        return self.request.user


class GoogleLoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [GoogleAuthIPThrottle]

    def post(self, request):
        serializer = GoogleAuthSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            idinfo = verify_google_id_token(
                serializer.validated_data["credential"]
            )
            user, created = authenticate_or_create_google_user(idinfo)
        except GoogleAuthError as exc:
            return Response(
                {"detail": str(exc)},
                status=exc.status_code,
            )

        refresh = RefreshToken.for_user(user)
        return Response(
            {
                "user": UserSerializer(user).data,
                "refresh": str(refresh),
                "access": str(refresh.access_token),
                "created": created,
            },
            status=status.HTTP_200_OK,
        )


class GoogleDesktopLoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [GoogleAuthIPThrottle]

    def post(self, request):
        serializer = GoogleDesktopAuthSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            idinfo = exchange_desktop_google_code(
                code=serializer.validated_data["code"],
                code_verifier=serializer.validated_data["code_verifier"],
                redirect_uri=serializer.validated_data["redirect_uri"],
                nonce=serializer.validated_data["nonce"],
            )
            user, created = authenticate_or_create_google_user(idinfo)
        except GoogleAuthError as exc:
            return Response(
                {"detail": str(exc)},
                status=exc.status_code,
            )

        refresh = RefreshToken.for_user(user)
        return Response(
            {
                "user": UserSerializer(user).data,
                "refresh": str(refresh),
                "access": str(refresh.access_token),
                "created": created,
            },
            status=status.HTTP_200_OK,
        )


class LegalVersionsView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response(get_current_legal_versions(), status=status.HTTP_200_OK)


class AcceptLegalConsentView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = LegalConsentAcceptSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        UserConsent.objects.create(
            user=request.user,
            terms_accepted=True,
            privacy_accepted=True,
            terms_version=TERMS_VERSION,
            privacy_version=PRIVACY_VERSION,
        )
        return Response(UserSerializer(request.user).data, status=status.HTTP_200_OK)
