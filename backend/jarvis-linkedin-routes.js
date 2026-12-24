
"use strict";

const express = require("express");
const router = express.Router();
const linkedin = require("./jarvis-linkedin");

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
          error: error.message || "LinkedIn operation failed"
        });
      }
    }
  };
}

// Dashboard and intelligence
router.get("/overview", route(() => linkedin.getOverview()));
router.get("/analytics", route(() => linkedin.getLinkedInAnalytics()));
router.get("/recommendations", route(() => linkedin.getRecommendations()));
router.get("/audit", route(req => linkedin.getAuditHistory(req.query.limit)));

// Networking CRM
router.post("/contacts", route(req => linkedin.createContact(req.body)));
router.get("/contacts", route(req => linkedin.listContacts(req.query)));
router.get("/contacts/:id", route(req => {
  const contact = linkedin.getContact(req.params.id);
  if (!contact) throw new Error("Contact not found");
  return contact;
}));
router.patch("/contacts/:id", route(req =>
  linkedin.updateContact(req.params.id, req.body)
));
router.delete("/contacts/:id", route(req => ({
  deleted: linkedin.deleteContact(req.params.id)
})));
router.post("/contacts/:id/interactions", route(req =>
  linkedin.recordContactInteraction(
    req.params.id,
    req.body.description
  )
));

// Leads and opportunities
router.post("/leads", route(req => linkedin.createLead(req.body)));
router.get("/leads", route(req => linkedin.listLeads(req.query)));
router.get("/leads/:id", route(req => {
  const lead = linkedin.getLead(req.params.id);
  if (!lead) throw new Error("Lead not found");
  return lead;
}));
router.patch("/leads/:id", route(req =>
  linkedin.updateLead(req.params.id, req.body)
));
router.delete("/leads/:id", route(req => ({
  deleted: linkedin.deleteLead(req.params.id)
})));

// Post drafts
router.post("/posts", route(req => linkedin.createPost(req.body)));
router.get("/posts", route(req => linkedin.listPosts(req.query.status || null)));
router.get("/posts/:id", route(req => {
  const post = linkedin.getPost(req.params.id);
  if (!post) throw new Error("Post not found");
  return post;
}));
router.patch("/posts/:id", route(req =>
  linkedin.updatePost(req.params.id, req.body)
));
router.delete("/posts/:id", route(req => ({
  deleted: linkedin.deletePost(req.params.id)
})));

// Post approval and provider-dependent publishing
router.post("/posts/:id/approve", route(req =>
  linkedin.approvePost(req.params.id)
));

router.post("/posts/:id/publish", route(async req => {
  const provider = req.app.locals.jarvisLinkedInProvider;

  if (!provider) {
    throw new Error("LinkedIn publishing provider is not connected");
  }

  return linkedin.publishApprovedPost(req.params.id, provider);
}));

// Content calendar
router.post("/calendar", route(req =>
  linkedin.schedulePost(req.body.postId, req.body.scheduledAt)
));
router.get("/calendar", route(() => linkedin.getContentCalendar()));

// Follow-ups
router.post("/followups", route(req =>
  linkedin.createFollowup(req.body)
));
router.get("/followups", route(req =>
  linkedin.listFollowups(req.query.status || null)
));
router.post("/followups/:id/complete", route(req =>
  linkedin.completeFollowup(req.params.id)
));

// Activity log
router.post("/activities", route(req =>
  linkedin.logActivity(req.body)
));
router.get("/activities", route(req =>
  linkedin.listActivities(req.query.limit)
));

// Status
router.get("/status", route(() => ({
  module: "JARVIS LinkedIn Intelligence",
  status: "online",
  publishingProviderConnected: false,
  capabilities: [
    "networking CRM",
    "contact relationship tracking",
    "job lead management",
    "post drafting",
    "content calendar",
    "follow-up management",
    "activity history",
    "approval-gated publishing",
    "career recommendations"
  ]
})));

module.exports = router;
