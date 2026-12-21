from django.http import JsonResponse
from django.urls import path

from planner.views import ForecastView

urlpatterns = [
    path("api/v1/health/", lambda request: JsonResponse({"status": "ok"})),
    path("api/v1/planner/forecast/", ForecastView.as_view(), name="planner-forecast"),
]
