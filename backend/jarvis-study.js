
"use strict";

/**
 * JARVIS STUDY INTELLIGENCE ENGINE
 * Node.js 26+ | node:sqlite
 *
 * Subjects, syllabus, exams, assignments, revision,
 * study sessions and performance tracking.
 */

const { DatabaseSync } = require("node:sqlite");
const path = require("node:path");
const crypto = require("node:crypto");

const db = new DatabaseSync(
  path.join(__dirname, "jarvis-study.db")
);

db.exec(`
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS subjects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  code TEXT DEFAULT '',
  semester TEXT DEFAULT '',
  description TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS syllabus_topics (
  id TEXT PRIMARY KEY,
  subject_id TEXT NOT NULL,
  unit TEXT DEFAULT '',
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  difficulty INTEGER DEFAULT 3,
  importance INTEGER DEFAULT 3,
  status TEXT DEFAULT 'not_started',
  confidence INTEGER DEFAULT 0,
  estimated_minutes INTEGER DEFAULT 60,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(subject_id) REFERENCES subjects(id)
);

CREATE TABLE IF NOT EXISTS exams (
  id TEXT PRIMARY KEY,
  subject_id TEXT NOT NULL,
  title TEXT NOT NULL,
  exam_date TEXT NOT NULL,
  exam_type TEXT DEFAULT 'written',
  syllabus_coverage TEXT DEFAULT '',
  preparation_status TEXT DEFAULT 'not_started',
  target_score REAL DEFAULT 0,
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(subject_id) REFERENCES subjects(id)
);

CREATE TABLE IF NOT EXISTS assignments (
  id TEXT PRIMARY KEY,
  subject_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  due_date TEXT NOT NULL,
  status TEXT DEFAULT 'pending',
  priority TEXT DEFAULT 'medium',
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(subject_id) REFERENCES subjects(id)
);

CREATE TABLE IF NOT EXISTS revision_sessions (
  id TEXT PRIMARY KEY,
  topic_id TEXT NOT NULL,
  scheduled_at TEXT NOT NULL,
  duration_minutes INTEGER DEFAULT 30,
  status TEXT DEFAULT 'scheduled',
  confidence_before INTEGER DEFAULT 0,
  confidence_after INTEGER DEFAULT 0,
  notes TEXT DEFAULT '',
  completed_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY(topic_id) REFERENCES syllabus_topics(id)
);

CREATE TABLE IF NOT EXISTS study_sessions (
  id TEXT PRIMARY KEY,
  subject_id TEXT NOT NULL,
  topic_id TEXT,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  duration_minutes INTEGER DEFAULT 0,
  session_type TEXT DEFAULT 'study',
  notes TEXT DEFAULT '',
  productivity_rating INTEGER DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY(subject_id) REFERENCES subjects(id)
);

CREATE INDEX IF NOT EXISTS idx_topics_subject
ON syllabus_topics(subject_id);

CREATE INDEX IF NOT EXISTS idx_exams_date
ON exams(exam_date);

CREATE INDEX IF NOT EXISTS idx_assignments_due
ON assignments(due_date);

CREATE INDEX IF NOT EXISTS idx_revision_date
ON revision_sessions(scheduled_at);
`);

const now = () => new Date().toISOString();
const makeId = () => crypto.randomUUID();

function bounded(value, min, max, fallback) {
  const n = Number(value);
  return Number.isFinite(n)
    ? Math.max(min, Math.min(max, n))
    : fallback;
}

function requireText(value, name) {
  if (!value || !String(value).trim()) {
    throw new Error(`${name} is required.`);
  }
}

function getSubject(id) {
  return db.prepare(
    "SELECT * FROM subjects WHERE id = ?"
  ).get(id) || null;
}

function logActivity(type, title, details = "") {
  // Kept inside the study database for independent operation.
  db.prepare(`
    INSERT INTO study_sessions (
      id, subject_id, started_at, session_type, notes, created_at
    )
    SELECT ?, id, ?, ?, ?, ?
    FROM subjects WHERE 0
  `).run(makeId(), now(), type, `${title}: ${details}`, now());
}

// --------------------------------------------------
// 1. SUBJECTS
// --------------------------------------------------

function createSubject(data) {
  requireText(data.name, "Subject name");

  const id = makeId();
  const timestamp = now();

  db.prepare(`
    INSERT INTO subjects
    (id, name, code, semester, description, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    data.name.trim(),
    data.code || "",
    data.semester || "",
    data.description || "",
    timestamp,
    timestamp
  );

  return getSubject(id);
}

function listSubjects() {
  return db.prepare(`
    SELECT s.*,
      (SELECT COUNT(*) FROM syllabus_topics t
       WHERE t.subject_id = s.id) AS total_topics,
      (SELECT COUNT(*) FROM syllabus_topics t
       WHERE t.subject_id = s.id AND t.status = 'completed') AS completed_topics
    FROM subjects s
    ORDER BY s.name
  `).all();
}

function updateSubject(id, changes) {
  const subject = getSubject(id);
  if (!subject) throw new Error("Subject not found.");

  const fields = ["name", "code", "semester", "description"];
  const updates = [];
  const values = [];

  for (const field of fields) {
    if (changes[field] !== undefined) {
      updates.push(`${field} = ?`);
      values.push(changes[field]);
    }
  }

  if (!updates.length) return subject;

  updates.push("updated_at = ?");
  values.push(now(), id);

  db.prepare(`
    UPDATE subjects SET ${updates.join(", ")} WHERE id = ?
  `).run(...values);

  return getSubject(id);
}

// --------------------------------------------------
// 2. SYLLABUS TOPICS
// --------------------------------------------------

function createTopic(data) {
  requireText(data.subjectId, "Subject ID");
  requireText(data.title, "Topic title");

  if (!getSubject(data.subjectId)) {
    throw new Error("Subject not found.");
  }

  const id = makeId();
  const timestamp = now();

  db.prepare(`
    INSERT INTO syllabus_topics (
      id, subject_id, unit, title, description,
      difficulty, importance, status, confidence,
      estimated_minutes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    data.subjectId,
    data.unit || "",
    data.title.trim(),
    data.description || "",
    bounded(data.difficulty, 1, 5, 3),
    bounded(data.importance, 1, 5, 3),
    "not_started",
    0,
    bounded(data.estimatedMinutes, 5, 1000, 60),
    timestamp,
    timestamp
  );

  return db.prepare(
    "SELECT * FROM syllabus_topics WHERE id = ?"
  ).get(id);
}

function listTopics(subjectId, status = "all") {
  if (!getSubject(subjectId)) throw new Error("Subject not found.");

  const sql = `
    SELECT * FROM syllabus_topics
    WHERE subject_id = ?
    ${status === "all" ? "" : "AND status = ?"}
    ORDER BY unit, importance DESC, title
  `;

  return status === "all"
    ? db.prepare(sql).all(subjectId)
    : db.prepare(sql).all(subjectId, status);
}

function updateTopic(id, changes) {
  const existing = db.prepare(
    "SELECT * FROM syllabus_topics WHERE id = ?"
  ).get(id);

  if (!existing) throw new Error("Topic not found.");

  const allowed = [
    "unit", "title", "description", "status",
    "difficulty", "importance", "confidence", "estimatedMinutes"
  ];

  const mapping = { estimatedMinutes: "estimated_minutes" };
  const updates = [];
  const values = [];

  for (const field of allowed) {
    if (changes[field] === undefined) continue;

    const value = ["difficulty", "importance"].includes(field)
      ? bounded(changes[field], 1, 5, 3)
      : field === "confidence"
        ? bounded(changes[field], 0, 100, 0)
        : changes[field];

    updates.push(`${mapping[field] || field} = ?`);
    values.push(value);
  }

  if (changes.status === "completed") {
    updates.push("completed_at = ?");
    values.push(now());
  }

  if (!updates.length) return existing;

  updates.push("updated_at = ?");
  values.push(now(), id);

  db.prepare(`
    UPDATE syllabus_topics SET ${updates.join(", ")} WHERE id = ?
  `).run(...values);

  return db.prepare(
    "SELECT * FROM syllabus_topics WHERE id = ?"
  ).get(id);
}

// --------------------------------------------------
// 3. EXAMS
// --------------------------------------------------

function createExam(data) {
  requireText(data.subjectId, "Subject ID");
  requireText(data.title, "Exam title");
  requireText(data.examDate, "Exam date");

  if (!getSubject(data.subjectId)) {
    throw new Error("Subject not found.");
  }

  const id = makeId();
  const timestamp = now();

  db.prepare(`
    INSERT INTO exams (
      id, subject_id, title, exam_date, exam_type,
      syllabus_coverage, target_score, notes,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    data.subjectId,
    data.title,
    data.examDate,
    data.examType || "written",
    data.syllabusCoverage || "",
    bounded(data.targetScore, 0, 100, 0),
    data.notes || "",
    timestamp,
    timestamp
  );

  return db.prepare(
    "SELECT * FROM exams WHERE id = ?"
  ).get(id);
}

function listExams() {
  return db.prepare(`
    SELECT e.*, s.name AS subject_name
    FROM exams e
    JOIN subjects s ON s.id = e.subject_id
    ORDER BY e.exam_date ASC
  `).all();
}

// --------------------------------------------------
// 4. ASSIGNMENTS
// --------------------------------------------------

function createAssignment(data) {
  requireText(data.subjectId, "Subject ID");
  requireText(data.title, "Assignment title");
  requireText(data.dueDate, "Due date");

  if (!getSubject(data.subjectId)) {
    throw new Error("Subject not found.");
  }

  const id = makeId();
  const timestamp = now();

  db.prepare(`
    INSERT INTO assignments (
      id, subject_id, title, description, due_date,
      priority, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    data.subjectId,
    data.title,
    data.description || "",
    data.dueDate,
    data.priority || "medium",
    timestamp,
    timestamp
  );

  return db.prepare(
    "SELECT * FROM assignments WHERE id = ?"
  ).get(id);
}

function listAssignments(status = "all") {
  const sql = `
    SELECT a.*, s.name AS subject_name
    FROM assignments a
    JOIN subjects s ON s.id = a.subject_id
    ${status === "all" ? "" : "WHERE a.status = ?"}
    ORDER BY a.due_date ASC
  `;

  return status === "all"
    ? db.prepare(sql).all()
    : db.prepare(sql).all(status);
}

function completeAssignment(id) {
  const result = db.prepare(`
    UPDATE assignments
    SET status = 'completed', completed_at = ?, updated_at = ?
    WHERE id = ?
  `).run(now(), now(), id);

  if (!result.changes) throw new Error("Assignment not found.");

  return db.prepare(
    "SELECT * FROM assignments WHERE id = ?"
  ).get(id);
}

// --------------------------------------------------
// 5. REVISION SCHEDULING
// --------------------------------------------------

function scheduleRevision(data) {
  requireText(data.topicId, "Topic ID");
  requireText(data.scheduledAt, "Revision date");

  const topic = db.prepare(
    "SELECT * FROM syllabus_topics WHERE id = ?"
  ).get(data.topicId);

  if (!topic) throw new Error("Topic not found.");

  const id = makeId();

  db.prepare(`
    INSERT INTO revision_sessions (
      id, topic_id, scheduled_at, duration_minutes,
      created_at
    ) VALUES (?, ?, ?, ?, ?)
  `).run(
    id,
    data.topicId,
    data.scheduledAt,
    bounded(data.durationMinutes, 5, 600, 30),
    now()
  );

  return db.prepare(
    "SELECT * FROM revision_sessions WHERE id = ?"
  ).get(id);
}

function listRevisions(status = "all") {
  const sql = `
    SELECT r.*, t.title AS topic_title,
      s.name AS subject_name
    FROM revision_sessions r
    JOIN syllabus_topics t ON t.id = r.topic_id
    JOIN subjects s ON s.id = t.subject_id
    ${status === "all" ? "" : "WHERE r.status = ?"}
    ORDER BY r.scheduled_at ASC
  `;

  return status === "all"
    ? db.prepare(sql).all()
    : db.prepare(sql).all(status);
}

function completeRevision(id, data = {}) {
  const revision = db.prepare(
    "SELECT * FROM revision_sessions WHERE id = ?"
  ).get(id);

  if (!revision) throw new Error("Revision session not found.");

  db.prepare(`
    UPDATE revision_sessions
    SET status = 'completed',
        confidence_before = ?,
        confidence_after = ?,
        notes = ?,
        completed_at = ?
    WHERE id = ?
  `).run(
    bounded(data.confidenceBefore, 0, 100, 0),
    bounded(data.confidenceAfter, 0, 100, 0),
    data.notes || "",
    now(),
    id
  );

  db.prepare(`
    UPDATE syllabus_topics
    SET confidence = ?, updated_at = ?
    WHERE id = ?
  `).run(
    bounded(data.confidenceAfter, 0, 100, 0),
    now(),
    revision.topic_id
  );

  return db.prepare(
    "SELECT * FROM revision_sessions WHERE id = ?"
  ).get(id);
}

// --------------------------------------------------
// 6. STUDY SESSION TRACKING
// --------------------------------------------------

function startStudySession(data) {
  requireText(data.subjectId, "Subject ID");

  if (!getSubject(data.subjectId)) {
    throw new Error("Subject not found.");
  }

  if (data.topicId) {
    const topic = db.prepare(
      "SELECT id FROM syllabus_topics WHERE id = ? AND subject_id = ?"
    ).get(data.topicId, data.subjectId);

    if (!topic) throw new Error("Topic does not belong to this subject.");
  }

  const id = makeId();

  db.prepare(`
    INSERT INTO study_sessions (
      id, subject_id, topic_id, started_at,
      session_type, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    data.subjectId,
    data.topicId || null,
    now(),
    data.sessionType || "study",
    data.notes || "",
    now()
  );

  return db.prepare(
    "SELECT * FROM study_sessions WHERE id = ?"
  ).get(id);
}

function finishStudySession(id, data = {}) {
  const session = db.prepare(
    "SELECT * FROM study_sessions WHERE id = ?"
  ).get(id);

  if (!session) throw new Error("Study session not found.");
  if (session.ended_at) throw new Error("Study session already ended.");

  const ended = now();
  const duration = Math.max(
    0,
    Math.round((Date.parse(ended) - Date.parse(session.started_at)) / 60000)
  );

  db.prepare(`
    UPDATE study_sessions
    SET ended_at = ?, duration_minutes = ?,
        productivity_rating = ?, notes = ?
    WHERE id = ?
  `).run(
    ended,
    duration,
    bounded(data.productivityRating, 0, 5, 0),
    data.notes || session.notes,
    id
  );

  return db.prepare(
    "SELECT * FROM study_sessions WHERE id = ?"
  ).get(id);
}

function listStudySessions(limit = 50) {
  const safeLimit = bounded(limit, 1, 200, 50);

  return db.prepare(`
    SELECT ss.*, s.name AS subject_name, t.title AS topic_title
    FROM study_sessions ss
    JOIN subjects s ON s.id = ss.subject_id
    LEFT JOIN syllabus_topics t ON t.id = ss.topic_id
    ORDER BY ss.started_at DESC
    LIMIT ?
  `).all(safeLimit);
}

// --------------------------------------------------
// 7. AUTOMATIC REVISION RECOMMENDATIONS
// --------------------------------------------------

function getRevisionRecommendations() {
  return db.prepare(`
    SELECT t.*, s.name AS subject_name
    FROM syllabus_topics t
    JOIN subjects s ON s.id = t.subject_id
    WHERE t.status != 'completed'
    ORDER BY
      (t.importance * 2 + t.difficulty) DESC,
      t.confidence ASC,
      t.updated_at ASC
    LIMIT 20
  `).all();
}

// --------------------------------------------------
// 8. STUDY ANALYTICS
// --------------------------------------------------

function getStudyAnalytics() {
  const count = sql => db.prepare(sql).get().count;

  const totalTopics = count(
    "SELECT COUNT(*) AS count FROM syllabus_topics"
  );

  const completedTopics = count(`
    SELECT COUNT(*) AS count FROM syllabus_topics
    WHERE status = 'completed'
  `);

  const totalMinutes = db.prepare(`
    SELECT COALESCE(SUM(duration_minutes), 0) AS total
    FROM study_sessions
    WHERE ended_at IS NOT NULL
  `).get().total;

  const pendingAssignments = count(`
    SELECT COUNT(*) AS count FROM assignments
    WHERE status = 'pending'
  `);

  const upcomingExams = listExams().filter(
    exam => exam.exam_date >= now()
  );

  return {
    subjects: listSubjects().length,
    totalTopics,
    completedTopics,
    syllabusCompletion: totalTopics
      ? Number((completedTopics / totalTopics * 100).toFixed(1))
      : 0,
    totalStudyMinutes: totalMinutes,
    totalStudyHours: Number((totalMinutes / 60).toFixed(1)),
    pendingAssignments,
    upcomingExams: upcomingExams.length
  };
}

// --------------------------------------------------
// 9. STUDY OVERVIEW
// --------------------------------------------------

function getStudyOverview() {
  const today = now().slice(0, 10);

  const overdueAssignments = listAssignments("pending").filter(
    item => item.due_date.slice(0, 10) < today
  );

  const upcomingAssignments = listAssignments("pending").filter(
    item => item.due_date.slice(0, 10) >= today
  );

  return {
    analytics: getStudyAnalytics(),
    subjects: listSubjects(),
    exams: listExams(),
    overdueAssignments,
    upcomingAssignments,
    revisionSchedule: listRevisions("scheduled"),
    recommendations: getRevisionRecommendations(),
    recentStudySessions: listStudySessions(10)
  };
}

module.exports = {
  createSubject,
  listSubjects,
  updateSubject,
  createTopic,
  listTopics,
  updateTopic,
  createExam,
  listExams,
  createAssignment,
  listAssignments,
  completeAssignment,
  scheduleRevision,
  listRevisions,
  completeRevision,
  startStudySession,
  finishStudySession,
  listStudySessions,
  getRevisionRecommendations,
  getStudyAnalytics,
  getStudyOverview
};
