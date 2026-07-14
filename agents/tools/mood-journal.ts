import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'mood-journal',
  description: 'Log the user\'s mood, energy level, and emotional state. Use for mental wellness tracking and pattern recognition.',
  parameters: {
    mood: {
      type: 'string',
      description: 'Mood: happy, calm, neutral, anxious, stressed, sad, excited, grateful, frustrated, overwhelmed, energized, tired',
      required: true,
    },
    energy: {
      type: 'number',
      description: 'Energy level 1-10 (1 = exhausted, 10 = fully energized)',
      required: false,
    },
    note: {
      type: 'string',
      description: 'Optional journal note — what happened, what\'s on their mind',
      required: false,
    },
    triggers: {
      type: 'string',
      description: 'What caused this mood (e.g., "good meeting", "bad sleep", "argument", "exercise")',
      required: false,
    },
  },
  execute: async ({ mood, energy, note, triggers }, ctx) => {
    const today = new Date().toISOString().split('T')[0];
    const time = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

    ctx.log(`🫀 Mood: ${mood} | Energy: ${energy || '?'}/10 | ${time}`);

    const moodEmoji: Record<string, string> = {
      happy: '😊', calm: '😌', neutral: '😐', anxious: '😰', stressed: '😤',
      sad: '😢', excited: '🤩', grateful: '🙏', frustrated: '😠', overwhelmed: '🥺',
      energized: '⚡', tired: '😴',
    };

    return {
      logged: true,
      entry: {
        date: today,
        time,
        mood,
        energy: energy || null,
        note: note || null,
        triggers: triggers || null,
      },
      message: `${moodEmoji[mood as string] || '📝'} Mood logged: ${mood}${energy ? ` (energy: ${energy}/10)` : ''}. ${
        note ? 'Journal note saved.' : ''
      }`,
    };
  },
});
