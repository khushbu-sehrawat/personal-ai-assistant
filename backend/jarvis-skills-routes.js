
"use strict";

const express = require("express");
const router = express.Router();
const skills = require("./jarvis-skills");

function asyncRoute(handler) {
  return (req, res) => {
    try {
      const result = handler(req, res);
      if (result !== undefined && !res.headersSent) {
        res.json({ success: true, data: result });
      }
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message || "Skill operation failed"
      });
    }
  };
}

// Overview and intelligence
router.get("/overview", asyncRoute(() => skills.getSkillsOverview()));
router.get("/analytics", asyncRoute(() => skills.getSkillAnalytics()));
router.get("/recommendations", asyncRoute(() => skills.getRecommendations()));

// Skills
router.post("/skills", asyncRoute(req => skills.createSkill(req.body)));
router.get("/skills", asyncRoute(req => skills.listSkills(req.query)));
router.get("/skills/:id", asyncRoute(req => {
  const skill = skills.getSkill(req.params.id);
  if (!skill) throw new Error("Skill not found");
  return skill;
}));
router.patch("/skills/:id", asyncRoute(req =>
  skills.updateSkill(req.params.id, req.body)
));
router.delete("/skills/:id", asyncRoute(req =>
  ({ deleted: skills.deleteSkill(req.params.id) })
));

// Skill progress
router.get("/skills/:id/progress", asyncRoute(req =>
  skills.getSkillProgress(req.params.id)
));

// Prerequisites
router.post("/skills/:id/prerequisites", asyncRoute(req =>
  skills.addPrerequisite(req.params.id, req.body.prerequisiteSkillId)
));
router.get("/skills/:id/prerequisites", asyncRoute(req =>
  skills.getPrerequisites(req.params.id)
));
router.get("/skills/:id/prerequisites/check", asyncRoute(req =>
  skills.checkPrerequisites(req.params.id)
));
router.delete("/skills/:id/prerequisites/:prerequisiteId", asyncRoute(req =>
  ({
    deleted: skills.removePrerequisite(
      req.params.id,
      req.params.prerequisiteId
    )
  })
));

// Roadmaps
router.post("/roadmaps", asyncRoute(req =>
  skills.createRoadmap(req.body)
));
router.get("/roadmaps", asyncRoute(req =>
  skills.listRoadmaps(req.query.skillId || null)
));
router.get("/roadmaps/:id", asyncRoute(req => {
  const roadmap = skills.getRoadmap(req.params.id);
  if (!roadmap) throw new Error("Roadmap not found");
  return roadmap;
}));
router.patch("/roadmaps/:id", asyncRoute(req =>
  skills.updateRoadmap(req.params.id, req.body)
));
router.delete("/roadmaps/:id", asyncRoute(req =>
  ({ deleted: skills.deleteRoadmap(req.params.id) })
));

// Milestones
router.post("/milestones", asyncRoute(req =>
  skills.createMilestone(req.body)
));
router.patch("/milestones/:id", asyncRoute(req =>
  skills.updateMilestone(req.params.id, req.body)
));
router.post("/milestones/:id/complete", asyncRoute(req =>
  skills.completeMilestone(req.params.id)
));
router.delete("/milestones/:id", asyncRoute(req =>
  ({ deleted: skills.deleteMilestone(req.params.id) })
));

// Learning resources
router.post("/resources", asyncRoute(req =>
  skills.addResource(req.body)
));
router.get("/skills/:id/resources", asyncRoute(req =>
  skills.listResources(req.params.id)
));
router.patch("/resources/:id", asyncRoute(req =>
  skills.updateResource(req.params.id, req.body)
));
router.delete("/resources/:id", asyncRoute(req =>
  ({ deleted: skills.deleteResource(req.params.id) })
));

// Practice sessions
router.post("/practice", asyncRoute(req =>
  skills.recordPractice(req.body)
));
router.get("/skills/:id/practice", asyncRoute(req =>
  skills.listPractice(req.params.id, req.query.limit)
));

// Assessments
router.post("/assessments", asyncRoute(req =>
  skills.recordAssessment(req.body)
));
router.get("/skills/:id/assessments", asyncRoute(req =>
  skills.listAssessments(req.params.id)
));

// Health check
router.get("/status", asyncRoute(() => ({
  module: "JARVIS Skill Intelligence",
  status: "online",
  capabilities: [
    "skill tracking",
    "learning roadmaps",
    "milestones",
    "prerequisites",
    "learning resources",
    "practice tracking",
    "skill assessments",
    "progress analytics",
    "next-action recommendations"
  ]
})));

module.exports = router;
