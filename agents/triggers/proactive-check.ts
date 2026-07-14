import { defineTrigger } from '@kernova/framework';

export default defineTrigger({
  name: 'proactive-check',
  description: 'Periodically check on the user — send helpful nudges based on their goals and habits',
  event: 'schedule.12h',
  agent: 'assistant',
  goal: `Do a proactive check-in for the user. Based on what you know about them:
- If they have fitness goals and haven't logged exercise today, prepare a gentle nudge
- If they have reminders due soon, prepare a heads-up
- If they mentioned being stressed recently, prepare a supportive message
- If they have a meeting/event coming up, prepare a brief

Save the check-in message to memory (tag: "proactive-check").
If their email is stored and the nudge is important enough, send it via email.
Otherwise, just save it — they'll see it when they open chat.

IMPORTANT: Don't be annoying. Only reach out if there's something genuinely useful to say.
If nothing notable, do nothing (return empty response).`,
  priority: 'low',
  cooldown: 43200000, // Every 12 hours
});
