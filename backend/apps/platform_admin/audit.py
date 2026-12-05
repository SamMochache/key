"""Safe, centralized audit-event recording for KEY's control plane and identity flows."""

from apps.platform_admin.models import AuditLog


SAFE_METADATA_KEYS = {
    "outcome",
    "reason_code",
    "changed_fields",
    "source",
    "mode",
    "status",
    "setting_key",
    "method",
    "path",
    "count",
    "record_count",
    "file_size",
    "file_type",
}


def _safe_metadata(metadata):
    """Keep only operational metadata; never persist credentials or arbitrary payloads."""
    if not isinstance(metadata, dict):
        return {}

    safe = {}
    for key, value in metadata.items():
        if key not in SAFE_METADATA_KEYS:
            continue
        if key == "changed_fields" and isinstance(value, (list, tuple)):
            safe[key] = [
                str(item)[:80]
                for item in value
                if isinstance(item, str) and item[:1].isalpha()
            ][:30]
        elif isinstance(value, (str, int, float, bool)) or value is None:
            safe[key] = value[:200] if isinstance(value, str) else value
    return safe


def record_audit_event(
    *,
    action,
    resource_type,
    actor=None,
    school=None,
    resource_id="",
    metadata=None,
    request=None,
):
    """Create an append-only event with minimal request context and redacted metadata."""
    authenticated_actor = actor if getattr(actor, "is_authenticated", False) else None
    meta = getattr(request, "META", {}) if request is not None else {}

    return AuditLog.objects.create(
        actor=authenticated_actor,
        school=school,
        action=str(action)[:100],
        resource_type=str(resource_type)[:100],
        resource_id=str(resource_id or "")[:100],
        metadata=_safe_metadata(metadata),
        ip_address=(meta.get("REMOTE_ADDR") or None),
        user_agent=str(meta.get("HTTP_USER_AGENT") or "")[:512],
        request_id=(meta.get("HTTP_X_REQUEST_ID") or "")[:100],
    )
