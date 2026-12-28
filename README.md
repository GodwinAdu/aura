# Aura — Personal AI Operating System

Your autonomous personal AI. Remembers everything, manages your email, tracks your goals, and acts on your behalf.

Built with [Kernova](https://github.com/GodwinAdu/kernova): the agents, model calls, streaming, memory, schedules and Studio are Kernova's; what makes Aura Aura is in `lib/brain`. It runs on OpenAI, or on free models only.

## Features

- 🧠 **Persistent Memory** — remembers everything across conversations (PostgreSQL)
- 📧 **Gmail Integration** — reads, sends, archives emails autonomously
- 📅 **Google Calendar** — views events, creates meetings, sends reminders
- 💛 **Cares about your day** — gentle check-ins through the day (10:30, 13:30, 17:00 by default) so you can share what's going on; it keeps a day journal, follows up on things you mentioned ("how did the interview go?"), and reflects with you in the evening
- ☀️ **A daily rhythm** — a morning briefing and an evening check-in at the times you set (in your time zone), and a weekly review on Sunday evening
- 🧵 **Background tasks** — hand it something that takes a while or should repeat ("every Friday, sum up my spending") and it messages you the result
- 📬 **Reaches out when it matters** — new email worth knowing about (with a suggested reply), a heads-up before meetings, an occasional nudge; silent when there's nothing to say
- 🔔 **Real notifications** — on your phone and computer, even when Aura is closed (Web Push); quiet hours respected
- 💸 **Cheap to run** — checks Gmail and Calendar without the model, and only wakes its autopilot agent (a smaller model) when there's something new
- 💬 **Streaming Chat** — word-by-word replies, with a live line saying what Aura is doing ("Checking your inbox…")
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
                             # a model: an OpenAI key, or any free key (see "Free models" below)
OPENAI_API_KEY=sk-...        # also gives Aura its natural voice (without it the browser's voice reads replies)
GROQ_API_KEY=...             # free models: this, GEMINI_API_KEY, OPENROUTER_API_KEY, ... (several work together)
AURA_MODEL_PROVIDER=free     # optional: only free models, for the voice too, even with an OpenAI key
AURA_TTS_MODEL=...           # optional: text-to-speech model (default gpt-4o-mini-tts)
AURA_TTS_VOICE=...           # optional: its voice (default coral)
DATABASE_URL=postgresql://... # optional: without it, everything stays in files in kernova-data/
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/google/callback
WHATSAPP_VERIFY_TOKEN=...    # to receive WhatsApp messages: your webhook verify token
WHATSAPP_APP_SECRET=...      # and Meta's App secret (App settings → Basic), which signs each message
                             # Talk to Aura on WhatsApp: set your number in Settings → Integrations → WhatsApp;
                             # your texts and voice notes are answered there (hearing voice notes needs GROQ_API_KEY or OPENAI_API_KEY)
AURA_VAPID_PUBLIC_KEY=...    # optional: Web Push keys (generated and stored on first use otherwise)
AURA_VAPID_PRIVATE_KEY=...
```

Aura searches and reads the web with Kernova's built-in tools, no key needed. With Google connected it can send email (from your Gmail when `SMTP_USER` / `SMTP_PASS` aren't set). Other integrations (GitHub, Notion, Slack, WhatsApp, Spotify, Linear, Home Assistant, Twilio, Todoist, Plaid, News) need their keys in `.env.local`. Until they're set to real values (not the `your-…` placeholders from `.env.example`), their tools are left out and Aura says they aren't connected instead of trying them. See `lib/integrations.ts`.

## Free models

Aura runs on [Kernova's free models](https://docs-app.kernova.site/concepts/free-models/):

- **With an OpenAI key**, free models stand in when OpenAI fails or runs out of credit. In production this needs at least one free key.
- **Without one** (or with `AURA_MODEL_PROVIDER=free`), Aura uses only free models. Kernova picks the best one your free keys allow and moves to the next when one runs out. Add two or three keys: each has its own daily limit.
- **Voice without OpenAI**: with `GROQ_API_KEY`, Groq's free Whisper turns your speech into text (about 100 recordings a day). Replies are read by a [FreeLLMAPI](https://github.com/tashfeenahmed/freellmapi) server when `FREELLMAPI_API_KEY` is set and it's running, and by the browser's own voice when not.
- **Memory without OpenAI** keeps everything already saved. New memories are saved without OpenAI's vectors, and searched by their words. To use no OpenAI at all, leave `OPENAI_API_KEY` out: with a key, memories still get its vectors.

Free tiers count tokens per minute, so on free models Aura starts each request with a handful of tools and loads the others when it needs them.

**Privacy:** your messages, and the emails and notes Aura reads for you, go to whichever provider answers. Some free tiers may use what they receive to improve their models: check each provider's terms before connecting your email. While you develop, chat can also fall back to public keyless models, where strangers may read what's sent; production never uses them. Work Aura does in the background (reading your inbox, learning from your chats) only ever uses models you have a key for, and doesn't run without one.

## How Aura thinks

Three Kernova agents share the work, and every run of each shows in Kernova Studio (press `s` in `kernova dev`):

| Agent | What it does |
|-------|--------------|
| `agents/assistant.agent.ts` | The one you talk to: web, mobile and WhatsApp |
| `agents/autopilot.agent.ts` | Everything Aura does on its own: briefings, email, check-ins, your background tasks |
| `agents/helper.agent.ts` | Quick JSON answers for background jobs: learning facts, sorting the inbox |

Each is a `defineAgent` with its own `handler`: Kernova gives it the conversation, the model with its fallbacks, live streaming, timeouts and budgets, and the loop in `lib/brain/loop.ts` decides what each message needs:

- **Who it is**: one warm, short personality (`lib/brain/persona.ts`): it treats you with care and respect, remembers the small things, notices how you are, and is honest. Know-how for budgets, workouts, faith, code, writing, careers and trips comes in as *skills*, only when the conversation is about them.
- **What it knows about you**: every run gets your local time, a profile of lasting facts (a few of each kind), the memories most related to the message, all your rules, and what you've shared today (`lib/brain/profile.ts`).
- **The conversation**: earlier messages are real turns, with short notes of what Aura looked up for its recent replies, so "reply to the second one" still works.
- **Tools**: about a dozen core tools on every request, plus the groups your words call for (email, calendar, money…); Aura can load any other group itself. Each tool still checks its permission switch.
- **Models**: chosen in one place, `lib/model.ts`. `AURA_MODEL_PROVIDER=freellmapi` uses a FreeLLMAPI server of your own first.

The chat routes (`/api/agents/assistant` and `/api/agents/assistant/stream`) check your sign-in in the Next app and pass the message to the agent; the mobile app uses the same addresses.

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
| Your check-in times (Settings → Check-ins through the day) | One caring question about your day; skipped in quiet hours and when you've just been chatting |
| When a task you gave it is due | The result of the work, in chat and on your phone |
| Every 10 minutes, if you wrote something new | Nothing you'll see: it learns lasting facts from your chats (above) |

All times are in your time zone (Settings → Schedule). Each one runs on the `autopilot` agent, which first reads what Aura knows about you and your recent conversation, so it continues threads instead of repeating itself. Turn on notifications in the chat to get them on this device. Reminders are sent in code at their time, with no model in between.

**Aura only does these while it's running.** Locally that's `npm run dev`; to have them while your computer is off, deploy it. **Activity → What Aura does on its own** shows whether it's running, and when each one last ran and runs next.

Every trigger is checked each minute (`event: '* * * * *'`) and decides in code whether to run, then runs on Aura's agent loop (`auraTrigger` in `lib/aura-trigger.ts`): `gate({ dailyAt })` for a time of day, `gate({ everyMinutes })` for repeats. The time of each check is saved, so restarting Aura, which `kernova dev` does on every file change, doesn't reset the countdown. Kernova's `schedule.6h` timers start over at each restart, so a long interval may never fire.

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
- **Database:** PostgreSQL (Neon) for memory + conversations, or local files without one
- **AI:** OpenAI (`AURA_OPENAI_MODEL`, default gpt-5.5) with Kernova's free models behind it, or free models only
- **Integrations:** Gmail API, Google Calendar API
- **Email:** Nodemailer (SMTP)

## Deploy

```bash
kernova deploy
```

Or deploy manually to any Node.js host with `DATABASE_URL` set. In production Kernova's keyless models are off, so set at least one model key.
