from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.utils import timezone
from rest_framework import serializers

from library.models import Annotation, Document, ReadingSession


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=150)
    password = serializers.CharField(min_length=8, write_only=True)

    def validate_email(self, value):
        email = value.strip().lower()
        if get_user_model().objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return email

    def validate_password(self, value):
        validate_password(value)
        return value


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=150)
    password = serializers.CharField(write_only=True)


class ArticleImportSerializer(serializers.Serializer):
    url = serializers.URLField(max_length=2000)


class DocumentSummarySerializer(serializers.ModelSerializer):
    unit = serializers.SerializerMethodField()

    class Meta:
        model = Document
        fields = (
            "id",
            "source_type",
            "status",
            "title",
            "url",
            "total_units",
            "completed_units",
            "current_page",
            "current_position",
            "unit",
            "created_at",
            "updated_at",
        )

    def get_unit(self, document):
        return "pages" if document.source_type == Document.SourceType.PDF else "words"


class AnnotationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Annotation
        fields = (
            "id",
            "selected_text",
            "note",
            "page",
            "start_offset",
            "end_offset",
            "rectangles",
            "created_at",
        )
        read_only_fields = ("id", "created_at")


class ReadingSessionSerializer(serializers.ModelSerializer):
    class Meta:
        model = ReadingSession
        fields = (
            "id",
            "units_read",
            "active_minutes",
            "occurred_on",
            "start_position",
            "end_position",
            "created_at",
        )
        read_only_fields = ("id", "created_at")


class DocumentDetailSerializer(DocumentSummarySerializer):
    annotations = AnnotationSerializer(many=True, read_only=True)
    sessions = ReadingSessionSerializer(many=True, read_only=True)
    content = serializers.SerializerMethodField()
    goal_mode = serializers.CharField()
    goal_minutes_per_day = serializers.IntegerField()
    goal_units_per_day = serializers.IntegerField()
    goal_target_date = serializers.DateField(allow_null=True)
    study_days = serializers.ListField(child=serializers.IntegerField())

    class Meta(DocumentSummarySerializer.Meta):
        fields = DocumentSummarySerializer.Meta.fields + (
            "content",
            "annotations",
            "sessions",
            "goal_mode",
            "goal_minutes_per_day",
            "goal_units_per_day",
            "goal_target_date",
            "study_days",
        )

    def get_content(self, document):
        return document.content if document.source_type == Document.SourceType.ARTICLE else ""


class ProgressInputSerializer(serializers.Serializer):
    position = serializers.IntegerField(min_value=0)

    def validate_position(self, value):
        document = self.context["document"]
        if document.source_type == Document.SourceType.PDF:
            if not 1 <= value <= document.total_units:
                raise serializers.ValidationError("Page is outside this PDF.")
        elif value > document.total_units:
            raise serializers.ValidationError("Position is outside this article.")
        return value


class ReadingSessionInputSerializer(serializers.Serializer):
    active_minutes = serializers.FloatField(min_value=0.1, max_value=1440)
    start_position = serializers.IntegerField(min_value=0)
    end_position = serializers.IntegerField(min_value=0)

    def validate(self, attrs):
        document = self.context["document"]
        maximum = document.total_units
        if attrs["start_position"] > maximum or attrs["end_position"] > maximum:
            raise serializers.ValidationError("Session position exceeds document length.")
        if (
            document.source_type == Document.SourceType.PDF
            and (attrs["start_position"] < 1 or attrs["end_position"] < 1)
        ):
            raise serializers.ValidationError("PDF reading positions start at page one.")
        return attrs


class AnnotationInputSerializer(serializers.Serializer):
    selected_text = serializers.CharField(max_length=5000, trim_whitespace=True)
    note = serializers.CharField(max_length=10000, required=False, allow_blank=True)
    page = serializers.IntegerField(min_value=1, required=False)
    start_offset = serializers.IntegerField(min_value=0, required=False)
    end_offset = serializers.IntegerField(min_value=0, required=False)
    rectangles = serializers.ListField(
        child=serializers.DictField(),
        max_length=100,
        required=False,
    )

    def validate(self, attrs):
        document = self.context["document"]
        if document.source_type == Document.SourceType.PDF:
            if "page" not in attrs or attrs["page"] > document.total_units:
                raise serializers.ValidationError({"page": "A valid PDF page is required."})
            for rectangle in attrs.get("rectangles", []):
                if set(rectangle) != {"x", "y", "width", "height"}:
                    raise serializers.ValidationError(
                        {"rectangles": "Each highlight rectangle needs x, y, width, and height."}
                    )
                try:
                    values = {
                        key: float(value)
                        for key, value in rectangle.items()
                    }
                except (TypeError, ValueError) as exc:
                    raise serializers.ValidationError(
                        {"rectangles": "Highlight coordinates must be numeric."}
                    ) from exc
                if (
                    any(value < 0 or value > 1 for value in values.values())
                    or values["width"] <= 0
                    or values["height"] <= 0
                    or values["x"] + values["width"] > 1.01
                    or values["y"] + values["height"] > 1.01
                ):
                    raise serializers.ValidationError(
                        {"rectangles": "Highlight coordinates must fit inside the page."}
                    )
                rectangle.update(values)
        else:
            start = attrs.get("start_offset")
            end = attrs.get("end_offset")
            if start is None or end is None or end < start or end > len(document.content):
                raise serializers.ValidationError(
                    {"start_offset": "Article annotations need valid text offsets."}
                )
            if document.content[start:end] != attrs["selected_text"]:
                raise serializers.ValidationError(
                    {"selected_text": "The selected text does not match the article."}
                )
        return attrs


class GoalInputSerializer(serializers.Serializer):
    goal_mode = serializers.ChoiceField(
        choices=("minutes_per_day", "units_per_day", "finish_by")
    )
    goal_minutes_per_day = serializers.IntegerField(min_value=1, max_value=1440)
    goal_units_per_day = serializers.IntegerField(
        min_value=1,
        max_value=32767,
        required=False,
    )
    goal_target_date = serializers.DateField(required=False, allow_null=True)
    study_days = serializers.ListField(
        child=serializers.IntegerField(min_value=0, max_value=6),
        allow_empty=False,
    )

    def validate(self, attrs):
        if len(attrs["study_days"]) != len(set(attrs["study_days"])):
            raise serializers.ValidationError({"study_days": "Remove duplicate weekdays."})
        if attrs["goal_mode"] == "units_per_day" and not attrs.get("goal_units_per_day"):
            raise serializers.ValidationError(
                {"goal_units_per_day": "Set a pages-per-day or words-per-day target."}
            )
        if attrs["goal_mode"] == "finish_by":
            target = attrs.get("goal_target_date")
            if target is None or target < timezone.localdate():
                raise serializers.ValidationError(
                    {"goal_target_date": "Choose a finish date that is not in the past."}
                )
        return attrs
