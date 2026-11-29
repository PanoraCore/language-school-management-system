# Language School Management System — v2

This is a rebuild of v1 with three portals:

- **Admin / office staff** — courses, timetable, students, staff, accommodation, finance, meetings, tasks and staff leave.
- **Teachers** — their classes, registers, homework, learning materials, grades, timetable and tasks.
- **Students** — course materials, homework submission, grades, attendance, timetable and important dates.

Everyone can use the built-in real-time messaging.

## Stack

| | |
|---|---|
| API | Node 22+, Express 5, TypeScript, Prisma 7 + PostgreSQL, Zod, JWT (15-minute access token plus a rotating refresh cookie), Multer, Socket.IO |
| Web | React 19, Vite, React Router 7, TanStack Query, react-hook-form + Zod, Recharts, jsPDF |
| Shared | `packages/shared`: enums, Zod request schemas and business calculations (invoice totals, weighted grades, attendance rate), used by both the API and the web app |
| Tests | Vitest everywhere. API: unit tests with Prisma mocked, plus Supertest integration tests against a real test database. Web: React Testing Library + MSW |

```
apps/api        Express API     (prisma/schema.prisma is the database design)
apps/web        React app
packages/shared enums, schemas and calculations shared by both
```

## First-time setup (Windows)

1. **Install PostgreSQL 17** using the installer from https://www.postgresql.org/download/windows/ (EDB).
   - Keep port **5432**.
   - Remember the password you choose for the `postgres` user.
   - You don't need Stack Builder.
2. **Create the two databases.** Open *SQL Shell (psql)* from the Start menu, press Enter to accept the defaults, then enter your password and run:
   ```sql
   CREATE DATABASE lsms_dev;
   CREATE DATABASE lsms_test;
   ```
3. **Configure the API.** Open `apps/api/.env`, which was created for you with random JWT secrets. Replace `YOUR_PASSWORD` in `DATABASE_URL` and `DATABASE_URL_TEST`. The password sits inside a URL, so characters like `%`, `@`, `#`, `/` or `:` must be percent-encoded (e.g. `@` → `%40`). `node -e "console.log(encodeURIComponent(process.argv[1]))" "your-password"` prints the encoded form.
4. **Install, migrate and seed:**
   ```bash
   npm install
   npm run db:migrate     # applies prisma/migrations to lsms_dev
   npm run db:seed        # realistic demo data (wipes lsms_dev first)
   ```
5. **Run it:**
   ```bash
   npm run dev            # API on :4000, web on http://localhost:5173
   ```

### Demo accounts (all use password `Password123!`)

| Email | Portal |
|---|---|
| admin@school.test | Admin (full access) |
| office@school.test | Admin: students, courses, timetable, accommodation, meetings/tasks, staff |
| finance@school.test | Admin: finance and students only |
| sarah.johnson@school.test | Teacher |
| student1@school.test … student40@school.test | Student. The seed output names the student who has messages waiting |

New accounts created in the admin portal must choose their own password the first time they sign in.

## Commands

```bash
npm test               # every test: shared + API unit + API integration (needs lsms_test) + web
npm run test:unit      # everything that doesn't need a database
npm run typecheck      # tsc across all workspaces
npm run lint
npm run db:reset       # drop, re-migrate and re-seed the dev database
npm run build -w @lsms/web
```

The integration tests apply pending migrations to `lsms_test` (`prisma migrate deploy`) and empty its tables before each test file. They refuse to run against a database whose name doesn't contain "test", so `lsms_dev` is never touched.

## How it works (the short version)

- **Roles.**
  - `ADMIN` can do everything.
  - `STAFF` (office/HR) only sees the areas granted by their permissions: Students, Staff, Courses, Timetable, Finance, Accommodation, Meetings & Tasks, and School settings. Only an ADMIN can grant permissions or create admins.
  - `TEACHER` and `STUDENT` have their own portals. The API checks that a teacher teaches a course, or a student is enrolled on it, before returning anything.
- **Timetable.**
  - A course has weekly **slots**, e.g. Monday 09:00–11:00, Room 2.
  - Concrete **lessons** are generated from the slots between the course dates, and attendance is recorded against lessons.
  - Extra one-off lessons can be added from the Timetable page, and lessons without a register can be deleted.
  - Holidays cancel lessons and restore them when removed.
  - Lessons that already have a register are never changed automatically.
  - Room and teacher double-bookings are reported when you save.
- **Grades.**
  - Each assessment has a maximum score and a percentage weight.
  - Course averages are weighted.
  - Students only see results after the teacher publishes them.
- **Homework.**
  - Students submit text and/or files.
  - Late work is flagged, or refused if the teacher disallows it.
  - Students can resubmit until the teacher marks the work.
- **Finance.**
  - Invoices have line items with VAT.
  - Numbers use the school's prefix plus a counter that never reuses a number.
  - Payments update the invoice status automatically (Issued → Partially paid → Paid, or Overdue once past the due date).
- **Files** are stored outside the web root. They can only be downloaded through short-lived signed links, which the API issues after checking access. For example, only students on a course can open that course's materials.
- **Messaging.**
  - Staff and teachers can message anyone.
  - Students can message the office and their own teachers, but not other students.
  - Every course has an announcement channel where only its teachers post.
  - Messages arrive live over Socket.IO.

## Notes

- The project lives in OneDrive. Syncing `node_modules` is slow, so consider excluding the `node_modules` folders from OneDrive sync (right-click → *Free up space*, or move the repo outside OneDrive). OneDrive sync conflicts can also remove or roll back files, so keep the project in git.
- v1 (`../Language_school_management_system`) is untouched. v2 starts from its own seed data rather than migrating v1's MongoDB data.
