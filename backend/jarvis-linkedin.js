
"use strict";

const { DatabaseSync } = require("node:sqlite");
const { randomUUID } = require("node:crypto");
const path = require("node:path");

const db = new DatabaseSync(
  path.join(__dirname, "jarvis-linkedin.db")
);

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS linkedin_contacts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    headline TEXT DEFAULT '',
    profile_url TEXT DEFAULT '',
    company TEXT DEFAULT '',
    relationship TEXT DEFAULT 'new',
    notes TEXT DEFAULT '',
    last_contacted_at TEXT,
    followup_date TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS linkedin_leads (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    company TEXT DEFAULT '',
    url TEXT DEFAULT '',
    lead_type TEXT DEFAULT 'job',
    status TEXT DEFAULT 'saved',
    priority TEXT DEFAULT 'medium',
    notes TEXT DEFAULT '',
    deadline TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS linkedin_posts (
    id TEXT PRIMARY KEY,
    title TEXT DEFAULT '',
    content TEXT NOT NULL,
    post_type TEXT DEFAULT 'general',
    status TEXT DEFAULT 'draft',
    scheduled_at TEXT,
    published_at TEXT,
    provider_post_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS linkedin_activities (
    id TEXT PRIMARY KEY,
    contact_id TEXT,
    lead_id TEXT,
    post_id TEXT,
    activity_type TEXT NOT NULL,
    description TEXT DEFAULT '',
    occurred_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS linkedin_followups (
    id TEXT PRIMARY KEY,
    contact_id TEXT,
    title TEXT NOT NULL,
    due_at TEXT,
    status TEXT DEFAULT 'pending',
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    completed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS linkedin_content_calendar (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL,
    scheduled_at TEXT NOT NULL,
    status TEXT DEFAULT 'planned',
    created_at TEXT NOT NULL,
    FOREIGN KEY(post_id) REFERENCES linkedin_posts(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS linkedin_audit (
    id TEXT PRIMARY KEY,
    action TEXT NOT NULL,
    entity_type TEXT DEFAULT '',
    entity_id TEXT DEFAULT '',
    details TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_linkedin_contacts_followup
    ON linkedin_contacts(followup_date);

  CREATE INDEX IF NOT EXISTS idx_linkedin_leads_status
    ON linkedin_leads(status, priority);

  CREATE INDEX IF NOT EXISTS idx_linkedin_posts_status
    ON linkedin_posts(status, scheduled_at);
`);

const now = () => new Date().toISOString();
const id = () => randomUUID();

function required(value, field) {
  if (value === undefined || value === null || String(value).trim() === "") {
    throw new Error(`${field} is required`);
  }
  return String(value).trim();
}

function audit(action, entityType, entityId, details = "") {
  db.prepare(`
    INSERT INTO linkedin_audit
    (id, action, entity_type, entity_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id(), action, entityType, entityId || "", details, now());
}

function logActivity(data = {}) {
  db.prepare(`
    INSERT INTO linkedin_activities
    (id, contact_id, lead_id, post_id, activity_type, description, occurred_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id(),
    data.contactId || null,
    data.leadId || null,
    data.postId || null,
    required(data.activityType, "Activity type"),
    data.description || "",
    data.occurredAt || now()
  );

  return true;
}

// ---------- Networking CRM ----------

function createContact(data = {}) {
  const contactId = id();
  const timestamp = now();

  db.prepare(`
    INSERT INTO linkedin_contacts
    (id, name, headline, profile_url, company, relationship,
     notes, last_contacted_at, followup_date, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    contactId,
    required(data.name, "Contact name"),
    data.headline || "",
    data.profileUrl || "",
    data.company || "",
    data.relationship || "new",
    data.notes || "",
    data.lastContactedAt || null,
    data.followupDate || null,
    timestamp,
    timestamp
  );

  audit("contact_created", "contact", contactId);
  return getContact(contactId);
}

function getContact(contactId) {
  return db.prepare(
    "SELECT * FROM linkedin_contacts WHERE id = ?"
  ).get(contactId) || null;
}

function listContacts(filters = {}) {
  let sql = "SELECT * FROM linkedin_contacts WHERE 1=1";
  const params = [];

  if (filters.relationship) {
    sql += " AND relationship = ?";
    params.push(filters.relationship);
  }

  if (filters.company) {
    sql += " AND company LIKE ?";
    params.push(`%${filters.company}%`);
  }

  if (filters.search) {
    sql += " AND (name LIKE ? OR headline LIKE ? OR company LIKE ?)";
    const term = `%${filters.search}%`;
    params.push(term, term, term);
  }

  sql += " ORDER BY updated_at DESC LIMIT ?";
  params.push(Math.max(1, Math.min(Number(filters.limit) || 100, 500)));

  return db.prepare(sql).all(...params);
}

function updateContact(contactId, changes = {}) {
  const contact = getContact(contactId);
  if (!contact) throw new Error("Contact not found");

  db.prepare(`
    UPDATE linkedin_contacts
    SET name = ?, headline = ?, profile_url = ?, company = ?,
        relationship = ?, notes = ?, last_contacted_at = ?,
        followup_date = ?, updated_at = ?
    WHERE id = ?
  `).run(
    changes.name ?? contact.name,
    changes.headline ?? contact.headline,
    changes.profileUrl ?? contact.profile_url,
    changes.company ?? contact.company,
    changes.relationship ?? contact.relationship,
    changes.notes ?? contact.notes,
    changes.lastContactedAt ?? contact.last_contacted_at,
    changes.followupDate ?? contact.followup_date,
    now(),
    contactId
  );

  audit("contact_updated", "contact", contactId);
  return getContact(contactId);
}

function deleteContact(contactId) {
  const result = db.prepare(
    "DELETE FROM linkedin_contacts WHERE id = ?"
  ).run(contactId);

  if (result.changes) audit("contact_deleted", "contact", contactId);
  return result.changes > 0;
}

function recordContactInteraction(contactId, description) {
  const contact = getContact(contactId);
  if (!contact) throw new Error("Contact not found");

  updateContact(contactId, {
    lastContactedAt: now()
  });

  logActivity({
    contactId,
    activityType: "contact_interaction",
    description: description || "Contact interaction recorded"
  });

  return getContact(contactId);
}

// ---------- Job and opportunity leads ----------

function createLead(data = {}) {
  const leadId = id();
  const timestamp = now();

  db.prepare(`
    INSERT INTO linkedin_leads
    (id, title, company, url, lead_type, status, priority,
     notes, deadline, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    leadId,
    required(data.title, "Lead title"),
    data.company || "",
    data.url || "",
    data.leadType || "job",
    data.status || "saved",
    data.priority || "medium",
    data.notes || "",
    data.deadline || null,
    timestamp,
    timestamp
  );

  audit("lead_created", "lead", leadId);
  return getLead(leadId);
}

function getLead(leadId) {
  return db.prepare(
    "SELECT * FROM linkedin_leads WHERE id = ?"
  ).get(leadId) || null;
}

function listLeads(filters = {}) {
  let sql = "SELECT * FROM linkedin_leads WHERE 1=1";
  const params = [];

  if (filters.status) {
    sql += " AND status = ?";
    params.push(filters.status);
  }

  if (filters.leadType) {
    sql += " AND lead_type = ?";
    params.push(filters.leadType);
  }

  if (filters.search) {
    sql += " AND (title LIKE ? OR company LIKE ?)";
    const term = `%${filters.search}%`;
    params.push(term, term);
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
    LIMIT ?
  `;

  params.push(Math.max(1, Math.min(Number(filters.limit) || 100, 500)));

  return db.prepare(sql).all(...params);
}

function updateLead(leadId, changes = {}) {
  const lead = getLead(leadId);
  if (!lead) throw new Error("Lead not found");

  db.prepare(`
    UPDATE linkedin_leads
    SET title = ?, company = ?, url = ?, lead_type = ?,
        status = ?, priority = ?, notes = ?, deadline = ?,
        updated_at = ?
    WHERE id = ?
  `).run(
    changes.title ?? lead.title,
    changes.company ?? lead.company,
    changes.url ?? lead.url,
    changes.leadType ?? lead.lead_type,
    changes.status ?? lead.status,
    changes.priority ?? lead.priority,
    changes.notes ?? lead.notes,
    changes.deadline ?? lead.deadline,
    now(),
    leadId
  );

  audit("lead_updated", "lead", leadId);
  return getLead(leadId);
}

function deleteLead(leadId) {
  return db.prepare(
    "DELETE FROM linkedin_leads WHERE id = ?"
  ).run(leadId).changes > 0;
}

// ---------- Post drafts and publishing ----------

function createPost(data = {}) {
  const postId = id();
  const timestamp = now();

  db.prepare(`
    INSERT INTO linkedin_posts
    (id, title, content, post_type, status, scheduled_at,
     created_at, updated_at)
    VALUES (?, ?, ?, ?, 'draft', ?, ?, ?)
  `).run(
    postId,
    data.title || "",
    required(data.content, "Post content"),
    data.postType || "general",
    data.scheduledAt || null,
    timestamp,
    timestamp
  );

  audit("post_drafted", "post", postId);
  return getPost(postId);
}

function getPost(postId) {
  return db.prepare(
    "SELECT * FROM linkedin_posts WHERE id = ?"
  ).get(postId) || null;
}

function listPosts(status = null) {
  if (status) {
    return db.prepare(`
      SELECT * FROM linkedin_posts
      WHERE status = ?
      ORDER BY created_at DESC
    `).all(status);
  }

  return db.prepare(
    "SELECT * FROM linkedin_posts ORDER BY created_at DESC"
  ).all();
}

function updatePost(postId, changes = {}) {
  const post = getPost(postId);
  if (!post) throw new Error("Post not found");

  if (post.status === "published") {
    throw new Error("Published posts cannot be edited");
  }

  db.prepare(`
    UPDATE linkedin_posts
    SET title = ?, content = ?, post_type = ?,
        scheduled_at = ?, status = 'draft', updated_at = ?
    WHERE id = ?
  `).run(
    changes.title ?? post.title,
    changes.content ?? post.content,
    changes.postType ?? post.post_type,
    changes.scheduledAt ?? post.scheduled_at,
    now(),
    postId
  );

  audit("post_updated", "post", postId);
  return getPost(postId);
}

function approvePost(postId) {
  const post = getPost(postId);
  if (!post) throw new Error("Post not found");

  if (post.status === "published") {
    throw new Error("Post already published");
  }

  db.prepare(`
    UPDATE linkedin_posts
    SET status = 'approved', updated_at = ?
    WHERE id = ?
  `).run(now(), postId);

  audit("post_approved", "post", postId);
  return getPost(postId);
}

async function publishApprovedPost(postId, provider) {
  const post = getPost(postId);
  if (!post) throw new Error("Post not found");

  if (post.status !== "approved") {
    throw new Error("Post must be approved before publishing");
  }

  if (!provider || typeof provider.publishPost !== "function") {
    throw new Error("LinkedIn publishing provider is not connected");
  }

  audit("publish_requested", "post", postId);

  const result = await provider.publishPost({
    content: post.content
  });

  if (!result || result.success !== true || !result.postId) {
    audit("publish_failed", "post", postId, "Provider did not confirm publication");
    throw new Error("LinkedIn provider did not confirm publication");
  }

  db.prepare(`
    UPDATE linkedin_posts
    SET status = 'published',
        published_at = ?,
        provider_post_id = ?,
        updated_at = ?
    WHERE id = ?
  `).run(now(), result.postId, now(), postId);

  audit("post_published", "post", postId, result.postId);

  return getPost(postId);
}

function deletePost(postId) {
  const post = getPost(postId);
  if (!post) return false;

  if (post.status === "published") {
    throw new Error("Published post cannot be deleted from this workspace");
  }

  return db.prepare(
    "DELETE FROM linkedin_posts WHERE id = ?"
  ).run(postId).changes > 0;
}

// ---------- Content calendar ----------

function schedulePost(postId, scheduledAt) {
  const post = getPost(postId);
  if (!post) throw new Error("Post not found");

  if (post.status === "published") {
    throw new Error("Post already published");
  }

  required(scheduledAt, "Scheduled date");

  const calendarId = id();

  db.prepare(`
    INSERT INTO linkedin_content_calendar
    (id, post_id, scheduled_at, status, created_at)
    VALUES (?, ?, ?, 'planned', ?)
  `).run(calendarId, postId, scheduledAt, now());

  updatePost(postId, { scheduledAt });

  return db.prepare(
    "SELECT * FROM linkedin_content_calendar WHERE id = ?"
  ).get(calendarId);
}

function getContentCalendar() {
  return db.prepare(`
    SELECT c.*, p.title, p.content, p.status AS post_status
    FROM linkedin_content_calendar c
    JOIN linkedin_posts p ON p.id = c.post_id
    ORDER BY c.scheduled_at ASC
  `).all();
}

// ---------- Follow-ups ----------

function createFollowup(data = {}) {
  if (data.contactId && !getContact(data.contactId)) {
    throw new Error("Contact not found");
  }

  const followupId = id();

  db.prepare(`
    INSERT INTO linkedin_followups
    (id, contact_id, title, due_at, status, notes, created_at)
    VALUES (?, ?, ?, ?, 'pending', ?, ?)
  `).run(
    followupId,
    data.contactId || null,
    required(data.title, "Follow-up title"),
    data.dueAt || null,
    data.notes || "",
    now()
  );

  audit("followup_created", "followup", followupId);
  return getFollowup(followupId);
}

function getFollowup(followupId) {
  return db.prepare(
    "SELECT * FROM linkedin_followups WHERE id = ?"
  ).get(followupId) || null;
}

function listFollowups(status = null) {
  if (status) {
    return db.prepare(`
      SELECT * FROM linkedin_followups
      WHERE status = ?
      ORDER BY due_at ASC
    `).all(status);
  }

  return db.prepare(`
    SELECT * FROM linkedin_followups
    ORDER BY due_at ASC
  `).all();
}

function completeFollowup(followupId) {
  const result = db.prepare(`
    UPDATE linkedin_followups
    SET status = 'completed', completed_at = ?
    WHERE id = ?
  `).run(now(), followupId);

  if (!result.changes) throw new Error("Follow-up not found");

  audit("followup_completed", "followup", followupId);
  return getFollowup(followupId);
}

// ---------- Activity and intelligence ----------

function listActivities(limit = 100) {
  return db.prepare(`
    SELECT * FROM linkedin_activities
    ORDER BY occurred_at DESC
    LIMIT ?
  `).all(Math.max(1, Math.min(Number(limit) || 100, 500)));
}

function getRecommendations() {
  const overdue = listFollowups("pending").filter(
    item => item.due_at && new Date(item.due_at) < new Date()
  );

  const contactsDue = db.prepare(`
    SELECT * FROM linkedin_contacts
    WHERE followup_date IS NOT NULL
      AND followup_date <= ?
    ORDER BY followup_date ASC
  `).all(now());

  const draftPosts = listPosts("draft");
  const approvedPosts = listPosts("approved");

  const openLeads = listLeads({ status: "saved", limit: 100 });

  return [
    ...overdue.map(item => ({
      type: "overdue_followup",
      priority: "high",
      title: item.title,
      entityId: item.id,
      action: "Complete or reschedule this follow-up"
    })),
    ...contactsDue.map(item => ({
      type: "contact_followup",
      priority: "medium",
      title: `Follow up with ${item.name}`,
      entityId: item.id,
      action: "Review the relationship and contact history"
    })),
    ...approvedPosts.map(item => ({
      type: "approved_post",
      priority: "medium",
      title: item.title || "Approved LinkedIn post",
      entityId: item.id,
      action: "Publish through a connected provider"
    })),
    ...draftPosts.map(item => ({
      type: "post_draft",
      priority: "low",
      title: item.title || "Unfinished LinkedIn post",
      entityId: item.id,
      action: "Review and approve the draft"
    })),
    ...openLeads.slice(0, 5).map(item => ({
      type: "job_lead",
      priority: item.priority,
      title: `${item.title} — ${item.company}`,
      entityId: item.id,
      action: "Review this saved opportunity"
    }))
  ];
}

function getLinkedInAnalytics() {
  const contacts = db.prepare(`
    SELECT COUNT(*) AS total,
      SUM(CASE WHEN relationship = 'connected' THEN 1 ELSE 0 END) AS connected
    FROM linkedin_contacts
  `).get();

  const leads = db.prepare(`
    SELECT COUNT(*) AS total,
      SUM(CASE WHEN status = 'applied' THEN 1 ELSE 0 END) AS applied
    FROM linkedin_leads
  `).get();

  const posts = db.prepare(`
    SELECT COUNT(*) AS total,
      SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS drafts,
      SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
      SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published
    FROM linkedin_posts
  `).get();

  const followups = db.prepare(`
    SELECT COUNT(*) AS total,
      SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending
    FROM linkedin_followups
  `).get();

  return { contacts, leads, posts, followups };
}

function getOverview() {
  return {
    analytics: getLinkedInAnalytics(),
    contactsToFollowUp: db.prepare(`
      SELECT * FROM linkedin_contacts
      WHERE followup_date IS NOT NULL
        AND followup_date <= ?
      ORDER BY followup_date ASC
      LIMIT 10
    `).all(now()),
    savedLeads: listLeads({ status: "saved", limit: 10 }),
    drafts: listPosts("draft").slice(0, 10),
    followups: listFollowups("pending").slice(0, 10),
    recommendations: getRecommendations().slice(0, 20)
  };
}

function getAuditHistory(limit = 100) {
  return db.prepare(`
    SELECT * FROM linkedin_audit
    ORDER BY created_at DESC
    LIMIT ?
  `).all(Math.max(1, Math.min(Number(limit) || 100, 500)));
}

module.exports = {
  createContact,
  getContact,
  listContacts,
  updateContact,
  deleteContact,
  recordContactInteraction,
  createLead,
  getLead,
  listLeads,
  updateLead,
  deleteLead,
  createPost,
  getPost,
  listPosts,
  updatePost,
  approvePost,
  publishApprovedPost,
  deletePost,
  schedulePost,
  getContentCalendar,
  createFollowup,
  getFollowup,
  listFollowups,
  completeFollowup,
  logActivity,
  listActivities,
  getRecommendations,
  getLinkedInAnalytics,
  getOverview,
  getAuditHistory
};
