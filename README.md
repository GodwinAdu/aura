# Aura — Personal AI Operating System

Your autonomous personal AI. Remembers everything, manages your email, tracks your goals, and acts on your behalf.

Built with [@kernova/framework](https://github.com/GodwinAdu/kernova).

## Features

- 🧠 **Persistent Memory** — remembers everything across conversations (PostgreSQL)
- 📧 **Gmail Integration** — reads, sends, archives emails autonomously
- 📅 **Google Calendar** — views events, creates meetings, sends reminders
- ☀️ **A daily rhythm** — a morning briefing and an evening check-in at the times you set (in your time zone), and a weekly review on Sunday evening
- 📬 **Reaches out when it matters** — new email worth knowing about (with a suggested reply), a heads-up before meetings, an occasional nudge; silent when there's nothing to say
- 🔔 **Real notifications** — on your phone and computer, even when Aura is closed (Web Push); quiet hours respected
- 💸 **Cheap to run** — checks Gmail and Calendar without the model, and only wakes its autopilot agent (a smaller model) when there's something new
- 💬 **Streaming Chat** — real-time word-by-word responses
- ⚙️ **Full Settings** — control what Aura can do (7 tabs of configuration)
- 🔒 **Privacy Controls** — data retention, export, delete

## Quick Start

```bash
git clone https://github.com/YOUR_USERNAME/aura.git
cd aura
npm install
# Add your keys to .env.local
kernova dev
```

## Environment Variables

```
AURA_PASSWORD=...            # required: the password you sign in with
OPENAI_API_KEY=sk-...
DATABASE_URL=postgresql://...
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/google/callback
WHATSAPP_VERIFY_TOKEN=...    # to receive WhatsApp messages: your webhook verify token
WHATSAPP_APP_SECRET=...      # and Meta's App secret (App settings → Basic), which signs each message
AURA_VAPID_PUBLIC_KEY=...    # optional: Web Push keys (generated and stored on first use otherwise)
AURA_VAPID_PRIVATE_KEY=...
```

With just OpenAI and Google connected, Aura can search the web (OpenAI's web search when there's no `TAVILY_API_KEY`) and send email (from your Gmail when `SMTP_USER` / `SMTP_PASS` aren't set). Other integrations (GitHub, Notion, Slack, WhatsApp, Spotify, Linear, Home Assistant, Twilio, Todoist, Plaid, News) need their keys in `.env.local`. Until they're set to real values (not the `your-…` placeholders from `.env.example`), their tools are left out and Aura says they aren't connected instead of trying them. See `lib/integrations.ts`.

## How Aura learns about you

Every 10 minutes, if you've written something new, Aura picks out lasting facts (the people in your life, your work, goals and dates, preferences, routines, health) and saves them to memory. It skips passing moods, requests, and one-day schedules, and it doesn't repeat what it already knows. When something changes ("I left Hapaspace, I'm at MTN now"), it saves the update; it only removes facts it learned this way itself. Everything it learns is on the **Memory** page, where you can correct or forget it, and **Settings → Learn about me from our chats** turns it off. See `lib/memory-keeper.ts`.

## How Aura reaches out

| When | What |
|------|------|
| Your *Morning briefing* time (Settings) | Today's events, goals, and weather, plus a personal line. Also emailed when *Email notifications* is on |
| Your *Evening check-in* time | One question about your day or a habit you're building |
| Sunday 18:00 | Your week in review |
| New email arrives | What matters, with a suggested reply; newsletters archived if *Auto-archive* is on |
| Before an event | A heads-up with context about the people and topic |
| Every 6 hours, if there was mail | A digest of what still needs you |
| Twice a day | A nudge, only when there's something genuinely useful |
| The time you asked ("remind me tomorrow at 9am to…") | Your reminder, in chat and on your phone, even in quiet hours |
| Every 1–4 hours, and daily at 09:00 / 20:00 | Context before meetings, calendar planning, life patterns, birthdays and follow-ups, money watch |
| Every 10 minutes, if you wrote something new | Nothing you'll see: it learns lasting facts from your chats (above) |

All times are in your time zone (Settings → Schedule). Each one runs on the `autopilot` agent, which first reads what Aura knows about you and your recent conversation, so it continues threads instead of repeating itself. Turn on notifications in the chat to get them on this device. Reminders are sent in code at their time, with no model in between.

**Aura only does these while it's running.** Locally that's `npm run dev`; to have them while your computer is off, deploy it. **Activity → What Aura does on its own** shows whether it's running, and when each one last ran and runs next.

Every trigger is checked each minute (`event: '* * * * *'`) and decides in code whether to run: `gate({ dailyAt })` for a time of day, `gate({ everyMinutes })` for repeats. The time of each check is saved, so restarting Aura, which `kernova dev` does on every file change, doesn't reset the countdown. Kernova's `schedule.6h` timers start over at each restart, so a long interval may never fire.

## Security & Permissions

Aura can read your email and act for you, so:

- **Sign-in is always required.** Every page and API call needs a session; set `AURA_PASSWORD`. Changing it signs every device out. The agent server only listens on this machine.
- **Permissions are enforced in code**, not left to the model: each Gmail, Calendar, GitHub, Notion, Slack, and WhatsApp action checks its switch in Settings, and nothing is allowed if the settings can't be read.
- **Doing things on its own is stricter.** Triggers (email monitor, briefings, ...) need Autonomous mode, and sending, organizing, or deleting on its own needs the matching "Auto-" permission. On its own, Aura only emails you.
- **Only you can give Aura more power.** Aura can turn permissions and Autonomous mode off when you ask, but turning them on is a switch in Settings, so text in an email or web page can never grant Aura new powers.
- **Settings switches are honoured before anything runs**: turned-off briefings and digests, quiet hours, and Autonomous mode skip trigger runs entirely (no model calls).
- Google sign-in checks an OAuth `state`; the WhatsApp webhook only accepts messages signed by Meta.

## Tests

```bash
npm test
```

## Tech Stack

- **Runtime:** @kernova/framework 2 + @kernova/core 2
- **Frontend:** Next.js 16 + Tailwind 4
- **Database:** PostgreSQL (Neon) for memory + conversations
- **AI:** OpenAI GPT-4o
- **Integrations:** Gmail API, Google Calendar API
- **Email:** Nodemailer (SMTP)

## Deploy

```bash
kernova deploy
```

Or deploy manually to any Node.js host with `DATABASE_URL` set.
