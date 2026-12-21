from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from planner.engine import ReadingGoal, ReadingSession, forecast_completion
from planner.serializers import ForecastInputSerializer


class ForecastView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = ForecastInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        goal = ReadingGoal(
            mode=data["goal_mode"],
            study_days=tuple(data["study_days"]),
            minutes_per_day=data.get("minutes_per_day"),
            units_per_day=data.get("units_per_day"),
            target_date=data.get("target_date"),
        )
        sessions = [
            ReadingSession(
                units_read=session["units_read"],
                active_minutes=session["active_minutes"],
                occurred_on=session["occurred_on"],
            )
            for session in data["sessions"]
        ]

        try:
            result = forecast_completion(
                total_units=data["total_units"],
                completed_units=data["completed_units"],
                sessions=sessions,
                goal=goal,
                today=data["today"],
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response({"unit": data["unit"], **result})
