# KEY — School Management & Learning Evidence Platform

KEY is a multi-institution school management and learning platform being developed for schools and education partners. It brings core school operations together with assessment, competency tracking, evidence collection, learner portfolios, and AI-assisted narrative reporting.

The goal is to give schools more than a record of marks: KEY should help teachers and school leaders understand what learners have achieved, what they can demonstrate, where they are progressing, and where additional support may be useful.

> **Product principle:** recorded facts and observable evidence should drive assessment and reporting. AI can help communicate those facts, but teachers remain responsible for reviewing and approving learner reports.

---

## Table of contents

1. [Product overview](#product-overview)
2. [Core capabilities](#core-capabilities)
3. [Evidence and assessment](#evidence-and-assessment)
4. [Learner portfolios](#learner-portfolios)
5. [AI-assisted narrative reports](#ai-assisted-narrative-reports)
6. [Technology and architecture](#technology-and-architecture)
7. [Multi-institution design](#multi-institution-design)
8. [Future improvements](#future-improvements)
9. [Development and deployment](#development-and-deployment)
10. [Quality, security, and operational considerations](#quality-security-and-operational-considerations)

---

## Product overview

KEY is designed for schools that need a connected view of their academic and operational activities. It supports institution-level administration and day-to-day teaching workflows while giving learners a record of their progress.

The platform brings together:

- Institution and user administration
- Learner, teacher, parent, and classroom records
- Academic years, terms, curricula, subjects, and enrolment
- Timetables, lessons, and attendance
- Assessments, rubrics, submissions, and grading
- Competency evaluations and evidence
- Learner portfolios and portfolio artifacts
- Assignments and student submissions
- Behaviour and related learner records
- AI-assisted learner narrative reports
- Institution-level administration and reporting

The exact modules and permissions available to a user depend on their role and institution.

## Core capabilities

### School operations

KEY includes workflows for managing institutions, learners, teachers, parents, classrooms, enrolments, academic periods, and related school records.

### Teaching and learning

The platform supports academic structures and teaching workflows such as subjects, curricula, lessons, timetables, assignments, assessments, and student submissions.

### Assessment and competency tracking

Teachers can assess learner work and record results against assessment criteria and competencies. Published assessment results and competency evaluations can contribute to learner progress reporting.

### Evidence collection

Evidence records provide supporting context for assessment submissions. Evidence may include a description, a URL, or an uploaded file, depending on the record and configured storage.

### Learner portfolios

A learner portfolio is a longer-term collection of work and achievements. It can contain projects, artwork, photographs, videos, audio, certificates, observations, presentations, assessment-related items, and other work, with supporting artifacts.

### AI-assisted narrative reports

KEY can assemble selected learner information and send it to a configured AI provider to draft a structured progress narrative. Reports are saved in KEY and are intended for teacher review and editing before publication.

### Language support

The frontend includes English and Korean language selection. Translation coverage and the language of all generated content should continue to be validated as the platform evolves.

---

## Evidence and assessment

Evidence and assessment are related, but they serve different purposes.

- **Assessment** records how a learner performed against an assessment or rubric.
- **Evidence** records supporting material or an observation that helps explain or substantiate that assessment.

For example, a learner may receive a competency rating for problem-solving. An evidence record could describe how the learner tested several bridge designs, identified a weakness, and revised the structure. A photograph, document, or link may be attached to support the observation.

In the current workflow, evidence is associated with an assessment submission. The evidence interface allows staff to record a type, title, description, and optional URL or file, and to view evidence associated with submissions.

Evidence should help answer:

- What did the learner actually do?
- What was observed or produced?
- Which assessment or submission does it support?
- What competency or learning outcome does it help demonstrate?

Evidence is not necessarily a mark. Its value is in making assessment more understandable and defensible.

---

## Learner portfolios

A portfolio is the learner's broader learning record over time. It is not simply another assessment result.

The current portfolio structure has three important concepts:

1. **Portfolio** — the learner's overall portfolio record and summary.
2. **Portfolio item** — an individual entry, such as a project, artwork, certificate, observation, presentation, video, or assessment-related item.
3. **Artifact** — a file attached to a portfolio item, such as a photograph or document.

A portfolio item can optionally be linked to an assessment submission. Staff can create portfolio items, add descriptions and dates, and attach artifacts. Learners can access their own portfolio according to the permissions implemented for their role.

### Evidence versus portfolio

| Evidence | Portfolio |
|---|---|
| Supports a particular assessment submission | Captures a broader learning journey |
| Often describes an observation or proof of performance | Contains individual work and achievement entries |
| Can include a URL or uploaded file | Can include one or more attached artifacts |
| Helps explain an assessment | Helps show development over time |

**Current implementation note:** evidence and portfolio are separate records. Creating an evidence record does not automatically create a portfolio item. Portfolio items can optionally link to assessment submissions, but evidence is not yet automatically promoted into a portfolio. Avoid uploading duplicate files where a future shared-artifact workflow can safely reference the same stored object.

---

## AI-assisted narrative reports

KEY's AI reporting feature is designed to help teachers turn structured school records into a readable learner progress narrative. It is an assistant for drafting, not an autonomous evaluator.

### Current report inputs

The current narrative-report implementation builds a structured set of facts for the selected learner and academic period. The facts currently include:

- **Learner and period:** first name, admission number, class, stage, academic year, and term.
- **Assessment:** count of published results and average percentage.
- **Attendance:** number of recorded sessions and attendance percentage.
- **Competencies:** competency names, number of published observations, highest recorded level, and average level.
- **Portfolio:** number of portfolio items and number of attached artifacts in the selected academic-year date range.

The current implementation does **not** send the actual contents of uploaded evidence files, photographs, videos, or documents to the AI model. It also does not yet send detailed portfolio item descriptions; it currently sends portfolio and artifact counts. Therefore, the generated narrative cannot reliably describe the contents of a particular project unless those facts are included in the supplied structured data.

The report prompt instructs the provider to use only supplied facts, avoid inventing results or personal details, avoid diagnosing learners, and produce a concise, growth-focused narrative.

### Generated report structure

The AI is asked to return five sections:

- Summary
- Strengths
- Development areas
- Next steps
- Teacher note

Generated reports are stored with their source-data snapshot, model identifier, generation status fields, and review/publication metadata. The report workflow supports a draft/review/publish lifecycle. A teacher or authorised staff member must review the narrative and correct it where necessary before it is treated as an official school report.

### AI provider configuration

The backend currently supports provider configuration through environment variables:

- `AI_REPORT_PROVIDER` — selects the configured provider; Gemini is the default when unset.
- `GEMINI_API_KEY` and `GEMINI_AI_REPORT_MODEL` — Gemini credentials and model selection.
- `OPENAI_API_KEY` and `OPENAI_AI_REPORT_MODEL` — OpenAI credentials and model selection.

Keep provider keys in backend environment configuration. Never expose them in frontend code or commit them to the repository. Provider choice should account for latency, cost, rate limits, data handling, and the school's privacy requirements.

### Current performance limitation

The current narrative-generation endpoint processes a report request synchronously: it gathers the learner's facts, calls the AI provider, waits for the response, and then saves the report. The provider request has a 45-second timeout. The current interface/API flow is therefore not yet a scalable class-wide batch-generation system.

For a school with 500–1,000 learners, multiple teachers generating reports concurrently could lead to provider rate limits, long waits, failed requests, API costs, or web-request timeouts. Scaling this workflow requires background processing and controlled concurrency; simply sending all requests at once is not a safe solution.

---

## Technology and architecture

KEY uses a web frontend, a Django backend, and PostgreSQL persistence.

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Python, Django, Django REST Framework |
| Database | PostgreSQL (Neon in the current deployment) |
| Hosting | Vercel deployments for the frontend and backend |
| AI narrative generation | Configurable Gemini or OpenAI API integration |
| Language interface | English and Korean frontend translations |

The repository is organised around backend domain apps and a frontend application. Backend apps cover areas such as identity, schools, academics, students, teachers, enrolment, attendance, assessments, portfolio, timetables, communication, notifications, parents, and platform administration.

The frontend communicates with the backend through API modules. Authentication, role checks, institution scoping, and data validation must be enforced on the backend; frontend visibility alone is not an access-control boundary.

---

## Multi-institution design

KEY is intended to serve multiple independent institutions from one application.

Each institution's users, learners, classes, academic records, assessments, evidence, portfolios, and reports must remain isolated from other institutions. Users should only access the records permitted by their role and institutional assignment.

The application layer includes institution-aware access controls. Database-level PostgreSQL Row Level Security (RLS) is a separate hardening task and should not be described as enabled merely because an RLS design has been documented. Any production RLS rollout must account for database roles, connection pooling, transaction-scoped tenant context, background jobs, platform administrators, and global/shared records.

Background workers must apply the same tenant and permission checks as normal API requests. A queued job must never be trusted solely because it was created by the application.

---

## Future improvements

The following items capture the product and engineering improvements identified for the next stages of KEY. They are planned improvements, not claims that the functionality is already implemented.

### 1. Connect evidence and portfolios

- Allow a teacher to promote a selected evidence record into a learner's portfolio.
- Reuse the existing stored artifact where safe, rather than requiring the teacher to upload the same file twice.
- Let teachers review and approve which evidence becomes part of the learner's visible portfolio.
- Support a hybrid workflow: suggest relevant assessment evidence and project work automatically, but require teacher approval before adding it to the portfolio or exposing it to parents.
- Improve links between portfolio entries, assessment submissions, competencies, and learning outcomes.
- Provide a clear chronological learner learning journey.

### 2. Make AI reports more evidence-aware

- Include relevant teacher-written evidence descriptions in the report context.
- Include selected portfolio item titles and descriptions, rather than sending only portfolio/artifact counts.
- Where appropriate, include the competencies and assessment criteria demonstrated by each selected item.
- Keep source references so a teacher can trace a narrative statement back to the underlying assessment, observation, or portfolio item.
- Do not send every uploaded image, video, or document to the model by default. Start with structured, teacher-authored descriptions and selected metadata; consider media analysis only as a separately consented and controlled capability.
- Preserve the rule that AI must not invent facts, diagnoses, marks, or learner characteristics.
- Make the teacher review and editing step mandatory before publication.

### 3. Correct and strengthen reporting-period data

- Ensure assessment results, attendance, competency evaluations, observations, and portfolio items are filtered to the exact academic year and term being reported.
- Review the current report context builder: attendance and competency queries need explicit period scoping, and portfolio records currently use academic-year dates rather than a term-specific filter.
- Define how to handle missing data, transferred learners, partial terms, and learners with multiple enrolment records.
- Add tests that prove a report cannot accidentally include records from another term, academic year, or institution.
- Store a reproducible source-data snapshot for each generated report.

### 4. Introduce asynchronous AI report generation

Move report generation out of the synchronous web request path and into a background-job architecture.

A possible implementation is:

- Django API to validate and create generation jobs.
- Redis as a queue/broker, subject to deployment and operational evaluation.
- Celery workers to process report jobs outside the web request.
- PostgreSQL records to track pending, processing, completed, and failed jobs.
- A frontend progress view showing class totals, completed reports, pending reports, and failures.
- Retry controls for transient provider errors and rate limits.

The teacher should be able to request reports for a class or selected group, leave the page, and return later to review completed drafts.

### 5. Control concurrency and provider usage

- Start with a conservative worker/concurrency limit and tune it using real latency, throughput, provider quotas, and cost measurements.
- Respect provider rate limits; use bounded concurrency rather than sending hundreds or thousands of requests simultaneously.
- Add exponential backoff and retry handling for temporary failures, with a maximum retry count.
- Avoid duplicate jobs for the same learner, academic year, and term while a generation is already pending or processing.
- Add idempotency so repeated clicks do not create unnecessary provider calls.
- Cache or reuse a report when its relevant source data and prompt version have not changed; allow authorised users to explicitly regenerate when needed.
- Record model, prompt version, input/output token usage, duration, status, and error details for monitoring and cost control.
- Evaluate fast, cost-effective models for short structured narratives rather than automatically using the largest available model.

### 6. Add class-wide and bulk report workflows

- Allow authorised teachers to select a class, academic year, and term and request reports for eligible learners.
- Check teacher-to-class assignments and institution access for every learner in the batch.
- Display per-learner generation status and make failed reports individually retryable.
- Allow teachers to review reports individually before publishing.
- Prevent batch processing from publishing reports automatically.
- Provide administrators with institution-level progress and usage visibility without exposing records outside their permissions.

### 7. Improve AI reliability, privacy, and governance

- Minimise the personal data sent to external AI providers.
- Document provider data handling, retention, and applicable school consent requirements.
- Keep API keys server-side and rotate them when required.
- Provide institution-level controls for enabling AI reports and selecting an approved provider/model.
- Log who requested, edited, reviewed, and published each report.
- Preserve source snapshots and report history for auditability.
- Test prompt-injection risks in learner-submitted text and uploaded content before including any such content in AI context.
- Never allow AI output to change marks, competency levels, attendance records, or official learner records automatically.

### 8. Complete platform security and operational hardening

- Implement and verify PostgreSQL RLS where appropriate, using least-privilege database roles and safe transaction-scoped tenant context.
- Complete sensitive-data audit logging.
- Continue authentication and token hardening.
- Configure private object storage and authorised file access for learner uploads.
- Expand cross-institution isolation and role-permission regression tests.
- Ensure CI actually runs backend tests, frontend checks, and production builds.
- Add monitoring for API errors, background-job failures, AI provider latency, rate limits, and storage failures.
- Test backup and restore procedures before relying on the platform for school operations.

---

## Development and deployment

### Repository

```bash
git clone https://github.com/SamMochache/key.git
cd key
```

The repository contains the frontend and backend applications. Follow the dependency and environment setup instructions in each application's directory and use the example environment files where provided.

### Environment configuration

Configure secrets and environment-specific settings through the deployment platform or local environment. Do not commit database credentials, AI API keys, signing secrets, or private storage credentials.

At minimum, a working deployment requires correctly configured database connectivity, frontend API configuration, authentication settings, allowed origins, and any storage/provider settings required by the enabled features.

### Deployment notes

The frontend and backend are deployed separately. After a backend change, verify the backend deployment and database migrations; after a frontend change, verify the frontend deployment and its API origin. A successful frontend deployment alone does not prove that backend endpoints, database schema, or file storage are operational.

---

## Quality, security, and operational considerations

Before treating a release as ready for a real school, verify:

- [ ] Institution A cannot access Institution B's users, learners, assessments, evidence, portfolios, files, or reports.
- [ ] Teachers can access only learners and classes permitted by their assignments.
- [ ] Suspended institutions cannot continue using protected school APIs.
- [ ] Assessment, evidence, portfolio, and report operations validate ownership and permissions server-side.
- [ ] Database migrations have been applied to the intended environment.
- [ ] Private uploads are stored and served through authorised access paths.
- [ ] AI reports use the correct learner, institution, academic year, and term.
- [ ] AI output is reviewed before publication.
- [ ] Provider failures, rate limits, and timeouts are handled without losing report state.
- [ ] Backend tests, frontend checks, and production builds run successfully in CI.
- [ ] Backup, restore, monitoring, and incident-response procedures are understood.

A feature appearing in the interface is not by itself proof that its backend, database, permissions, storage, and deployment configuration are production-ready.

---

## Product direction

KEY should help a school move beyond a collection of disconnected records toward a coherent understanding of each learner:

```text
Teaching and learning
        ↓
Assessment and observation
        ↓
Evidence and artifacts
        ↓
Learner portfolio
        ↓
Progress analysis and AI-assisted narrative
        ↓
Teacher review and parent communication
        ↓
Targeted support and programme improvement
```

The long-term value is not AI-generated text by itself. It is the quality, traceability, and usefulness of the underlying learner information — with AI helping teachers communicate that information more efficiently.
