# KEY PostgreSQL Row-Level Security (RLS) Design

**Status:** Design proposal — no policies or production database changes have been applied.

## 1. Objective

KEY currently uses one shared Neon PostgreSQL database for multiple institutions. Application-level Django queryset and permission checks provide the primary tenant boundary. PostgreSQL RLS should add a second enforcement layer so that a missed queryset filter cannot expose another institution's rows.

RLS must not replace the existing DRF authorization, object permissions, serializer validation, or audit logging.

## 2. Current deployment constraints

The current Django settings parse one `DATABASE_URL`, use `conn_max_age=0`, and enable SSL. The database may be reached through Neon pooled or direct endpoints. The runtime connection's actual PostgreSQL role, ownership privileges, pooler mode, and migration path must be confirmed before enabling policies.

Django currently resolves the user's role and school through authenticated profile records. JWT authentication occurs inside DRF view dispatch, after Django middleware has run. Therefore, a tenant context cannot safely be assumed to exist at the start of every request.

## 3. Required database roles

Use separate PostgreSQL credentials:

- **Migration/owner role:** owns schema objects and applies migrations. It is never used to serve application requests.
- **Runtime role:** used by Vercel/Django for ordinary requests. It must not own tenant tables, must not be superuser, and must have `NOBYPASSRLS`.
- **Read-only/operations role (optional):** used for approved diagnostics and support tasks, with explicitly scoped privileges.

Do not enable RLS and assume it is effective while the application connects as the table owner or a role with `BYPASSRLS`. PostgreSQL table owners normally bypass RLS unless row security is forced.

## 4. Request-scoped tenant context

The proposed policy context uses transaction-local PostgreSQL settings:

- `app.user_id`: authenticated application user ID.
- `app.school_id`: institution ID for an institution-linked account; empty for a platform administrator.
- `app.is_platform_admin`: server-resolved boolean, not a client-supplied request field.

The context must be set only after successful JWT authentication and must be scoped to the active database transaction. Use transaction-local `set_config(..., true)` / `SET LOCAL`; do not use persistent session-level `SET` because serverless execution and transaction-pooling proxies can reuse connections.

### Bootstrap order

1. Start a database transaction before DRF authentication and ORM access (candidate: Django `ATOMIC_REQUESTS`, after measuring its cost and reviewing streaming endpoints).
2. Authenticate the JWT.
3. Set `app.user_id` transaction-locally.
4. Resolve the user's active profile and institution using only the minimum identity/profile access needed for bootstrap.
5. Set `app.school_id` and `app.is_platform_admin` transaction-locally.
6. Execute the view's tenant-owned queries.
7. Commit or roll back; PostgreSQL automatically discards transaction-local settings.

Identity/profile tables need a bootstrap policy based on `app.user_id` or another carefully designed mechanism. Do not create a circular dependency where resolving the school requires a table whose RLS policy already requires the unresolved school context.

The implementation must also define how unauthenticated endpoints, platform-admin requests, schema generation, health checks, migrations, and background jobs establish or intentionally omit context.

## 5. Tenant table inventory

### 5.1 Inventory status and method

An initial source review was performed against the Django model files on this branch. The mappings below use explicit `Meta.db_table` declarations where present. Where a model does not declare `db_table`, the conventional Django table name is shown as **expected** and must be confirmed against the actual migration state before policy SQL is written.

This is a verified partial inventory, not yet a complete schema inventory. Remaining models, implicit many-to-many tables, Django auth/content-type/session tables, migration history, and database-only objects still need review. No live database introspection has been performed.

### 5.2 Direct school ownership

These models declare a direct `school` foreign key and are the best candidates for the first staged RLS policies, after validating all related writes and bootstrap requirements:

| Model | Table | Ownership notes |
|---|---|---|
| `School` | `schools` | Tenant root / school directory; platform control-plane access must be separated from school-user access. |
| `SchoolAdministrator` | `school_administrators` | Direct school FK; identity link also references `users`. |
| `Student` | `students` | Direct school FK; sensitive student profile. |
| `Teacher` | `teachers` | Direct school FK; department must belong to the same school. |
| `Department` | `departments` | Direct school FK. |
| `AcademicYear` | `academic_years` | Direct school FK. |
| `Classroom` | `classrooms` | Direct school FK; academic year and term must resolve to the same school. |
| `Curriculum` | `curricula` | Nullable school FK: explicitly supports shared/global curricula as well as school-owned curricula. Policy must preserve intentional global rows without making school-owned rows globally visible. |
| `Competency` | `competencies` | Direct school FK. |
| `Timetable` | `timetables` | Direct school FK; academic year, term and related entries must agree with the school. |
| `Parent` | `parents` | Direct school FK; parent/student relationship still requires same-school validation. |
| `CommunicationMessage` | `communication_messages` | Direct school FK plus sender and recipient user IDs. Scope by school and recipient/sender authorization. |
| `Notification` | `notifications` | Direct school FK plus recipient user ID; both tenant and recipient restrictions are required. |
| `AuditLog` | `platform_audit_logs` | Nullable school FK; platform audit/control-plane data. Do not treat as an ordinary school-owned table without defining platform-admin and school-audit visibility. |
| `CalendarEvent` | `calendar_events` | Direct school FK; academic year and optional term must belong to that same school. |
| `Period` | `periods` | Direct school FK; timetable entries must reference a period from the timetable's school. |
| `BehaviourRecord` | `student_behaviour_records` | Direct school FK and student FK; enforce school equality and apply confidential, role-specific access. |
| `MontessoriLevel` | `montessori_levels` | Nullable school FK; supports shared/global levels and school-specific levels, similar to Curriculum. |

### 5.3 Indirect school ownership

These models have no direct school FK in the reviewed source. Their school scope must be derived through the listed ownership path. Avoid broad policies that use only one of several related FKs:

| Model | Table | Ownership path / policy concern |
|---|---|---|
| `Term` | `terms` | `academic_year.school_id`. |
| `Subject` | `subjects` | `curriculum.school_id`; curriculum may be global (`school_id IS NULL`). |
| `Programme` | `programmes` | `curriculum.school_id`; curriculum may be global. |
| `Enrollment` | `enrollments` | Both `student.school_id` and `classroom.school_id`; enforce equality and school ownership for academic year/term. |
| `ClassroomAssignment` | `classroom_assignments` | `classroom.school_id` and `teacher.school_id`; also academic year/term. |
| `TeacherSubject` | `teacher_subject_assignments` | Classroom, teacher, subject/curriculum, academic year and term must all be compatible with one school. |
| `TimetableEntry` | `timetable_entries` | Timetable, classroom and teacher-subject assignment must resolve to the same school. |
| `LessonSession` | `lesson_sessions` | `timetable_entry → timetable/classroom/teacher_subject`; teacher FK is a user identity, not the Teacher profile. |
| `AttendanceRegister` | `attendance_registers` | `lesson_session → timetable_entry → timetable/classroom`. |
| `AttendanceRecord` | `attendance_records` | Both `attendance_register.lesson_session` and `enrollment.student/classroom` must resolve to the same school. |
| `Assessment` | `assessments` | Both `lesson_session` and `teacher` must resolve to the same school. |
| `AssessmentSubmission` | `assessment_submissions` | Assessment's lesson/teacher school must match enrollment's student/classroom school. |
| `AssessmentEvaluation` | `assessment_evaluations` | `submission → assessment + enrollment`. |
| `CompetencyEvaluation` | `competency_evaluations` | `evaluation → submission`, and competency must belong to that same school. |
| `Evidence` | `assessment_evidence` | `submission → enrollment/student`; optional competency must belong to same school; created_by is user-owned metadata. |
| `Rubric` | `assessment_rubrics` | One-to-one `assessment` parent. |
| `Report` | `reports` | Enrollment, academic year and term must resolve to one school. |
| `ReportGeneration` | `report_generations` | `report → enrollment`; contains prompts, context, model response and error text. |
| `Portfolio` | `portfolios` | `student.school_id`; student is the ownership root. |
| `PortfolioItem` | `portfolio_items` | `portfolio → student.school_id`; optional lesson and assessment submission must belong to the same school/student context. |
| `Artifact` | `portfolio_artifacts` | `portfolio_item → portfolio → student.school_id`. |
| `CambridgeStage` | `cambridge_stages` | `programme → curriculum.school_id`; curriculum can be global. |
| `StageSubject` | `stage_subjects` | Both `cambridge_stage → programme → curriculum` and `subject → curriculum`; ensure both curriculum paths are compatible. |
| `ClassroomTeacherAssignment` | `classroom_teacher_assignments` | Classroom.school must equal teacher.school. |
| `Qualification` | `teacher_qualifications` | `teacher.school_id`; uploaded_by is an identity reference, not tenant ownership. |
| `TeacherObservation` | `teacher_observations` | Both teacher.school and enrollment.student/classroom school must agree; observations may be family-visible and need narrower access. |
| `AINarrativeReport` | `ai_narrative_reports` | Student, academic year and term must all resolve to the same school; contains sensitive generated and source snapshots. |
| `AINarrativeReportHistory` | `ai_narrative_report_history` | `report → student.school_id`; actor identity does not define row ownership. |
| `RubricCriterion` | `rubric_criteria` | `rubric → assessment → lesson/teacher school`. |
| `CriterionScore` | `criterion_scores` | Evaluation's submission and criterion's rubric/assessment must resolve to the same school. |
| `ParentStudentRelationship` | `parent_student_relationships` | Parent.school must equal Student.school; also enforce active relationship and per-parent permissions at application level. |
| `MedicalRecord` | `medical_records` | `student.school_id`; highly sensitive student information, requiring strict role/need-to-know controls in addition to RLS. |
| `StudentDocument` | `student_documents` | `student.school_id`; uploader/verifier user IDs do not replace student ownership. |

### 5.4 Global and platform-control data

- `PlatformSetting` (`platform_settings`) is platform-owned configuration, not school-owned data. Restrict it to platform administration and narrowly scoped operational access.
- `Curriculum` rows with a NULL `school_id` and `MontessoriLevel` rows with a NULL `school_id` are explicitly shared/global in the model design. Their read policy must distinguish global catalogue rows from school-owned rows; writes should remain tightly controlled.
- `User` (`users`) is the authentication identity root. It is not safely classifiable as a normal school table because it has no direct school FK and can be associated with profiles/roles. Its bootstrap policy needs user-ID scope and a carefully designed platform-admin path.
- `Guardian` (`guardians`) uses a user identity and has no direct school FK in the reviewed model. A guardian may be associated with students through `student_guardians`; school access must be derived from active relationships, not guessed from the guardian profile alone.
- `School` and `AuditLog` are control-plane-sensitive even though they reference schools. Platform operations and school-level visibility need separate, explicit policy branches.

### 5.5 Important schema and integrity findings

1. **Cross-school relationship consistency is central to RLS.** Several child tables have multiple ownership paths (for example Enrollment, AssessmentSubmission, TeacherSubject and TimetableEntry). RLS alone cannot repair inconsistent foreign-key combinations. Add database constraints or carefully validated write paths so every parent reference resolves to the same school.
2. **Global curriculum support is intentional.** Do not write a simplistic `school_id = current_setting('app.school_id')` policy for `curricula` and `subjects`; shared catalogue visibility and write permissions need separate treatment.
3. **User identity is not tenant identity.** A `users` row can be linked to a school-specific profile. Do not grant broad access to `users` merely because one profile is tenant-scoped.
4. **Guardian models need reconciliation.** The reviewed `Guardian` model imports `User` from `apps.accounts.models`, while the main identity model shown in the reviewed source is `apps.identity.models.User`. Confirm whether this is a compatibility alias, legacy model, or import defect before designing guardian RLS. The `Guardian` model itself has no school FK.
5. **Unregistered student model source files must not be mistaken for active tables.** Guardian, StudentGuardian, and EmergencyContact source classes are not imported by students/models/__init__.py and are absent from the inspected students initial migration. They are excluded from the active-table policy inventory until model registration, migrations, and intended product behavior are confirmed. Guardian also imports User from apps.accounts.models, while the configured user model is apps.identity.User and no apps/accounts package appears in the reviewed repository tree. This may be dormant legacy code, but it must be resolved before those classes are activated.
6. **Highly sensitive records need additional controls.** Medical records, student documents, assessment evidence, submissions, and AI report-generation payloads need explicit role and user relationship restrictions, not merely school-wide visibility.
7. **File storage is outside PostgreSQL RLS.** RLS on metadata does not secure object-store URLs or previously uploaded files. Private object storage, authorization on download, and object-key tenant scoping require a separate control review.

### 5.6 Remaining inventory work

All non-empty Django model modules listed under `backend/apps/*/models.py` and `backend/apps/*/models/*.py` in the reviewed repository tree have now been inspected at source level. This includes the application models introduced or modified by the merged P1.1 work. This closes the source-file review pass, but it does **not** prove that the deployed database schema matches the source.

Still to inspect and verify before implementation:

- Reconcile the installed app registry with the migration graph and inspect whether any dormant/unregistered model source files are intended to become active.
- Every explicit and implicit many-to-many through table, including any generated Django intermediary table.
- Models whose table name is implicit; confirm actual names using Django model metadata and the deployed migration state.
- Abstract base classes, shared ID/timestamp fields, custom managers, proxy models, unmanaged models, and any raw-SQL-created tables.
- Django framework tables such as content types, permissions, sessions, and migration history, plus any third-party app tables.
- Actual production constraints, foreign keys, indexes, and nullability; source model declarations alone do not prove the deployed schema matches the branch.

The implementation PR must not begin policy generation until this inventory is reconciled against the actual migration graph and a schema-only database inspection.

## 6. Policy design

For tables with a direct school key, policies should compare the row's school to the transaction-local `app.school_id`, with an explicit platform-admin branch. Apply policies to both row visibility and writes:

- `SELECT`: row belongs to the current school, or the request is an authorized platform-admin context.
- `INSERT`: new row's school matches the current school, or platform-admin context is explicitly allowed.
- `UPDATE`: both the existing row and the resulting row must remain within the permitted scope.
- `DELETE`: existing row must be within the permitted scope.

For indirect tables, do not write a broad policy that accidentally grants access through an unrelated foreign key. Prefer an explicit ownership path and add integrity constraints so related records cannot disagree about their institution.

Use `FORCE ROW LEVEL SECURITY` where appropriate after confirming the migration/owner role behavior. Keep global tables and migration operations explicitly documented.

## 7. Risks and design decisions that must be settled

- **Connection pooling:** confirm whether production uses Neon pooled or direct connections. Transaction-local settings must be tested with the actual connection mode.
- **Transaction boundaries:** assess the impact of request-wide transactions on Vercel execution, long-running AI/report generation, streaming responses, and lock duration.
- **Identity bootstrap:** define the minimum identity tables and policies that allow authenticated user-to-school resolution without opening all profile data.
- **Indirect ownership:** decide between safe SQL helper functions and denormalized `school_id` columns. Any `SECURITY DEFINER` helper requires a fixed safe `search_path`, strict grants, and careful review for recursion and privilege escalation.
- **Background jobs/scripts:** every task must pass an explicit tenant context or use a separately authorized service role. No task may inherit a previous request's context.
- **Platform administrators:** their bypass must be explicit, auditable, and set only by trusted server-side role resolution.
- **Migration/deployment:** runtime and migration credentials must be provisioned and tested separately before enabling RLS.

## 8. Rollout sequence

1. Inventory all models, tables, through tables, foreign keys, and tenant ownership paths.
2. Verify production PostgreSQL role, table ownership, grants, Neon endpoint/pooler mode, and migration procedure.
3. Implement transaction-scoped context establishment and cleanup, including bootstrap and background-task paths.
4. Add RLS first to a small set of direct-`school_id` tables in staging.
5. Test cross-school SELECT/INSERT/UPDATE/DELETE, platform-admin access, missing-context denial, and connection reuse/context reset.
6. Expand policies domain by domain; retain application-level checks.
7. Enable forced RLS only after the runtime role and migration path have been validated.
8. Monitor policy-denial logs and performance before production rollout.

## 9. Required automated tests

- Tenant A cannot read Tenant B rows through direct SQL and through Django ORM.
- Tenant A cannot insert or update a row whose tenant key is Tenant B.
- Updating a permitted row cannot move it into another tenant.
- A request without tenant context sees no tenant-owned rows and cannot write them.
- Platform-admin access works only when the server-resolved platform-admin context is set.
- A connection reused for a different request cannot retain the previous tenant context.
- User-owned parent/student data is restricted by both institution and relationship permissions.
- Background tasks require explicit tenant context and cannot run with a stale context.
- The runtime database role is verified as non-owner and `NOBYPASSRLS`.

## 10. Explicit non-actions

This document does not create or apply RLS policies, alter table schemas, create database roles, change production environment variables, run migrations, or access production data. Those actions require verified database-role and connection details plus a tested rollback plan.
