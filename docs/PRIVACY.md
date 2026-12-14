# Privacy and data handling

Lowe CodeLab works offline by default. Cloud is opt-in and self-hosted; the school or operator controls the server.

## Data stored in the browser

- Lessons, assignments, drafts, drawings, progress, submissions, XP and settings in `localStorage`.
- A cloud session token if the user signs in.
- The optional direct-model API key, if a teacher enters one. It is excluded from exports and stripped from cloud sync.

## Data stored by the self-hosted server

| Data | Purpose |
| --- | --- |
| Name, email, role, scrypt password hash | Account and class access |
| Class name, join code, memberships | Classroom organisation |
| Workspace JSON (lessons, assignments, roster, progress, submissions, activity) | Shared class features |
| Audit entries (join, workspace updates) | Teacher oversight and incident review |
| AI request content (transient) | Generating a tutor answer; not stored by the server |

The server does **not** store provider API keys in the database. `AI_API_KEY` is read from the server environment.

## Retention and deletion

- The operator chooses a retention period; a classroom pilot should use one term or less unless the school requires otherwise.
- Teachers can disconnect a device without deleting data.
- Account deletion removes the account and classes the user owns. Class memberships are removed. Local browser data remains until the user clears site data.
- Backups are operator-controlled copies. Delete them according to the same retention policy.

## AI

- On-device tutoring sends no data anywhere.
- Direct remote mode sends the question and code snippet to the endpoint configured by the teacher.
- Classroom AI sends the question, code snippet and short context to the school's server, which forwards it to the configured provider. Do not enable it unless the provider and data-processing terms are approved.
- Students should not include personal or sensitive information in prompts or code.

## Children and consent

The school/operator is responsible for guardian consent, age-appropriate notices and local data-protection rules. See the template in [PILOT.md](PILOT.md).

## Security responsibilities

- Serve the cloud through HTTPS.
- Set a unique `AUTH_SECRET`; restrict `CORS_ORIGINS`.
- Use Docker/isolated hosts for untrusted native code.
- Keep backups off the server and test restores.
- Review the audit log after incidents.
