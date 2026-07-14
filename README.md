# Aura — Personal AI Operating System

Your autonomous personal AI. Remembers everything, manages your email, tracks your goals, and acts on your behalf.

Built with [@kernova/framework](https://github.com/GodwinAdu/kernova).

## Features

- 🧠 **Persistent Memory** — remembers everything across conversations (PostgreSQL)
- 📧 **Gmail Integration** — reads, sends, archives emails autonomously
- 📅 **Google Calendar** — views events, creates meetings, sends reminders
- ⏰ **8 Autonomous Triggers** — runs on schedule without user input
- 🔔 **Proactive Notifications** — messages you in chat when things need attention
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
OPENAI_API_KEY=sk-...
DATABASE_URL=postgresql://...
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/google/callback
```

## Tech Stack

- **Runtime:** @kernova/framework + @kernova/core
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
