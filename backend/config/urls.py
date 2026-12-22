from django.http import JsonResponse
from django.urls import path

from library.views import (
    ArticleImportView,
    AnnotationListCreateView,
    CurrentUserView,
    DocumentDetailView,
    DocumentFileView,
    DocumentForecastView,
    DocumentGoalView,
    DocumentListView,
    DocumentProgressView,
    LoginView,
    LogoutView,
    PdfUploadView,
    ReadingSessionListCreateView,
    RegisterView,
    csrf_cookie,
)
from planner.views import ForecastView

urlpatterns = [
    path("api/v1/health/", lambda request: JsonResponse({"status": "ok"})),
    path("api/v1/auth/csrf/", csrf_cookie, name="csrf-cookie"),
    path("api/v1/auth/register/", RegisterView.as_view(), name="register"),
    path("api/v1/auth/login/", LoginView.as_view(), name="login"),
    path("api/v1/auth/logout/", LogoutView.as_view(), name="logout"),
    path("api/v1/auth/me/", CurrentUserView.as_view(), name="current-user"),
    path("api/v1/documents/", DocumentListView.as_view(), name="document-list"),
    path("api/v1/documents/upload/", PdfUploadView.as_view(), name="pdf-upload"),
    path("api/v1/documents/import-url/", ArticleImportView.as_view(), name="article-import"),
    path(
        "api/v1/documents/<uuid:document_id>/",
        DocumentDetailView.as_view(),
        name="document-detail",
    ),
    path(
        "api/v1/documents/<uuid:document_id>/file/",
        DocumentFileView.as_view(),
        name="document-file",
    ),
    path(
        "api/v1/documents/<uuid:document_id>/progress/",
        DocumentProgressView.as_view(),
        name="document-progress",
    ),
    path(
        "api/v1/documents/<uuid:document_id>/sessions/",
        ReadingSessionListCreateView.as_view(),
        name="document-sessions",
    ),
    path(
        "api/v1/documents/<uuid:document_id>/annotations/",
        AnnotationListCreateView.as_view(),
        name="document-annotations",
    ),
    path(
        "api/v1/documents/<uuid:document_id>/goal/",
        DocumentGoalView.as_view(),
        name="document-goal",
    ),
    path(
        "api/v1/documents/<uuid:document_id>/forecast/",
        DocumentForecastView.as_view(),
        name="document-forecast",
    ),
    path("api/v1/planner/forecast/", ForecastView.as_view(), name="planner-forecast"),
]
