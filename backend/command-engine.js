
const DAY_MS = 24 * 60 * 60 * 1000;

function normalize(text) {
  return String(text || "")
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/g, "")
    .replace(/\s+/g, " ");
}

function extractTaskTitle(message) {
  return message
    .replace(/^(jarvis[\s,:-]*)/i, "")
    .replace(/^(please\s+)?(add|create|make)\s+(a\s+)?(new\s+)?task\s*/i, "")
    .replace(/^to\s+/i, "")
    .replace(/^(called|named)\s+/i, "")
    .trim()
    .replace(/[.!?]+$/g, "");
}

function extractTarget(message, patterns) {
  for (const pattern of patterns) {
    const match = message.match(pattern);

    if (match && match[1]) {
      return match[1].trim().replace(/[.!?]+$/g, "");
    }
  }

  return "";
}

function parseReminderDate(message, now = new Date()) {
  const text = normalize(message);

  let date = new Date(now);

  if (/\btomorrow\b/.test(text)) {
    date = new Date(now.getTime() + DAY_MS);
  } else if (/\btoday\b/.test(text)) {
    date = new Date(now);
  } else {
    const inHours = text.match(/\bin\s+(\d+)\s+hours?\b/);

    if (inHours) {
      date = new Date(
        now.getTime() + Number(inHours[1]) * 60 * 60 * 1000
      );

      return date;
    }

    const inMinutes = text.match(/\bin\s+(\d+)\s+minutes?\b/);

    if (inMinutes) {
      date = new Date(
        now.getTime() + Number(inMinutes[1]) * 60 * 1000
      );

      return date;
    }
  }

  const timeMatch = text.match(
    /\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/
  );

  if (!timeMatch) {
    return null;
  }

  let hours = Number(timeMatch[1]);
  const minutes = Number(timeMatch[2] || 0);
  const meridiem = timeMatch[3];

  if (hours < 1 || hours > 12 || minutes > 59) {
    return null;
  }

  if (meridiem === "pm" && hours !== 12) {
    hours += 12;
  }

  if (meridiem === "am" && hours === 12) {
    hours = 0;
  }

  date.setHours(hours, minutes, 0, 0);

  // If today's requested time has passed, don't silently
  // move the reminder to tomorrow.
  if (date.getTime() <= now.getTime() &&
      !/\btomorrow\b/.test(text)) {
    return null;
  }

  return date;
}

function parseReminderTitle(message) {
  return message
    .replace(/^(jarvis[\s,:-]*)/i, "")
    .replace(/^(please\s+)?(set|create|add)\s+(a\s+)?(new\s+)?reminder\s*/i, "")
    .replace(/^remind\s+me\s+/i, "")
    .replace(/\b(today|tomorrow)\b/gi, "")
    .replace(/\bin\s+\d+\s+(hours?|minutes?)\b/gi, "")
    .replace(/\bat\s+\d{1,2}(?::\d{2})?\s*(am|pm)\b/gi, "")
    .replace(/^(to|about)\s+/i, "")
    .trim()
    .replace(/[.!?]+$/g, "");
}

function parseCommand(message, now = new Date()) {
  const text = normalize(message);

  if (!text) {
    return {
      handled: false
    };
  }

  // LIST REMINDERS
  if (
    /\b(show|list|view|get)\b/.test(text) &&
    /\b(reminders?)\b/.test(text)
  ) {
    return {
      handled: true,
      action: "reminder.list"
    };
  }

  // LIST TASKS
  if (
    /\b(show|list|view|get)\b/.test(text) &&
    /\b(tasks?|to-dos|todo list)\b/.test(text)
  ) {
    return {
      handled: true,
      action: "task.list"
    };
  }

  // COMPLETE TASK
  const completeTarget = extractTarget(message, [
    /\b(?:mark|set)\s+(.+?)\s+(?:as\s+)?(?:completed|complete|done)\b/i,
    /\b(?:complete|finish)\s+(?:the\s+)?(?:task\s+)?(.+)/i
  ]);

  if (completeTarget) {
    return {
      handled: true,
      action: "task.complete",
      title: completeTarget
    };
  }

  // DELETE TASK — confirmation will be required later.
  const deleteTarget = extractTarget(message, [
    /\b(?:delete|remove)\s+(?:the\s+)?(?:task\s+)?(.+)/i
  ]);

  if (deleteTarget) {
    return {
      handled: true,
      action: "task.delete",
      title: deleteTarget,
      confirmationRequired: true
    };
  }

  // CREATE REMINDER
  if (
    /\b(remind me|set a reminder|create a reminder|add a reminder)\b/.test(text)
  ) {
    const dueAt = parseReminderDate(message, now);
    const title = parseReminderTitle(message);

    if (!dueAt || !title) {
      return {
        handled: true,
        action: "reminder.needs_details",
        message: "Please provide a reminder title and a valid future time. Example: Remind me tomorrow at 9 AM to revise Java."
      };
    }

    return {
      handled: true,
      action: "reminder.create",
      title,
      dueAt: dueAt.toISOString()
    };
  }

  // CREATE TASK
  if (
    /\b(add|create|make)\s+(a\s+)?(new\s+)?task\b/.test(text)
  ) {
    const title = extractTaskTitle(message);

    if (!title) {
      return {
        handled: true,
        action: "task.needs_title",
        message: "What should I name the task?"
      };
    }

    return {
      handled: true,
      action: "task.create",
      title
    };
  }

  return {
    handled: false
  };
}

module.exports = {
  parseCommand
};
