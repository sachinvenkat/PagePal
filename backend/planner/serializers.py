from rest_framework import serializers


class ReadingSessionInputSerializer(serializers.Serializer):
    units_read = serializers.FloatField(min_value=0)
    active_minutes = serializers.FloatField(min_value=0)
    occurred_on = serializers.DateField()


class ForecastInputSerializer(serializers.Serializer):
    unit = serializers.ChoiceField(choices=("pages", "words"))
    total_units = serializers.FloatField(min_value=0.01)
    completed_units = serializers.FloatField(min_value=0)
    today = serializers.DateField()
    sessions = ReadingSessionInputSerializer(many=True)
    goal_mode = serializers.ChoiceField(
        choices=("minutes_per_day", "units_per_day", "finish_by")
    )
    study_days = serializers.ListField(
        child=serializers.IntegerField(min_value=0, max_value=6),
        allow_empty=False,
    )
    minutes_per_day = serializers.FloatField(min_value=0.01, required=False)
    units_per_day = serializers.FloatField(min_value=0.01, required=False)
    target_date = serializers.DateField(required=False)

    def validate(self, attrs):
        if attrs["completed_units"] > attrs["total_units"]:
            raise serializers.ValidationError(
                {"completed_units": "Cannot exceed total_units."}
            )
        if len(attrs["study_days"]) != len(set(attrs["study_days"])):
            raise serializers.ValidationError(
                {"study_days": "Weekdays must not contain duplicates."}
            )
        return attrs
