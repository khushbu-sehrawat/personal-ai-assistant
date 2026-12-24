
"use strict";

/**
 * JARVIS CAREER INTELLIGENCE ENGINE
 * Node.js 26+ | node:sqlite
 *
 * Tracks opportunities, applications, interviews,
 * follow-ups, skills and career activity.
 */

const { DatabaseSync } = require("node:sqlite");
const path = require("node:path");
const crypto = require("node:crypto");

const db = new DatabaseSync(
  path.join(__dirname, "jarvis-career.db")
);

db.exec(`
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS opportunities (
  id TEXT PRIMARY KEY,
  company TEXT NOT NULL,
  role TEXT NOT NULL,
  type TEXT DEFAULT 'internship',
  location TEXT DEFAULT 'Remote',
  source_url TEXT DEFAULT '',
  description TEXT DEFAULT '',
  skills TEXT DEFAULT '[]',
  salary TEXT DEFAULT '',
  deadline TEXT,
  status TEXT DEFAULT 'saved',
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS applications (
  id TEXT PRIMARY KEY,
  opportunity_id TEXT NOT NULL,
  status TEXT DEFAULT 'applied',
  applied_at TEXT NOT NULL,
  resume_version TEXT DEFAULT '',
  cover_letter TEXT DEFAULT '',
  contact_person TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(opportunity_id) REFERENCES opportunities(id)
);

CREATE TABLE IF NOT EXISTS career_followups (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL,
  title TEXT NOT NULL,
  due_date TEXT NOT NULL,
  status TEXT DEFAULT 'pending',
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  completed_at TEXT,
  FOREIGN KEY(application_id) REFERENCES applications(id)
);

CREATE TABLE IF NOT EXISTS interviews (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL,
  interview_date TEXT NOT NULL,
  interview_type TEXT DEFAULT 'online',
  meeting_url TEXT DEFAULT '',
  preparation_notes TEXT DEFAULT '',
  status TEXT DEFAULT 'scheduled',
  feedback TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY(application_id) REFERENCES applications(id)
);

CREATE TABLE IF NOT EXISTS career_skills (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  current_level INTEGER DEFAULT 1,
  target_level INTEGER DEFAULT 5,
  category TEXT DEFAULT 'technical',
  notes TEXT DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS career_activity (
  id TEXT PRIMARY KEY,
  activity_type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  related_id TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_opportunities_status
ON opportunities(status);

CREATE INDEX IF NOT EXISTS idx_applications_status
ON applications(status);

CREATE INDEX IF NOT EXISTS idx_followups_due
ON career_followups(due_date, status);

CREATE INDEX IF NOT EXISTS idx_interviews_date
ON interviews(interview_date);
`);

const now = () => new Date().toISOString();
const makeId = () => crypto.randomUUID();

function parseJSON(value, fallback = []) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function logActivity(type, title, description = "", relatedId = null) {
  db.prepare(`
    INSERT INTO career_activity
    (id, activity_type, title, description, related_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(makeId(), type, title, description, relatedId, now());
}

function getOpportunity(id) {
  const row = db.prepare(
    "SELECT * FROM opportunities WHERE id = ?"
  ).get(id);

  if (!row) return null;

  row.skills = parseJSON(row.skills);
  return row;
}

// --------------------------------------------------
// 1. OPPORTUNITY DISCOVERY AND TRACKING
// --------------------------------------------------

function createOpportunity(data) {
  if (!data.company || !data.role) {
    throw new Error("Company and role are required.");
  }

  const id = makeId();
  const timestamp = now();

  db.prepare(`
    INSERT INTO opportunities (
      id, company, role, type, location, source_url,
      description, skills, salary, deadline, status,
      notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    data.company.trim(),
    data.role.trim(),
    data.type || "internship",
    data.location || "Remote",
    data.sourceUrl || "",
    data.description || "",
    JSON.stringify(Array.isArray(data.skills) ? data.skills : []),
    data.salary || "",
    data.deadline || null,
    "saved",
    data.notes || "",
    timestamp,
    timestamp
  );

  logActivity(
    "opportunity_saved",
    `${data.role} at ${data.company}`,
    "New career opportunity saved.",
    id
  );

  return getOpportunity(id);
}

function listOpportunities(filters = {}) {
  let sql = "SELECT * FROM opportunities WHERE 1=1";
  const params = [];

  if (filters.status) {
    sql += " AND status = ?";
    params.push(filters.status);
  }

  if (filters.type) {
    sql += " AND type = ?";
    params.push(filters.type);
  }

  if (filters.search) {
    sql += " AND (company LIKE ? OR role LIKE ? OR description LIKE ?)";
    const query = `%${filters.search}%`;
    params.push(query, query, query);
  }

  sql += " ORDER BY created_at DESC";

  return db.prepare(sql).all(...params).map(row => ({
    ...row,
    skills: parseJSON(row.skills)
  }));
}

function updateOpportunity(id, changes) {
  const existing = getOpportunity(id);
  if (!existing) throw new Error("Opportunity not found.");

  const allowed = [
    "company", "role", "type", "location", "sourceUrl",
    "description", "skills", "salary", "deadline",
    "status", "notes"
  ];

  const mapping = {
    sourceUrl: "source_url"
  };

  const updates = [];
  const values = [];

  for (const key of allowed) {
    if (changes[key] === undefined) continue;

    const column = mapping[key] || key;

    updates.push(`${column} = ?`);
    values.push(
      key === "skills"
        ? JSON.stringify(changes[key])
        : changes[key]
    );
  }

  if (!updates.length) return existing;

  updates.push("updated_at = ?");
  values.push(now(), id);

  db.prepare(`
    UPDATE opportunities SET ${updates.join(", ")} WHERE id = ?
  `).run(...values);

  return getOpportunity(id);
}

function deleteOpportunity(id) {
  const result = db.prepare(
    "DELETE FROM opportunities WHERE id = ?"
  ).run(id);

  return result.changes > 0;
}

// --------------------------------------------------
// 2. APPLICATION MANAGEMENT
// --------------------------------------------------

function createApplication(data) {
  if (!data.opportunityId) {
    throw new Error("Opportunity ID is required.");
  }

  const opportunity = getOpportunity(data.opportunityId);
  if (!opportunity) throw new Error("Opportunity not found.");

  const id = makeId();
  const timestamp = now();

  db.prepare(`
    INSERT INTO applications (
      id, opportunity_id, status, applied_at,
      resume_version, cover_letter, contact_person,
      notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    data.opportunityId,
    "applied",
    data.appliedAt || timestamp,
    data.resumeVersion || "",
    data.coverLetter || "",
    data.contactPerson || "",
    data.notes || "",
    timestamp,
    timestamp
  );

  updateOpportunity(data.opportunityId, { status: "applied" });

  logActivity(
    "application_created",
    `Applied for ${opportunity.role}`,
    opportunity.company,
    id
  );

  return getApplication(id);
}

function getApplication(id) {
  const application = db.prepare(`
    SELECT a.*, o.company, o.role, o.type, o.location
    FROM applications a
    JOIN opportunities o ON o.id = a.opportunity_id
    WHERE a.id = ?
  `).get(id);

  return application || null;
}

function listApplications(status = "all") {
  const sql = `
    SELECT a.*, o.company, o.role, o.type, o.location
    FROM applications a
    JOIN opportunities o ON o.id = a.opportunity_id
    ${status === "all" ? "" : "WHERE a.status = ?"}
    ORDER BY a.updated_at DESC
  `;

  return status === "all"
    ? db.prepare(sql).all()
    : db.prepare(sql).all(status);
}

function updateApplication(id, changes) {
  const existing = getApplication(id);
  if (!existing) throw new Error("Application not found.");

  const allowed = [
    "status", "resumeVersion", "coverLetter",
    "contactPerson", "notes"
  ];

  const columns = {
    resumeVersion: "resume_version",
    coverLetter: "cover_letter",
    contactPerson: "contact_person"
  };

  const updates = [];
  const values = [];

  for (const key of allowed) {
    if (changes[key] === undefined) continue;
    updates.push(`${columns[key] || key} = ?`);
    values.push(changes[key]);
  }

  if (!updates.length) return existing;

  updates.push("updated_at = ?");
  values.push(now(), id);

  db.prepare(`
    UPDATE applications SET ${updates.join(", ")} WHERE id = ?
  `).run(...values);

  logActivity(
    "application_updated",
    `Application status: ${changes.status || "updated"}`,
    existing.company,
    id
  );

  return getApplication(id);
}

// --------------------------------------------------
// 3. FOLLOW-UP MANAGEMENT
// --------------------------------------------------

function createFollowup(data) {
  if (!data.applicationId || !data.title || !data.dueDate) {
    throw new Error("Application ID, title and due date are required.");
  }

  if (!getApplication(data.applicationId)) {
    throw new Error("Application not found.");
  }

  const id = makeId();

  db.prepare(`
    INSERT INTO career_followups (
      id, application_id, title, due_date,
      status, notes, created_at
    ) VALUES (?, ?, ?, ?, 'pending', ?, ?)
  `).run(
    id,
    data.applicationId,
    data.title,
    data.dueDate,
    data.notes || "",
    now()
  );

  logActivity("followup_created", data.title, data.dueDate, id);

  return db.prepare(
    "SELECT * FROM career_followups WHERE id = ?"
  ).get(id);
}

function listFollowups(status = "all") {
  const sql = `
    SELECT f.*, o.company, o.role
    FROM career_followups f
    JOIN applications a ON a.id = f.application_id
    JOIN opportunities o ON o.id = a.opportunity_id
    ${status === "all" ? "" : "WHERE f.status = ?"}
    ORDER BY f.due_date ASC
  `;

  return status === "all"
    ? db.prepare(sql).all()
    : db.prepare(sql).all(status);
}

function completeFollowup(id) {
  const result = db.prepare(`
    UPDATE career_followups
    SET status = 'completed', completed_at = ?
    WHERE id = ?
  `).run(now(), id);

  if (!result.changes) throw new Error("Follow-up not found.");

  logActivity("followup_completed", "Career follow-up completed", "", id);

  return db.prepare(
    "SELECT * FROM career_followups WHERE id = ?"
  ).get(id);
}

// --------------------------------------------------
// 4. INTERVIEW MANAGEMENT
// --------------------------------------------------

function createInterview(data) {
  if (!data.applicationId || !data.interviewDate) {
    throw new Error("Application ID and interview date are required.");
  }

  if (!getApplication(data.applicationId)) {
    throw new Error("Application not found.");
  }

  const id = makeId();

  db.prepare(`
    INSERT INTO interviews (
      id, application_id, interview_date,
      interview_type, meeting_url,
      preparation_notes, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'scheduled', ?)
  `).run(
    id,
    data.applicationId,
    data.interviewDate,
    data.interviewType || "online",
    data.meetingUrl || "",
    data.preparationNotes || "",
    now()
  );

  logActivity("interview_scheduled", "Interview scheduled", data.interviewDate, id);

  return db.prepare(
    "SELECT * FROM interviews WHERE id = ?"
  ).get(id);
}

function listInterviews() {
  return db.prepare(`
    SELECT i.*, o.company, o.role
    FROM interviews i
    JOIN applications a ON a.id = i.application_id
    JOIN opportunities o ON o.id = a.opportunity_id
    ORDER BY i.interview_date ASC
  `).all();
}

// --------------------------------------------------
// 5. SKILL DEVELOPMENT TRACKER
// --------------------------------------------------

function saveSkill(data) {
  if (!data.name) throw new Error("Skill name is required.");

  const level = Math.max(1, Math.min(5, Number(data.currentLevel) || 1));
  const target = Math.max(1, Math.min(5, Number(data.targetLevel) || 5));

  db.prepare(`
    INSERT INTO career_skills (
      id, name, current_level, target_level,
      category, notes, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET
      current_level = excluded.current_level,
      target_level = excluded.target_level,
      category = excluded.category,
      notes = excluded.notes,
      updated_at = excluded.updated_at
  `).run(
    makeId(),
    data.name.trim(),
    level,
    target,
    data.category || "technical",
    data.notes || "",
    now()
  );

  logActivity("skill_updated", data.name, `Level ${level}/${target}`);

  return getSkills().find(
    skill => skill.name.toLowerCase() === data.name.toLowerCase()
  );
}

function getSkills() {
  return db.prepare(`
    SELECT * FROM career_skills ORDER BY category, name
  `).all();
}

// --------------------------------------------------
// 6. CAREER ANALYTICS
// --------------------------------------------------

function getAnalytics() {
  const count = (sql) => db.prepare(sql).get().count;

  const totalOpportunities = count(
    "SELECT COUNT(*) AS count FROM opportunities"
  );

  const totalApplications = count(
    "SELECT COUNT(*) AS count FROM applications"
  );

  const interviews = count(
    "SELECT COUNT(*) AS count FROM applications WHERE status = 'interview'"
  );

  const offers = count(
    "SELECT COUNT(*) AS count FROM applications WHERE status = 'offer'"
  );

  const rejected = count(
    "SELECT COUNT(*) AS count FROM applications WHERE status = 'rejected'"
  );

  const pendingFollowups = count(`
    SELECT COUNT(*) AS count FROM career_followups
    WHERE status = 'pending'
  `);

  return {
    totalOpportunities,
    totalApplications,
    interviews,
    offers,
    rejected,
    pendingFollowups,
    interviewRate: totalApplications
      ? Number((interviews / totalApplications * 100).toFixed(1))
      : 0,
    offerRate: totalApplications
      ? Number((offers / totalApplications * 100).toFixed(1))
      : 0,
    skillsTracked: count(
      "SELECT COUNT(*) AS count FROM career_skills"
    )
  };
}

// --------------------------------------------------
// 7. CAREER DASHBOARD
// --------------------------------------------------

function getCareerOverview() {
  const today = now().slice(0, 10);

  const overdueFollowups = listFollowups("pending").filter(
    item => item.due_date.slice(0, 10) < today
  );

  const upcomingInterviews = listInterviews().filter(
    item => item.status === "scheduled" &&
      item.interview_date >= now()
  );

  const upcomingDeadlines = listOpportunities({
    status: "saved"
  }).filter(item =>
    item.deadline &&
    item.deadline >= today
  );

  return {
    analytics: getAnalytics(),
    recentApplications: listApplications("all").slice(0, 5),
    pendingFollowups: listFollowups("pending"),
    overdueFollowups,
    upcomingInterviews,
    upcomingDeadlines,
    skills: getSkills()
  };
}

function getCareerActivity(limit = 50) {
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 50));

  return db.prepare(`
    SELECT * FROM career_activity
    ORDER BY created_at DESC
    LIMIT ?
  `).all(safeLimit);
}

module.exports = {
  createOpportunity,
  getOpportunity,
  listOpportunities,
  updateOpportunity,
  deleteOpportunity,
  createApplication,
  getApplication,
  listApplications,
  updateApplication,
  createFollowup,
  listFollowups,
  completeFollowup,
  createInterview,
  listInterviews,
  saveSkill,
  getSkills,
  getAnalytics,
  getCareerOverview,
  getCareerActivity
};
