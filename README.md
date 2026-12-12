# Finish Music

Finish Music is a TypeScript/Vite music-production tracker. Its original Finish Room experience is preserved: stage workflows and task checklists, project to-dos and notes, the all-tracks list grouped by status, track opening and confirmed deletion, MP3 indicator/player/timestamp notes, editable arrangement/mix/mastered versions, Original/Remix and release-type selections, BPM/key/genre metadata, and square track artwork.

## Stack

- TypeScript + Vite for the browser app
- Supabase Auth email and password sign-in for existing accounts
- Supabase Postgres for track records, task progress, to-dos, notes, and metadata
- Private Supabase Storage buckets for MP3s and cover art
- IndexedDB and localStorage as local cache/offline fallback

## Supabase setup

The Finish Music schema is provisioned in the dedicated **Finish Music** Supabase project (project ref: `cnpktwsiwpsiwthdlidl`). The migration files in `supabase/migrations/` document the schema and permissions. Track rows are protected by RLS and scoped to the signed-in user. Audio and artwork buckets are private; objects are stored beneath each user's ID. Never put a Supabase service-role/secret key in this browser app.

For another environment, copy `.env.example` to `.env.local`. Use a confirmed Supabase account with a password and keep new sign-ups disabled in the Supabase Auth dashboard. The app does not send login emails or accept sessions from links.

## Development

```sh
npm install
npm run dev
```

Create a production build and run the TypeScript check with:

```sh
npm run build
```

The static `index.html` is only Vite's entry shell. App layout, styles, and behavior live in `src/` TypeScript and CSS.

### Cloud sync troubleshooting

Open the app in the browser where you created your tracks. Sign in with Sign in, then use Sync now to retry. The footer shows Saved to Supabase after a successful database write; failed writes keep a local copy and show an error. Track records are in the Finish Music project under public.tracks. MP3s and artwork are in private Storage buckets.

Run `npm test` with Node 24 or later for startup, local-data preservation, and sync retry regression checks.
