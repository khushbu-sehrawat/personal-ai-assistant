
"use strict";

const { DatabaseSync } = require("node:sqlite");
const { randomUUID } = require("node:crypto");
const path = require("node:path");

const db = new DatabaseSync(
  path.join(__dirname, "jarvis-email.db")
);

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS emails (
    id TEXT PRIMARY KEY,
    provider_id TEXT UNIQUE,
    thread_id TEXT,
    sender TEXT NOT NULL,
    recipient TEXT DEFAULT '',
    subject TEXT DEFAULT '',
    body TEXT DEFAULT '',
    received_at TEXT,
    priority TEXT DEFAULT 'normal',
    category TEXT DEFAULT 'general',
    status TEXT DEFAULT 'unread',
    summary TEXT DEFAULT '',
    requires_reply INTEGER DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS email_drafts (
    id TEXT PRIMARY KEY,
    email_id TEXT,
    recipient TEXT NOT NULL,
    subject TEXT DEFAULT '',
    body TEXT NOT NULL,
    status TEXT DEFAULT 'draft',
    approved_at TEXT,
    sent_at TEXT,
    provider_message_id TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY(email_id) REFERENCES emails(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS email_followups (
    id TEXT PRIMARY KEY,
    email_id TEXT,
    title TEXT NOT NULL,
    due_at TEXT,
    status TEXT DEFAULT 'pending',
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    completed_at TEXT,
    FOREIGN KEY(email_id) REFERENCES emails(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS email_rules (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    sender_contains TEXT DEFAULT '',
    subject_contains TEXT DEFAULT '',
    category TEXT DEFAULT 'general',
    priority TEXT DEFAULT 'normal',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS email_audit (
    id TEXT PRIMARY KEY,
    draft_id TEXT,
    action TEXT NOT NULL,
    details TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_emails_received
    ON emails(received_at DESC);

  CREATE INDEX IF NOT EXISTS idx_emails_priority
    ON emails(priority, status);

  CREATE INDEX IF NOT EXISTS idx_followups_due
    ON email_followups(status, due_at);
`);

const now = () => new Date().toISOString();
const id = () => randomUUID();

function required(value, field) {
  if (value === undefined || value === null || String(value).trim() === "") {
    throw new Error(`${field} is required`);
  }
  return String(value).trim();
}

function audit(draftId, action, details = "") {
  db.prepare(`
    INSERT INTO email_audit
    (id, draft_id, action, details, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(id(), draftId || null, action, details, now());
}

// ---------- Email classification ----------

function classifyEmail(email = {}) {
  const subject = String(email.subject || "").toLowerCase();
  const body = String(email.body || "").toLowerCase();
  const sender = String(email.sender || "").toLowerCase();
  const text = `${subject} ${body}`;

  let priority = "normal";
  let category = "general";
  let requiresReply = false;

  const urgentTerms = [
    "urgent", "asap", "immediately", "deadline today",
    "final notice", "action required"
  ];

  const opportunityTerms = [
    "internship", "job opportunity", "interview",
    "recruitment", "application", "offer letter"
  ];

  const academicTerms = [
    "assignment", "exam", "examination", "university",
    "attendance", "result", "semester"
  ];

  const actionTerms = [
    "please confirm", "please reply", "let me know",
    "respond", "send us", "kindly share", "can you"
  ];

  if (urgentTerms.some(term => text.includes(term))) {
    priority = "urgent";
  } else if (opportunityTerms.some(term => text.includes(term))) {
    priority = "high";
    category = "career";
  }

  if (opportunityTerms.some(term => text.includes(term))) {
    category = "career";
    priority = priority === "urgent" ? "urgent" : "high";
  } else if (academicTerms.some(term => text.includes(term))) {
    category = "academic";
  } else if (
    text.includes("invoice") ||
    text.includes("payment") ||
    text.includes("receipt")
  ) {
    category = "finance";
  } else if (
    sender.includes("noreply") ||
    sender.includes("no-reply")
  ) {
    category = "automated";
  }

  requiresReply = actionTerms.some(term => text.includes(term));

  return { priority, category, requiresReply };
}

// ---------- Inbox management ----------

function saveEmail(data = {}) {
  const sender = required(data.sender, "Sender");
  const classification = classifyEmail(data);

  const providerId = data.providerId || null;

  if (providerId) {
    const existing = db.prepare(
      "SELECT * FROM emails WHERE provider_id = ?"
    ).get(providerId);

    if (existing) return existing;
  }

  const emailId = id();

  db.prepare(`
    INSERT INTO emails
    (id, provider_id, thread_id, sender, recipient, subject,
     body, received_at, priority, category, status,
     summary, requires_reply, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    emailId,
    providerId,
    data.threadId || null,
    sender,
    data.recipient || "",
    data.subject || "",
    data.body || "",
    data.receivedAt || now(),
    data.priority || classification.priority,
    data.category || classification.category,
    data.status || "unread",
    data.summary || "",
    data.requiresReply === undefined
      ? Number(classification.requiresReply)
      : Number(Boolean(data.requiresReply)),
    now()
  );

  return getEmail(emailId);
}

function getEmail(emailId) {
  return db.prepare(
    "SELECT * FROM emails WHERE id = ?"
  ).get(emailId) || null;
}

function listEmails(filters = {}) {
  let sql = "SELECT * FROM emails WHERE 1=1";
  const params = [];

  if (filters.status) {
    sql += " AND status = ?";
    params.push(filters.status);
  }

  if (filters.priority) {
    sql += " AND priority = ?";
    params.push(filters.priority);
  }

  if (filters.category) {
    sql += " AND category = ?";
    params.push(filters.category);
  }

  if (filters.search) {
    sql += " AND (subject LIKE ? OR sender LIKE ? OR body LIKE ?)";
    const term = `%${filters.search}%`;
    params.push(term, term, term);
  }

  sql += " ORDER BY received_at DESC LIMIT ?";
  params.push(Math.max(1, Math.min(Number(filters.limit) || 100, 500)));

  return db.prepare(sql).all(...params);
}

function updateEmailStatus(emailId, status) {
  const allowed = ["unread", "read", "archived", "starred"];

  if (!allowed.includes(status)) {
    throw new Error("Invalid email status");
  }

  const result = db.prepare(
    "UPDATE emails SET status = ? WHERE id = ?"
  ).run(status, emailId);

  if (!result.changes) throw new Error("Email not found");

  return getEmail(emailId);
}

function deleteEmail(emailId) {
  return db.prepare(
    "DELETE FROM emails WHERE id = ?"
  ).run(emailId).changes > 0;
}

// ---------- Summaries and priorities ----------

function saveSummary(emailId, summary) {
  required(summary, "Summary");

  const result = db.prepare(
    "UPDATE emails SET summary = ? WHERE id = ?"
  ).run(summary, emailId);

  if (!result.changes) throw new Error("Email not found");

  return getEmail(emailId);
}

function getPriorityInbox() {
  return db.prepare(`
    SELECT * FROM emails
    WHERE status != 'archived'
    ORDER BY
      CASE priority
        WHEN 'urgent' THEN 1
        WHEN 'high' THEN 2
        WHEN 'normal' THEN 3
        ELSE 4
      END,
      received_at DESC
    LIMIT 100
  `).all();
}

function getEmailsRequiringReply() {
  return db.prepare(`
    SELECT * FROM emails
    WHERE requires_reply = 1
      AND status != 'archived'
    ORDER BY received_at DESC
  `).all();
}

// ---------- Draft management ----------

function createDraft(data = {}) {
  const recipient = required(data.recipient, "Recipient");
  const body = required(data.body, "Draft body");

  if (data.emailId && !getEmail(data.emailId)) {
    throw new Error("Referenced email not found");
  }

  const draftId = id();

  db.prepare(`
    INSERT INTO email_drafts
    (id, email_id, recipient, subject, body, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'draft', ?)
  `).run(
    draftId,
    data.emailId || null,
    recipient,
    data.subject || "",
    body,
    now()
  );

  audit(draftId, "draft_created");

  return getDraft(draftId);
}

function getDraft(draftId) {
  return db.prepare(
    "SELECT * FROM email_drafts WHERE id = ?"
  ).get(draftId) || null;
}

function listDrafts(status = null) {
  if (status) {
    return db.prepare(`
      SELECT * FROM email_drafts
      WHERE status = ?
      ORDER BY created_at DESC
    `).all(status);
  }

  return db.prepare(
    "SELECT * FROM email_drafts ORDER BY created_at DESC"
  ).all();
}

function updateDraft(draftId, changes = {}) {
  const draft = getDraft(draftId);

  if (!draft) throw new Error("Draft not found");

  if (draft.status === "sent") {
    throw new Error("A sent email cannot be edited");
  }

  db.prepare(`
    UPDATE email_drafts
    SET recipient = ?, subject = ?, body = ?, status = 'draft',
        approved_at = NULL
    WHERE id = ?
  `).run(
    changes.recipient ?? draft.recipient,
    changes.subject ?? draft.subject,
    changes.body ?? draft.body,
    draftId
  );

  audit(draftId, "draft_updated");

  return getDraft(draftId);
}

function deleteDraft(draftId) {
  const draft = getDraft(draftId);

  if (!draft) return false;
  if (draft.status === "sent") {
    throw new Error("A sent email cannot be deleted from the audit history");
  }

  db.prepare(
    "DELETE FROM email_drafts WHERE id = ?"
  ).run(draftId);

  audit(draftId, "draft_deleted");

  return true;
}

// ---------- Approval and sending ----------

function approveDraft(draftId) {
  const draft = getDraft(draftId);

  if (!draft) throw new Error("Draft not found");
  if (draft.status === "sent") throw new Error("Email already sent");

  db.prepare(`
    UPDATE email_drafts
    SET status = 'approved', approved_at = ?
    WHERE id = ?
  `).run(now(), draftId);

  audit(draftId, "draft_approved");

  return getDraft(draftId);
}

async function sendApprovedDraft(draftId, provider) {
  const draft = getDraft(draftId);

  if (!draft) throw new Error("Draft not found");
  if (draft.status !== "approved") {
    throw new Error("Draft must be approved before sending");
  }

  if (!provider || typeof provider.sendEmail !== "function") {
    throw new Error("No email provider is configured");
  }

  audit(draftId, "send_requested");

  const result = await provider.sendEmail({
    to: draft.recipient,
    subject: draft.subject,
    body: draft.body
  });

  if (!result || result.success !== true || !result.messageId) {
    audit(draftId, "send_failed", "Provider did not confirm delivery");
    throw new Error("Email provider did not confirm successful sending");
  }

  db.prepare(`
    UPDATE email_drafts
    SET status = 'sent',
        sent_at = ?,
        provider_message_id = ?
    WHERE id = ?
  `).run(now(), result.messageId, draftId);

  audit(draftId, "email_sent", result.messageId);

  return getDraft(draftId);
}

// ---------- Follow-ups ----------

function createFollowup(data = {}) {
  const title = required(data.title, "Follow-up title");

  if (data.emailId && !getEmail(data.emailId)) {
    throw new Error("Referenced email not found");
  }

  const followupId = id();

  db.prepare(`
    INSERT INTO email_followups
    (id, email_id, title, due_at, status, notes, created_at)
    VALUES (?, ?, ?, ?, 'pending', ?, ?)
  `).run(
    followupId,
    data.emailId || null,
    title,
    data.dueAt || null,
    data.notes || "",
    now()
  );

  return getFollowup(followupId);
}

function getFollowup(followupId) {
  return db.prepare(
    "SELECT * FROM email_followups WHERE id = ?"
  ).get(followupId) || null;
}

function listFollowups(status = null) {
  if (status) {
    return db.prepare(`
      SELECT * FROM email_followups
      WHERE status = ?
      ORDER BY due_at ASC
    `).all(status);
  }

  return db.prepare(`
    SELECT * FROM email_followups
    ORDER BY
      CASE WHEN due_at IS NULL THEN 1 ELSE 0 END,
      due_at ASC
  `).all();
}

function completeFollowup(followupId) {
  const result = db.prepare(`
    UPDATE email_followups
    SET status = 'completed', completed_at = ?
    WHERE id = ?
  `).run(now(), followupId);

  if (!result.changes) throw new Error("Follow-up not found");

  return getFollowup(followupId);
}

function deleteFollowup(followupId) {
  return db.prepare(
    "DELETE FROM email_followups WHERE id = ?"
  ).run(followupId).changes > 0;
}

// ---------- Rules ----------

function createRule(data = {}) {
  const ruleId = id();

  db.prepare(`
    INSERT INTO email_rules
    (id, name, sender_contains, subject_contains,
     category, priority, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    ruleId,
    required(data.name, "Rule name"),
    data.senderContains || "",
    data.subjectContains || "",
    data.category || "general",
    data.priority || "normal",
    now()
  );

  return db.prepare(
    "SELECT * FROM email_rules WHERE id = ?"
  ).get(ruleId);
}

function listRules() {
  return db.prepare(
    "SELECT * FROM email_rules ORDER BY created_at DESC"
  ).all();
}

function applyRules(email) {
  const rules = listRules();

  const sender = String(email.sender || "").toLowerCase();
  const subject = String(email.subject || "").toLowerCase();

  for (const rule of rules) {
    const senderMatches =
      !rule.sender_contains ||
      sender.includes(rule.sender_contains.toLowerCase());

    const subjectMatches =
      !rule.subject_contains ||
      subject.includes(rule.subject_contains.toLowerCase());

    if (senderMatches && subjectMatches) {
      return {
        priority: rule.priority,
        category: rule.category,
        matchedRule: rule.id
      };
    }
  }

  return classifyEmail(email);
}

function deleteRule(ruleId) {
  return db.prepare(
    "DELETE FROM email_rules WHERE id = ?"
  ).run(ruleId).changes > 0;
}

// ---------- Audit and analytics ----------

function getAuditHistory(limit = 100) {
  return db.prepare(`
    SELECT * FROM email_audit
    ORDER BY created_at DESC
    LIMIT ?
  `).all(Math.max(1, Math.min(Number(limit) || 100, 500)));
}

function getEmailAnalytics() {
  const totals = db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status = 'unread' THEN 1 ELSE 0 END) AS unread,
      SUM(CASE WHEN priority = 'urgent' THEN 1 ELSE 0 END) AS urgent,
      SUM(CASE WHEN priority = 'high' THEN 1 ELSE 0 END) AS high,
      SUM(CASE WHEN requires_reply = 1 THEN 1 ELSE 0 END) AS requiring_reply
    FROM emails
  `).get();

  const drafts = db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS pending,
      SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
      SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) AS sent
    FROM email_drafts
  `).get();

  const followups = db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending
    FROM email_followups
  `).get();

  return { emails: totals, drafts, followups };
}

function getEmailOverview() {
  return {
    analytics: getEmailAnalytics(),
    priorityInbox: getPriorityInbox().slice(0, 10),
    requiringReply: getEmailsRequiringReply().slice(0, 10),
    pendingFollowups: listFollowups("pending").slice(0, 10),
    drafts: listDrafts("draft").slice(0, 10)
  };
}

module.exports = {
  classifyEmail,
  saveEmail,
  getEmail,
  listEmails,
  updateEmailStatus,
  deleteEmail,
  saveSummary,
  getPriorityInbox,
  getEmailsRequiringReply,
  createDraft,
  getDraft,
  listDrafts,
  updateDraft,
  deleteDraft,
  approveDraft,
  sendApprovedDraft,
  createFollowup,
  getFollowup,
  listFollowups,
  completeFollowup,
  deleteFollowup,
  createRule,
  listRules,
  applyRules,
  deleteRule,
  getAuditHistory,
  getEmailAnalytics,
  getEmailOverview
};
