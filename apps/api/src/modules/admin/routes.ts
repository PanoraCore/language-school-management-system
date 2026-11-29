import { Router } from 'express';
import { requireRole } from '../../middleware/auth';
import { accommodationRouter } from '../accommodation/routes';
import { adminCalendarRouter } from '../calendar/routes';
import { coursesRouter } from '../courses/routes';
import { adminDashboard } from '../dashboard/service';
import { employeesRouter } from '../employees/routes';
import { financeRouter } from '../finance/routes';
import { adminLeaveRouter } from '../leave/routes';
import { lookupRouter } from '../lookup/routes';
import { adminMeetingsRouter } from '../meetings/routes';
import { schoolRouter } from '../school/routes';
import { studentsRouter } from '../students/routes';
import { adminTasksRouter } from '../tasks/routes';
import { timetableRouter } from '../timetable/routes';
import { authOf } from '../../middleware/auth';

/** The admin portal API: ADMIN and STAFF only; each area adds its own permission check. */
export const adminRouter = Router();
adminRouter.use(requireRole('ADMIN', 'STAFF'));

adminRouter.get('/dashboard', async (req, res) => {
  res.json(await adminDashboard(authOf(req)));
});

adminRouter.use('/lookup', lookupRouter);
adminRouter.use('/school', schoolRouter);
adminRouter.use('/students', studentsRouter);
adminRouter.use('/employees', employeesRouter);
adminRouter.use('/courses', coursesRouter);
adminRouter.use('/timetable', timetableRouter);
adminRouter.use('/calendar', adminCalendarRouter);
adminRouter.use('/meetings', adminMeetingsRouter);
adminRouter.use('/tasks', adminTasksRouter);
adminRouter.use('/leave', adminLeaveRouter);
adminRouter.use('/accommodation', accommodationRouter);
adminRouter.use('/finance', financeRouter);
