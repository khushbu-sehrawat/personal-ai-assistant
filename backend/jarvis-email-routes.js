
"use strict";

const express = require("express");
const router = express.Router();
const email = require("./jarvis-email");

function route(handler) {
  return async (req, res) => {
    try {
      const result = await handler(req, res);

      if (!res.headersSent) {
        res.json({ success: true, data: result });
      }
    } catch (error) {
      if (!res.headersSent) {
        res.status(400).json({
          success: false,
          error: error.message || "Email operation failed"
        });
      }
    }
  };
}

// Overview and analytics
router.get("/overview", route(() => email.getEmailOverview()));
router.get("/analytics", route(() => email.getEmailAnalytics()));
router.get("/priority", route(() => email.getPriorityInbox()));
router.get("/requiring-reply", route(() => email.getEmailsRequiringReply()));

// Inbox
router.post("/inbox/import", route(req => email.saveEmail(req.body)));
router.get("/inbox", route(req => email.listEmails(req.query)));
router.get("/inbox/:id", route(req => {
  const result = email.getEmail(req.params.id);
  if (!result) throw new Error("Email not found");
  return result;
}));
router.patch("/inbox/:id/status", route(req =>
  email.updateEmailStatus(req.params.id, req.body.status)
));
router.patch("/inbox/:id/summary", route(req =>
  email.saveSummary(req.params.id, req.body.summary)
));
router.delete("/inbox/:id", route(req => ({
  deleted: email.deleteEmail(req.params.id)
})));

// Drafts
router.post("/drafts", route(req => email.createDraft(req.body)));
router.get("/drafts", route(req => email.listDrafts(req.query.status || null)));
router.get("/drafts/:id", route(req => {
  const result = email.getDraft(req.params.id);
  if (!result) throw new Error("Draft not found");
  return result;
}));
router.patch("/drafts/:id", route(req =>
  email.updateDraft(req.params.id, req.body)
));
router.delete("/drafts/:id", route(req => ({
  deleted: email.deleteDraft(req.params.id)
})));

// Approval
router.post("/drafts/:id/approve", route(req =>
  email.approveDraft(req.params.id)
));

// Sending requires an actual provider adapter.
// Never mark an email as sent without provider confirmation.
router.post("/drafts/:id/send", route(async req => {
  const provider = req.app.locals.jarvisEmailProvider;

  if (!provider) {
    throw new Error(
      "Email provider is not connected. Configure an approved provider adapter first."
    );
  }

  return email.sendApprovedDraft(req.params.id, provider);
}));

// Follow-ups
router.post("/followups", route(req => email.createFollowup(req.body)));
router.get("/followups", route(req =>
  email.listFollowups(req.query.status || null)
));
router.post("/followups/:id/complete", route(req =>
  email.completeFollowup(req.params.id)
));
router.delete("/followups/:id", route(req => ({
  deleted: email.deleteFollowup(req.params.id)
})));

// Rules
router.post("/rules", route(req => email.createRule(req.body)));
router.get("/rules", route(() => email.listRules()));
router.post("/rules/test", route(req =>
  email.applyRules(req.body)
));
router.delete("/rules/:id", route(req => ({
  deleted: email.deleteRule(req.params.id)
})));

// Audit
router.get("/audit", route(req =>
  email.getAuditHistory(req.query.limit)
));

// Status
router.get("/status", route(() => ({
  module: "JARVIS Email Intelligence",
  status: "online",
  providerConnected: false,
  capabilities: [
    "inbox management",
    "priority classification",
    "email categorization",
    "reply detection",
    "email summaries",
    "reply drafting",
    "approval-gated sending",
    "follow-up tracking",
    "custom email rules",
    "audit history"
  ]
})));

module.exports = router;
