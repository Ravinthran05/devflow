# DevFlow

DevFlow is a responsive team and project workspace built with React and Vite.

## Features

- Team member profiles with editable roles, details, and optional photo URLs
- Individual member task lists, completion progress, and recorded activity
- Task creation, assignment, reassignment, status, priority, project, and deadline management
- Search and filters for task status, priority, member, and project
- Project creation, member assignment, deadlines, linked kickoff tasks, and task-derived progress
- Team dashboard, deadline calendar, overdue reminders, activity feed, and derived analytics
- Public GitHub profile and repository lookup
- Dark and light themes, responsive layout, and task assistant shortcut in the header
- Migration of existing task, project, activity, profile, and theme local-storage data
- Supabase organization workspaces with Owner / Super Admin, Admin, Manager, Team Lead, and Employee roles
- Authentication, scoped navigation, row-level security, invitations, departments, teams, notifications, and role permissions

## Data and deployment

Without Supabase configuration, DevFlow uses the existing browser-local workspace and preserves its local data. This mode is single-browser only; member role labels are not authorization. Public GitHub lookup uses the unauthenticated GitHub API and remains subject to its rate limits.

To enable organization mode:

1. Create a Supabase project and copy `.env.example` to `.env.local`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; never put a service-role key in Vite environment variables.
2. For CLI deployment, run `supabase login` and `supabase link --project-ref <project-ref>` from this repository. Then apply every SQL migration in timestamp order with `supabase db push`, or run each migration in order in the SQL editor.
3. Deploy `supabase/functions/invite-member` with `supabase functions deploy invite-member`. Configure the function's server-side `SUPABASE_SERVICE_ROLE_KEY`; optionally set `APP_ORIGIN` to the app's origin. The service-role key must never be exposed to the browser.
4. Restart the Vite server, create/confirm an account, then create an organization or accept an invitation. The owner setup can import existing `devflow-tasks` and `devflow-projects` browser data.

Organization mode loads roles and effective permissions from Supabase and includes a one-time-per-browser owner action to import the existing local projects and tasks. PostgreSQL RLS is authoritative; task creation, task-detail/status/reassignment updates, invitations, member-role changes, ownership transfer, and deletion use permission-checked database RPCs. New projects and their kickoff tasks are inserted atomically, so both appear in the task board and deadline calendar. The assistant parses task commands locally and does not send prompts to an AI service.

The migration and Edge Function are scaffolding that must be applied and exercised against your Supabase project before production use. This repository has no configured Supabase credentials, so live authentication, policy behavior, email delivery, storage, and PostgreSQL execution cannot be validated here. Do not treat successful frontend build/tests as proof of deployed backend security.

## Development

```bash
npm install
npm run dev
```

## Validation

```bash
npm run lint
npm test
npm run build
```
