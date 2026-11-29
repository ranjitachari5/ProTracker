from django.urls import path
from .views import (
    RegisterView,
    LoginView,
    RefreshView,
    CurrentUserView,
    GoogleLoginView,
    GoogleDesktopLoginView,
)

urlpatterns = [
    path("register/", RegisterView.as_view(), name="register"),
    path("login/", LoginView.as_view(), name="login"),
    path("refresh/", RefreshView.as_view(), name="token_refresh"),
    path("me/", CurrentUserView.as_view(), name="current_user"),
    path("google/", GoogleLoginView.as_view(), name="google_login"),
    path(
        "google/desktop/",
        GoogleDesktopLoginView.as_view(),
        name="google_desktop_login",
    ),
]
