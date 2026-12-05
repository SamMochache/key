from django.core.exceptions import ValidationError
from django.test import SimpleTestCase, TestCase
from types import SimpleNamespace

from apps.platform_admin.audit import _safe_metadata, record_audit_event
from apps.platform_admin.models import AuditLog


class AuditMetadataSafetyTests(SimpleTestCase):
    def test_only_allowlisted_operational_metadata_is_retained(self):
        metadata = _safe_metadata({
            "outcome": "success",
            "changed_fields": ["first_name", "last_name"],
            "email": "student@example.com",
            "password": "never-store-this",
            "access_token": "secret-token",
            "value": "arbitrary setting value",
        })

        self.assertEqual(metadata, {
            "outcome": "success",
            "changed_fields": ["first_name", "last_name"],
        })

    def test_non_dictionary_metadata_is_discarded(self):
        self.assertEqual(_safe_metadata("password=secret"), {})


class AuditLogImmutabilityTests(TestCase):
    def test_existing_audit_log_cannot_be_updated_or_deleted(self):
        event = AuditLog.objects.create(
            action="TEST_EVENT",
            resource_type="test",
            metadata={"outcome": "success"},
        )

        event.action = "ALTERED_EVENT"
        with self.assertRaises(ValidationError):
            event.save()

        with self.assertRaises(ValidationError):
            event.delete()


class AuditUserAgentFallbackTests(TestCase):
    def test_audit_event_without_user_agent_header_stores_empty_string(self):
        event = record_audit_event(
            action="INSTITUTION_VIEWED",
            resource_type="school",
            resource_id="school-1",
            request=SimpleNamespace(META={"REMOTE_ADDR": "127.0.0.1"}),
        )

        self.assertEqual(event.user_agent, "")

    def test_model_normalizes_explicit_null_user_agent(self):
        event = AuditLog.objects.create(
            action="TEST_EVENT",
            resource_type="test",
            user_agent=None,
        )

        self.assertEqual(event.user_agent, "")
