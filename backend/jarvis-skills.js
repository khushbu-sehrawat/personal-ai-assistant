
"use strict";

const { DatabaseSync } = require("node:sqlite");
const { randomUUID } = require("node:crypto");
const path = require("node:path");

const db = new DatabaseSync(
  path.join(__dirname, "jarvis-skills.db")
);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS skills (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT DEFAULT 'General',
    description TEXT DEFAULT '',
    current_level INTEGER DEFAULT 0,
    target_level INTEGER DEFAULT 5,
    priority TEXT DEFAULT 'medium',
    status TEXT DEFAULT 'learning',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS skill_prerequisites (
    id TEXT PRIMARY KEY,
    skill_id TEXT NOT NULL,
    prerequisite_skill_id TEXT NOT NULL,
    FOREIGN KEY(skill_id) REFERENCES skills(id) ON DELETE CASCADE,
    FOREIGN KEY(prerequisite_skill_id) REFERENCES skills(id) ON DELETE CASCADE,
    UNIQUE(skill_id, prerequisite_skill_id)
  );

  CREATE TABLE IF NOT EXISTS roadmaps (
    id TEXT PRIMARY KEY,
    skill_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    target_date TEXT,
    status TEXT DEFAULT 'active',
    created_at TEXT NOT NULL,
    FOREIGN KEY(skill_id) REFERENCES skills(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS milestones (
    id TEXT PRIMARY KEY,
    roadmap_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    sequence INTEGER DEFAULT 1,
    status TEXT DEFAULT 'pending',
    due_date TEXT,
    completed_at TEXT,
    FOREIGN KEY(roadmap_id) REFERENCES roadmaps(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS learning_resources (
    id TEXT PRIMARY KEY,
    skill_id TEXT NOT NULL,
    title TEXT NOT NULL,
    resource_type TEXT DEFAULT 'article',
    url TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    status TEXT DEFAULT 'unstarted',
    created_at TEXT NOT NULL,
    FOREIGN KEY(skill_id) REFERENCES skills(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS practice_sessions (
    id TEXT PRIMARY KEY,
    skill_id TEXT NOT NULL,
    duration_minutes INTEGER DEFAULT 0,
    activity TEXT DEFAULT '',
    difficulty INTEGER DEFAULT 3,
    confidence INTEGER DEFAULT 3,
    notes TEXT DEFAULT '',
    practiced_at TEXT NOT NULL,
    FOREIGN KEY(skill_id) REFERENCES skills(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS assessments (
    id TEXT PRIMARY KEY,
    skill_id TEXT NOT NULL,
    score REAL NOT NULL,
    max_score REAL NOT NULL,
    assessment_type TEXT DEFAULT 'self',
    notes TEXT DEFAULT '',
    assessed_at TEXT NOT NULL,
    FOREIGN KEY(skill_id) REFERENCES skills(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_milestones_roadmap
    ON milestones(roadmap_id, sequence);

  CREATE INDEX IF NOT EXISTS idx_practice_skill
    ON practice_sessions(skill_id, practiced_at);
`);

const now = () => new Date().toISOString();
const id = () => randomUUID();

function required(value, field) {
  if (value === undefined || value === null || String(value).trim() === "") {
    throw new Error(`${field} is required`);
  }
  return String(value).trim();
}

function clamp(value, min, max) {
  const number = Number(value);
  return Math.max(min, Math.min(max, Number.isFinite(number) ? number : min));
}

function getSkill(skillId) {
  return db.prepare("SELECT * FROM skills WHERE id = ?").get(skillId) || null;
}

function createSkill(data = {}) {
  const name = required(data.name, "Skill name");
  const timestamp = now();
  const skillId = id();

  db.prepare(`
    INSERT INTO skills
    (id, name, category, description, current_level, target_level,
     priority, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    skillId,
    name,
    data.category || "General",
    data.description || "",
    clamp(data.currentLevel ?? 0, 0, 5),
    clamp(data.targetLevel ?? 5, 1, 5),
    data.priority || "medium",
    "learning",
    timestamp,
    timestamp
  );

  return getSkill(skillId);
}

function listSkills(filters = {}) {
  let sql = "SELECT * FROM skills WHERE 1=1";
  const params = [];

  if (filters.category) {
    sql += " AND category = ?";
    params.push(filters.category);
  }

  if (filters.status) {
    sql += " AND status = ?";
    params.push(filters.status);
  }

  sql += `
    ORDER BY
      CASE priority
        WHEN 'critical' THEN 1
        WHEN 'high' THEN 2
        WHEN 'medium' THEN 3
        ELSE 4
      END,
      updated_at DESC
  `;

  return db.prepare(sql).all(...params);
}

function updateSkill(skillId, changes = {}) {
  const skill = getSkill(skillId);
  if (!skill) throw new Error("Skill not found");

  const allowed = {
    name: "name",
    category: "category",
    description: "description",
    currentLevel: "current_level",
    targetLevel: "target_level",
    priority: "priority",
    status: "status"
  };

  const updates = [];
  const values = [];

  for (const [key, column] of Object.entries(allowed)) {
    if (changes[key] === undefined) continue;

    let value = changes[key];

    if (key === "currentLevel") value = clamp(value, 0, 5);
    if (key === "targetLevel") value = clamp(value, 1, 5);

    updates.push(`${column} = ?`);
    values.push(value);
  }

  if (!updates.length) return skill;

  updates.push("updated_at = ?");
  values.push(now(), skillId);

  db.prepare(`
    UPDATE skills SET ${updates.join(", ")} WHERE id = ?
  `).run(...values);

  return getSkill(skillId);
}

function deleteSkill(skillId) {
  return db.prepare("DELETE FROM skills WHERE id = ?").run(skillId).changes > 0;
}

// ---------- Prerequisites ----------

function addPrerequisite(skillId, prerequisiteSkillId) {
  if (skillId === prerequisiteSkillId) {
    throw new Error("A skill cannot depend on itself");
  }

  if (!getSkill(skillId) || !getSkill(prerequisiteSkillId)) {
    throw new Error("Both skills must exist");
  }

  // Prevent circular dependency chains.
  const reachesTarget = (start, target, visited = new Set()) => {
    if (start === target) return true;
    if (visited.has(start)) return false;
    visited.add(start);

    const children = db.prepare(`
      SELECT prerequisite_skill_id
      FROM skill_prerequisites
      WHERE skill_id = ?
    `).all(start);

    return children.some(item =>
      reachesTarget(item.prerequisite_skill_id, target, visited)
    );
  };

  if (reachesTarget(prerequisiteSkillId, skillId)) {
    throw new Error("This prerequisite would create a circular dependency");
  }

  const linkId = id();

  db.prepare(`
    INSERT OR IGNORE INTO skill_prerequisites
    (id, skill_id, prerequisite_skill_id)
    VALUES (?, ?, ?)
  `).run(linkId, skillId, prerequisiteSkillId);

  return getPrerequisites(skillId);
}

function getPrerequisites(skillId) {
  return db.prepare(`
    SELECT s.*
    FROM skill_prerequisites p
    JOIN skills s ON s.id = p.prerequisite_skill_id
    WHERE p.skill_id = ?
  `).all(skillId);
}

function removePrerequisite(skillId, prerequisiteSkillId) {
  return db.prepare(`
    DELETE FROM skill_prerequisites
    WHERE skill_id = ? AND prerequisite_skill_id = ?
  `).run(skillId, prerequisiteSkillId).changes > 0;
}

function checkPrerequisites(skillId) {
  const prerequisites = getPrerequisites(skillId);

  return {
    ready: prerequisites.every(skill => skill.status === "completed"),
    prerequisites: prerequisites.map(skill => ({
      id: skill.id,
      name: skill.name,
      status: skill.status
    }))
  };
}

// ---------- Learning roadmaps ----------

function createRoadmap(data = {}) {
  const skillId = required(data.skillId, "skillId");

  if (!getSkill(skillId)) throw new Error("Skill not found");

  const roadmapId = id();

  db.prepare(`
    INSERT INTO roadmaps
    (id, skill_id, title, description, target_date, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'active', ?)
  `).run(
    roadmapId,
    skillId,
    required(data.title, "Roadmap title"),
    data.description || "",
    data.targetDate || null,
    now()
  );

  return getRoadmap(roadmapId);
}

function getRoadmap(roadmapId) {
  const roadmap = db.prepare(`
    SELECT r.*, s.name AS skill_name
    FROM roadmaps r
    JOIN skills s ON s.id = r.skill_id
    WHERE r.id = ?
  `).get(roadmapId);

  if (!roadmap) return null;

  return {
    ...roadmap,
    milestones: db.prepare(`
      SELECT * FROM milestones
      WHERE roadmap_id = ?
      ORDER BY sequence ASC
    `).all(roadmapId)
  };
}

function listRoadmaps(skillId = null) {
  const rows = skillId
    ? db.prepare("SELECT id FROM roadmaps WHERE skill_id = ? ORDER BY created_at DESC").all(skillId)
    : db.prepare("SELECT id FROM roadmaps ORDER BY created_at DESC").all();

  return rows.map(row => getRoadmap(row.id));
}

function updateRoadmap(roadmapId, changes = {}) {
  const roadmap = db.prepare("SELECT * FROM roadmaps WHERE id = ?").get(roadmapId);
  if (!roadmap) throw new Error("Roadmap not found");

  const title = changes.title ?? roadmap.title;
  const description = changes.description ?? roadmap.description;
  const targetDate = changes.targetDate ?? roadmap.target_date;
  const status = changes.status ?? roadmap.status;

  db.prepare(`
    UPDATE roadmaps
    SET title = ?, description = ?, target_date = ?, status = ?
    WHERE id = ?
  `).run(title, description, targetDate, status, roadmapId);

  return getRoadmap(roadmapId);
}

function deleteRoadmap(roadmapId) {
  return db.prepare("DELETE FROM roadmaps WHERE id = ?").run(roadmapId).changes > 0;
}

// ---------- Milestones ----------

function createMilestone(data = {}) {
  const roadmapId = required(data.roadmapId, "roadmapId");

  if (!db.prepare("SELECT id FROM roadmaps WHERE id = ?").get(roadmapId)) {
    throw new Error("Roadmap not found");
  }

  const milestoneId = id();

  db.prepare(`
    INSERT INTO milestones
    (id, roadmap_id, title, description, sequence, status, due_date)
    VALUES (?, ?, ?, ?, ?, 'pending', ?)
  `).run(
    milestoneId,
    roadmapId,
    required(data.title, "Milestone title"),
    data.description || "",
    Number(data.sequence) || 1,
    data.dueDate || null
  );

  return db.prepare("SELECT * FROM milestones WHERE id = ?").get(milestoneId);
}

function updateMilestone(milestoneId, changes = {}) {
  const existing = db.prepare(
    "SELECT * FROM milestones WHERE id = ?"
  ).get(milestoneId);

  if (!existing) throw new Error("Milestone not found");

  const status = changes.status ?? existing.status;
  const completedAt = status === "completed"
    ? (existing.completed_at || now())
    : null;

  db.prepare(`
    UPDATE milestones
    SET title = ?, description = ?, sequence = ?,
        status = ?, due_date = ?, completed_at = ?
    WHERE id = ?
  `).run(
    changes.title ?? existing.title,
    changes.description ?? existing.description,
    changes.sequence ?? existing.sequence,
    status,
    changes.dueDate ?? existing.due_date,
    completedAt,
    milestoneId
  );

  return db.prepare(
    "SELECT * FROM milestones WHERE id = ?"
  ).get(milestoneId);
}

function completeMilestone(milestoneId) {
  return updateMilestone(milestoneId, { status: "completed" });
}

function deleteMilestone(milestoneId) {
  return db.prepare(
    "DELETE FROM milestones WHERE id = ?"
  ).run(milestoneId).changes > 0;
}

// ---------- Learning resources ----------

function addResource(data = {}) {
  const skillId = required(data.skillId, "skillId");

  if (!getSkill(skillId)) throw new Error("Skill not found");

  const resourceId = id();

  db.prepare(`
    INSERT INTO learning_resources
    (id, skill_id, title, resource_type, url, notes, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'unstarted', ?)
  `).run(
    resourceId,
    skillId,
    required(data.title, "Resource title"),
    data.resourceType || "article",
    data.url || "",
    data.notes || "",
    now()
  );

  return db.prepare(
    "SELECT * FROM learning_resources WHERE id = ?"
  ).get(resourceId);
}

function listResources(skillId) {
  return db.prepare(`
    SELECT * FROM learning_resources
    WHERE skill_id = ?
    ORDER BY created_at DESC
  `).all(skillId);
}

function updateResource(resourceId, changes = {}) {
  const existing = db.prepare(
    "SELECT * FROM learning_resources WHERE id = ?"
  ).get(resourceId);

  if (!existing) throw new Error("Resource not found");

  db.prepare(`
    UPDATE learning_resources
    SET title = ?, resource_type = ?, url = ?, notes = ?, status = ?
    WHERE id = ?
  `).run(
    changes.title ?? existing.title,
    changes.resourceType ?? existing.resource_type,
    changes.url ?? existing.url,
    changes.notes ?? existing.notes,
    changes.status ?? existing.status,
    resourceId
  );

  return db.prepare(
    "SELECT * FROM learning_resources WHERE id = ?"
  ).get(resourceId);
}

function deleteResource(resourceId) {
  return db.prepare(
    "DELETE FROM learning_resources WHERE id = ?"
  ).run(resourceId).changes > 0;
}

// ---------- Practice tracking ----------

function recordPractice(data = {}) {
  const skillId = required(data.skillId, "skillId");

  if (!getSkill(skillId)) throw new Error("Skill not found");

  const practiceId = id();

  db.prepare(`
    INSERT INTO practice_sessions
    (id, skill_id, duration_minutes, activity, difficulty,
     confidence, notes, practiced_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    practiceId,
    skillId,
    clamp(data.durationMinutes ?? 0, 0, 1440),
    data.activity || "",
    clamp(data.difficulty ?? 3, 1, 5),
    clamp(data.confidence ?? 3, 1, 5),
    data.notes || "",
    data.practicedAt || now()
  );

  return db.prepare(
    "SELECT * FROM practice_sessions WHERE id = ?"
  ).get(practiceId);
}

function listPractice(skillId, limit = 50) {
  return db.prepare(`
    SELECT * FROM practice_sessions
    WHERE skill_id = ?
    ORDER BY practiced_at DESC
    LIMIT ?
  `).all(skillId, clamp(limit, 1, 500));
}

// ---------- Assessments ----------

function recordAssessment(data = {}) {
  const skillId = required(data.skillId, "skillId");

  if (!getSkill(skillId)) throw new Error("Skill not found");

  const maxScore = Number(data.maxScore);
  const score = Number(data.score);

  if (!Number.isFinite(maxScore) || maxScore <= 0) {
    throw new Error("maxScore must be greater than zero");
  }

  if (!Number.isFinite(score) || score < 0 || score > maxScore) {
    throw new Error("score must be between zero and maxScore");
  }

  const assessmentId = id();

  db.prepare(`
    INSERT INTO assessments
    (id, skill_id, score, max_score, assessment_type, notes, assessed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    assessmentId,
    skillId,
    score,
    maxScore,
    data.assessmentType || "self",
    data.notes || "",
    data.assessedAt || now()
  );

  return db.prepare(
    "SELECT * FROM assessments WHERE id = ?"
  ).get(assessmentId);
}

function listAssessments(skillId) {
  return db.prepare(`
    SELECT * FROM assessments
    WHERE skill_id = ?
    ORDER BY assessed_at DESC
  `).all(skillId);
}

// ---------- Intelligence and recommendations ----------

function getSkillProgress(skillId) {
  const skill = getSkill(skillId);
  if (!skill) throw new Error("Skill not found");

  const practice = db.prepare(`
    SELECT
      COUNT(*) AS sessions,
      COALESCE(SUM(duration_minutes), 0) AS total_minutes,
      COALESCE(AVG(confidence), 0) AS average_confidence
    FROM practice_sessions WHERE skill_id = ?
  `).get(skillId);

  const assessment = db.prepare(`
    SELECT score, max_score, assessed_at
    FROM assessments
    WHERE skill_id = ?
    ORDER BY assessed_at DESC
    LIMIT 1
  `).get(skillId);

  const roadmapStats = db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN m.status = 'completed' THEN 1 ELSE 0 END) AS completed
    FROM milestones m
    JOIN roadmaps r ON r.id = m.roadmap_id
    WHERE r.skill_id = ?
  `).get(skillId);

  const levelProgress = Math.round(
    (skill.current_level / skill.target_level) * 100
  );

  const assessmentPercent = assessment
    ? Math.round((assessment.score / assessment.max_score) * 100)
    : null;

  return {
    skill,
    levelProgress,
    practiceSessions: practice.sessions,
    practiceMinutes: practice.total_minutes,
    averageConfidence: Number(practice.average_confidence.toFixed(2)),
    latestAssessment: assessment || null,
    latestAssessmentPercent: assessmentPercent,
    milestones: {
      total: roadmapStats.total || 0,
      completed: roadmapStats.completed || 0
    }
  };
}

function getRecommendations() {
  const skills = listSkills({ status: "learning" });

  return skills.map(skill => {
    const progress = getSkillProgress(skill.id);
    const prerequisites = checkPrerequisites(skill.id);

    let nextAction = "Complete a practice session";

    if (!prerequisites.ready) {
      nextAction = "Complete prerequisite skills first";
    } else if (progress.practiceSessions === 0) {
      nextAction = "Start your first practice session";
    } else if (!progress.latestAssessment) {
      nextAction = "Take a skill assessment";
    } else if (progress.latestAssessmentPercent < 60) {
      nextAction = "Revise weak areas and practise again";
    } else if (progress.levelProgress >= 100) {
      nextAction = "Update your target level or mark this skill completed";
    } else {
      nextAction = "Advance to the next learning milestone";
    }

    return {
      skillId: skill.id,
      skillName: skill.name,
      priority: skill.priority,
      progress: progress.levelProgress,
      nextAction,
      prerequisitesReady: prerequisites.ready
    };
  }).sort((a, b) => {
    const priority = { critical: 0, high: 1, medium: 2, low: 3 };
    return (priority[a.priority] ?? 4) - (priority[b.priority] ?? 4);
  });
}

function getSkillAnalytics() {
  const skills = listSkills();

  const totals = db.prepare(`
    SELECT
      COUNT(*) AS practice_sessions,
      COALESCE(SUM(duration_minutes), 0) AS practice_minutes
    FROM practice_sessions
  `).get();

  const assessments = db.prepare(`
    SELECT COUNT(*) AS total,
           COALESCE(AVG(score * 100.0 / max_score), 0) AS average_score
    FROM assessments
  `).get();

  const milestoneStats = db.prepare(`
    SELECT COUNT(*) AS total,
           SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed
    FROM milestones
  `).get();

  const completedSkills = skills.filter(
    skill => skill.status === "completed"
  ).length;

  const averageProgress = skills.length
    ? Math.round(
        skills.reduce(
          (sum, skill) =>
            sum + (skill.current_level / skill.target_level) * 100,
          0
        ) / skills.length
      )
    : 0;

  return {
    totalSkills: skills.length,
    completedSkills,
    activeSkills: skills.filter(s => s.status === "learning").length,
    averageProgress,
    practiceSessions: totals.practice_sessions,
    practiceMinutes: totals.practice_minutes,
    assessments: assessments.total,
    averageAssessmentScore: Number(assessments.average_score.toFixed(1)),
    milestones: {
      total: milestoneStats.total || 0,
      completed: milestoneStats.completed || 0
    }
  };
}

function getSkillsOverview() {
  return {
    analytics: getSkillAnalytics(),
    skills: listSkills(),
    recommendations: getRecommendations(),
    activeRoadmaps: db.prepare(`
      SELECT COUNT(*) AS count FROM roadmaps WHERE status = 'active'
    `).get().count
  };
}

module.exports = {
  createSkill,
  getSkill,
  listSkills,
  updateSkill,
  deleteSkill,
  addPrerequisite,
  getPrerequisites,
  removePrerequisite,
  checkPrerequisites,
  createRoadmap,
  getRoadmap,
  listRoadmaps,
  updateRoadmap,
  deleteRoadmap,
  createMilestone,
  updateMilestone,
  completeMilestone,
  deleteMilestone,
  addResource,
  listResources,
  updateResource,
  deleteResource,
  recordPractice,
  listPractice,
  recordAssessment,
  listAssessments,
  getSkillProgress,
  getRecommendations,
  getSkillAnalytics,
  getSkillsOverview
};
