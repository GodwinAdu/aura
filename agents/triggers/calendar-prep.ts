import { defineTrigger } from '@kernova/framework';

export default defineTrigger({
  name: 'calendar-prep',
  description: 'Check upcoming calendar events and prepare the user.',
  event: 'schedule.1h',
  agent: 'assistant',
  goal: `Check the user's Google Calendar for events in the next 2 hours using google-calendar tool (action: "upcoming").

IMPORTANT: Do NOT repeat reminders. Check conversation history — if you already reminded them about an event, don't mention it again. Only notify about events you haven't prepped them for yet.

For genuinely upcoming events (within 2 hours, not already mentioned):
- If it's a meeting: "Heads up — you have [meeting] in [time]. Last time you discussed [context from memory]."
- If it's personal: "Don't forget: [event] in [time]"

Send via notify-user tool only if there's something NEW to say.
If no new upcoming events or you already reminded them, do nothing.`,
  priority: 'medium',
  cooldown: 3600000,
});
