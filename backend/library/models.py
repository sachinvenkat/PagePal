import uuid

from django.conf import settings
from django.db import models


def default_study_days():
    return [0, 1, 2, 3, 4]


class Document(models.Model):
    class SourceType(models.TextChoices):
        PDF = "pdf", "PDF"
        ARTICLE = "article", "Article"

    class Status(models.TextChoices):
        READY = "ready", "Ready"
        FAILED = "failed", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="documents",
    )
    source_type = models.CharField(max_length=12, choices=SourceType.choices)
    status = models.CharField(
        max_length=12,
        choices=Status.choices,
        default=Status.READY,
    )
    title = models.CharField(max_length=300)
    url = models.URLField(max_length=2000, blank=True)
    file = models.FileField(upload_to="documents/%Y/%m/", blank=True)
    content = models.TextField(blank=True)
    total_units = models.PositiveIntegerField()
    completed_units = models.PositiveIntegerField(default=0)
    current_page = models.PositiveIntegerField(default=1)
    current_position = models.PositiveIntegerField(default=0)
    goal_mode = models.CharField(
        max_length=20,
        default="minutes_per_day",
        choices=(
            ("minutes_per_day", "Minutes per day"),
            ("units_per_day", "Pages or words per day"),
            ("finish_by", "Finish by date"),
        ),
    )
    goal_minutes_per_day = models.PositiveSmallIntegerField(default=30)
    goal_units_per_day = models.PositiveSmallIntegerField(default=8)
    goal_target_date = models.DateField(null=True, blank=True)
    study_days = models.JSONField(default=default_study_days)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-updated_at",)
        indexes = [models.Index(fields=("owner", "-updated_at"))]


class ReadingSession(models.Model):
    document = models.ForeignKey(
        Document,
        on_delete=models.CASCADE,
        related_name="sessions",
    )
    units_read = models.FloatField()
    active_minutes = models.FloatField()
    occurred_on = models.DateField()
    start_position = models.PositiveIntegerField(default=0)
    end_position = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("occurred_on", "created_at")


class Annotation(models.Model):
    document = models.ForeignKey(
        Document,
        on_delete=models.CASCADE,
        related_name="annotations",
    )
    selected_text = models.TextField()
    note = models.TextField(blank=True)
    page = models.PositiveIntegerField(null=True, blank=True)
    start_offset = models.PositiveIntegerField(null=True, blank=True)
    end_offset = models.PositiveIntegerField(null=True, blank=True)
    rectangles = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("created_at",)
