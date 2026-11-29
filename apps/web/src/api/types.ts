// Shapes of API responses used by the web app (dates arrive as ISO strings; Decimals as numbers).
import type {
  AssessmentType,
  AttendanceStatus,
  CefrLevel,
  ConversationType,
  CourseStatus,
  EnrolmentStatus,
  EventAudience,
  EventType,
  ExpenseCategory,
  IncomeCategory,
  InvoiceStatus,
  LeaveStatus,
  LeaveType,
  LessonStatus,
  MeetingResponse,
  PaymentMethod,
  PaymentStatus,
  Permission,
  PlacementStatus,
  ResourceType,
  Role,
  RoomType,
  SubmissionStatus,
  TaskPriority,
  TaskStatus,
} from '@lsms/shared';

export type { Paginated } from '@lsms/shared';

export interface UserRef {
  id: string;
  firstName: string;
  lastName: string;
  role: Role;
  profileImageId: string | null;
}

export interface FileSummary {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

export interface CourseRef {
  id: string;
  code: string;
  name: string;
  level?: CefrLevel | null;
}

export interface PersonDocument {
  id: string;
  label: string | null;
  createdAt: string;
  file: FileSummary;
}

// ─── People ───────────────────────────────────────────────────────────────────

export interface StudentProfile {
  studentNumber: string;
  dateOfBirth: string | null;
  nationality: string | null;
  firstLanguage: string | null;
  cefrLevel: CefrLevel | null;
  street: string | null;
  city: string | null;
  postcode: string | null;
  country: string | null;
  emergencyName: string | null;
  emergencyRelationship: string | null;
  emergencyPhone: string | null;
  emergencyEmail: string | null;
  medicalConditions: string | null;
  allergies: string | null;
  medications: string | null;
  medicalNotes: string | null;
  photoConsent: boolean;
  mediaConsent: boolean;
  dataProcessingConsent: boolean;
}

export interface PublicUser extends UserRef {
  email: string;
  phone: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface StudentListItem extends PublicUser {
  studentProfile: Pick<StudentProfile, 'studentNumber' | 'cefrLevel' | 'nationality'> | null;
  enrolments: { course: CourseRef }[];
}

export interface Enrolment {
  id: string;
  status: EnrolmentStatus;
  enrolledAt: string;
  withdrawnAt: string | null;
}

export interface StudentDetail extends PublicUser {
  studentProfile: StudentProfile | null;
  enrolments: (Enrolment & {
    course: CourseRef & {
      startDate: string;
      endDate: string;
      status: CourseStatus;
      teachers: { isLead: boolean; teacher: UserRef }[];
    };
  })[];
  placements: (Placement & { accommodation: { id: string; propertyName: string; city: string | null } })[];
  documents: PersonDocument[];
}

export interface EmployeeProfile {
  staffNumber: string;
  jobTitle: string | null;
  department: string | null;
  specialization: string | null;
  startDate: string | null;
  permissions: Permission[];
}

export interface EmployeeListItem extends PublicUser {
  employeeProfile: Omit<EmployeeProfile, 'startDate'> | null;
  courseTeaching: { course: CourseRef & { status: CourseStatus } }[];
}

export interface EmployeeDetail extends PublicUser {
  employeeProfile: EmployeeProfile | null;
  courseTeaching: { isLead: boolean; course: CourseRef & { status: CourseStatus; startDate: string; endDate: string } }[];
  documents: PersonDocument[];
  leaveRequests: LeaveRequest[];
}

export interface LookupEmployee extends UserRef {
  email: string;
  employeeProfile: { jobTitle: string | null; specialization: string | null } | null;
}
export interface LookupStudent extends UserRef {
  email: string;
  studentProfile: { studentNumber: string } | null;
}
export interface LookupCourse extends CourseRef {
  status: CourseStatus;
  price: number | null;
}
export interface Room {
  id: string;
  name: string;
  capacity: number | null;
  type: RoomType;
  notes: string | null;
}

// ─── Courses & timetable ──────────────────────────────────────────────────────

export interface Slot {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  roomId: string | null;
  teacherId: string | null;
  room: { id: string; name: string } | null;
  teacher: UserRef | null;
}

export interface CourseListItem extends CourseRef {
  status: CourseStatus;
  startDate: string;
  endDate: string;
  price: number | null;
  maxStudents: number | null;
  teachers: { isLead: boolean; teacher: UserRef }[];
  slots: { dayOfWeek: number; startTime: string; endTime: string; room: { name: string } | null }[];
  _count: { enrolments: number };
}

export interface CourseDetail extends CourseRef {
  description: string | null;
  status: CourseStatus;
  startDate: string;
  endDate: string;
  price: number | null;
  maxStudents: number | null;
  teachers: {
    isLead: boolean;
    teacher: UserRef & { email: string; employeeProfile: { specialization: string | null } | null };
  }[];
  enrolments: (Enrolment & {
    studentId: string;
    student: UserRef & { email: string; studentProfile: { studentNumber: string; cefrLevel: CefrLevel | null } | null };
  })[];
  slots: Slot[];
  _count: { lessons: number; assessments: number; assignments: number; resources: number };
}

export interface Lesson {
  id: string;
  courseId: string;
  slotId: string | null;
  date: string;
  startTime: string;
  endTime: string;
  status: LessonStatus;
  cancelReason: string | null;
  topic: string | null;
  course: CourseRef;
  room: { id: string; name: string } | null;
  teacher: UserRef | null;
  _count: { attendance: number };
}

export interface Clash {
  kind: 'ROOM' | 'TEACHER';
  date: string;
  startTime: string;
  endTime: string;
  otherCourse?: CourseRef;
}

export interface Holiday {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  course: CourseRef | null;
  _count: { lessons: number };
}

export interface Meeting {
  id: string;
  title: string;
  description: string | null;
  startAt: string;
  endAt: string;
  location: string | null;
  room: { id: string; name: string } | null;
  organizer: UserRef;
  attendees: { response: MeetingResponse; user: UserRef }[];
}

export interface Timetable {
  lessons: Lesson[];
  meetings: Meeting[];
}

export interface CalendarEvent {
  id: string;
  title: string;
  description: string | null;
  startAt: string;
  endAt: string | null;
  allDay: boolean;
  location: string | null;
  color: string;
  type: EventType;
  audience: EventAudience;
  courseId: string | null;
  course?: CourseRef | null;
}

// ─── Staff operations ─────────────────────────────────────────────────────────

export interface Task {
  id: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string | null;
  category: string | null;
  assignee: UserRef;
  createdBy: UserRef;
  completedAt: string | null;
  createdAt: string;
  _count?: { comments: number };
  comments?: { id: string; body: string; createdAt: string; author: UserRef }[];
}

export interface LeaveRequest {
  id: string;
  type: LeaveType;
  startDate: string;
  endDate: string;
  status: LeaveStatus;
  reason: string | null;
  employee?: UserRef & { employeeProfile: { jobTitle: string | null; department: string | null } | null };
  reviewedBy?: UserRef | null;
}

// ─── Teaching ─────────────────────────────────────────────────────────────────

export interface AttendanceRecord {
  id: string;
  status: AttendanceStatus;
  minutesLate: number | null;
  note: string | null;
  markedAt: string;
}

export interface Register {
  lesson: Omit<Lesson, '_count'>;
  rows: {
    student: UserRef & { studentProfile: { studentNumber: string } | null };
    enrolmentStatus: EnrolmentStatus;
    attendance: AttendanceRecord | null;
  }[];
}

export type StatusCounts = Record<AttendanceStatus, number>;

export interface StudentAttendance {
  overall: { counts: StatusCounts; rate: number | null };
  courses: { course: CourseRef; counts: StatusCounts; rate: number | null }[];
  records: (AttendanceRecord & {
    lesson: { id: string; date: string; startTime: string; endTime: string; topic: string | null; course: CourseRef };
  })[];
}

export interface CourseAttendanceSummary {
  lessonsHeld: number;
  students: { student: UserRef; counts: StatusCounts; rate: number | null }[];
}

export interface Assessment {
  id: string;
  courseId: string;
  title: string;
  type: AssessmentType;
  description: string | null;
  date: string;
  maxScore: number;
  weight: number;
  resultsPublished: boolean;
  _count?: { grades: number };
}

export interface Grade {
  id: string;
  assessmentId: string;
  studentId: string;
  score: number;
  cefrLevel: CefrLevel | null;
  comment: string | null;
}

export interface Gradebook {
  assessments: Assessment[];
  students: {
    student: UserRef & { studentProfile: { studentNumber: string } | null };
    enrolmentStatus: EnrolmentStatus;
    grades: Record<string, Grade>;
    average: number | null;
  }[];
}

export interface StudentCourseGrades {
  course: CourseRef;
  assessments: (Assessment & { grade: (Grade & { gradedBy?: UserRef }) | null })[];
  average: number | null;
}

export interface Assignment {
  id: string;
  courseId: string;
  title: string;
  instructions: string;
  dueAt: string;
  maxScore: number | null;
  allowLate: boolean;
  publishedAt: string | null;
  files: { file: FileSummary }[];
  course?: CourseRef;
  _count?: { submissions: number };
  submissions?: { id: string }[];
}

export interface Submission {
  id: string;
  assignmentId: string;
  studentId: string;
  text: string | null;
  submittedAt: string;
  isLate: boolean;
  status: SubmissionStatus;
  score: number | null;
  feedback: string | null;
  gradedAt: string | null;
  student?: UserRef;
  gradedBy?: UserRef | null;
  files: { file: FileSummary }[];
}

export interface AssignmentWithSubmissions extends Assignment {
  course: CourseRef;
  submissions: Submission[] & { id: string }[];
  notSubmitted: UserRef[];
}

export interface StudentAssignment extends Assignment {
  course: CourseRef;
  submission: Submission | null;
}

export interface Resource {
  id: string;
  courseId: string;
  title: string;
  description: string | null;
  type: ResourceType;
  url: string | null;
  visibleFrom: string | null;
  createdAt: string;
  file: FileSummary | null;
  uploadedBy: UserRef;
  course: CourseRef;
}

export interface ImportantDate {
  id: string;
  date: string;
  type: 'COURSE_START' | 'COURSE_END' | 'EXAM' | 'ASSESSMENT' | 'HOMEWORK' | 'HOLIDAY' | 'EVENT';
  title: string;
  course?: CourseRef | null;
}

// ─── Accommodation & finance ──────────────────────────────────────────────────

export interface Placement {
  id: string;
  accommodationId: string;
  studentId: string;
  startDate: string;
  endDate: string;
  status: PlacementStatus;
  notes: string | null;
  student?: UserRef & { email?: string; studentProfile?: { studentNumber: string } | null };
}

export interface Accommodation {
  id: string;
  propertyName: string;
  street: string | null;
  city: string | null;
  postcode: string | null;
  country: string | null;
  roomType: string | null;
  capacity: number;
  pricePerWeek: number | null;
  availableFrom: string | null;
  amenities: string | null;
  description: string | null;
  landlordName: string | null;
  landlordPhone: string | null;
  landlordEmail: string | null;
  isActive: boolean;
}

export interface AccommodationListItem extends Accommodation {
  images: { fileId: string }[];
  currentOccupants: UserRef[];
  available: boolean;
}

export interface AccommodationDetail extends Accommodation {
  images: { fileId: string; sortOrder: number; file: { id: string; originalName: string } }[];
  placements: Placement[];
}

export interface InvoiceLine {
  id: string;
  description: string;
  courseId: string | null;
  placementId: string | null;
  quantity: number;
  unitPrice: number;
  vatRate: number;
  lineTotal: number;
  course?: CourseRef | null;
}

export interface Invoice {
  id: string;
  number: string;
  studentId: string;
  issueDate: string;
  dueDate: string | null;
  status: InvoiceStatus;
  subtotal: number;
  vatTotal: number;
  total: number;
  notes: string | null;
  amountPaid: number;
  balance: number;
  student: UserRef & { email: string; phone?: string | null; studentProfile: Partial<StudentProfile> | null };
}

export interface School {
  legalName: string | null;
  tradingName: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  street: string | null;
  city: string | null;
  postcode: string | null;
  country: string | null;
  companiesHouseNo: string | null;
  vatRegistered: boolean;
  vatNumber: string | null;
  vatRate: number;
  charityNo: string | null;
  bankName: string | null;
  bankAccountName: string | null;
  bankAccountNumber: string | null;
  bankSortCode: string | null;
  bankIban: string | null;
  bankSwiftBic: string | null;
  invoicePrefix: string;
  paymentTermsDays: number;
  lateInterest: number;
  invoiceFooterNote: string | null;
}

export interface InvoiceDetail extends Invoice {
  lines: InvoiceLine[];
  payments: Payment[];
  school: School;
}

export interface Payment {
  id: string;
  reference: string;
  studentId: string | null;
  invoiceId: string | null;
  amount: number;
  date: string;
  method: PaymentMethod;
  status: PaymentStatus;
  notes: string | null;
  student?: (UserRef & { email: string }) | null;
  invoice?: { id: string; number: string; total: number; status: InvoiceStatus } | null;
}

export interface Income {
  id: string;
  reference: string;
  source: string;
  category: IncomeCategory;
  amount: number;
  date: string;
  method: PaymentMethod;
  description: string | null;
  notes: string | null;
}

export interface Expense {
  id: string;
  reference: string;
  supplier: string;
  category: ExpenseCategory;
  amount: number;
  vatAmount: number | null;
  date: string;
  method: PaymentMethod;
  description: string | null;
  notes: string | null;
  files: { file: FileSummary }[];
}

export interface FinanceSummary {
  invoiced: number;
  received: number;
  otherIncome: number;
  moneyIn: number;
  moneyOut: number;
  net: number;
  outstanding: number;
  overdue: number;
  outstandingCount: number;
  monthly: { month: string; moneyIn: number; moneyOut: number }[];
}

// ─── Messaging ────────────────────────────────────────────────────────────────

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
  sender: UserRef;
  attachments: { file: FileSummary }[];
}

export interface Conversation {
  id: string;
  type: ConversationType;
  title: string | null;
  courseId: string | null;
  lastMessageAt: string;
  participants: { isModerator: boolean; user: UserRef }[];
  course: CourseRef | null;
  lastMessage?: (Message & { sender: UserRef }) | null;
  unread?: number;
}

export interface Contact extends UserRef {
  employeeProfile: { jobTitle: string | null } | null;
}

// ─── Dashboards ───────────────────────────────────────────────────────────────

export interface AdminDashboard {
  counts: { students: number; employees: number; activeCourses: number; lessonsToday: number };
  attendance: { rate: number | null; counts: StatusCounts; marked: number };
  finance: { received: number; outstanding: number; overdue: number; moneyIn: number; moneyOut: number } | null;
  tasks: Task[];
  staffAbsence: (LeaveRequest & { employee: NonNullable<LeaveRequest['employee']> })[];
  upcomingEvents: CalendarEvent[];
  upcomingMeetings: Meeting[];
  unreadMessages: number;
}

export interface TeacherDashboard {
  courses: (CourseRef & { status: CourseStatus; _count: { enrolments: number } })[];
  lessonsToday: Lesson[];
  awaitingRegister: (Omit<Lesson, 'teacher' | '_count'> & { room: { name: string } | null })[];
  submissionsToMark: {
    count: number;
    items: (Submission & { student: UserRef; assignment: { id: string; title: string; course: { code: string } } })[];
  };
  upcomingMeetings: Meeting[];
  tasks: Task[];
  unreadMessages: number;
}

export interface StudentDashboard {
  nextLessons: Lesson[];
  homeworkDue: (Assignment & { course: CourseRef; overdue: boolean })[];
  recentGrades: { course: CourseRef; assessment: Assessment & { grade: Grade } }[];
  courseAverages: { course: CourseRef; average: number | null }[];
  attendance: { counts: StatusCounts; rate: number | null };
  importantDates: ImportantDate[];
  unreadMessages: number;
}
