# OCTAGON LASER

Juego 3D online en tiempo real, mobile-first, dentro de una arena octogonal estilo MMA neón sci-fi, con físicas Rapier, audio 3D posicional, servidor autoritativo en Supabase Edge Functions y sistema competitivo Ranked (de Madera IV hasta Top 50 Diamante Rojo).

## Stack

- **Frontend:** Next.js 16 (App Router) + TypeScript estricto + Tailwind CSS + Zustand
- **3D y Físicas:** Three.js (`@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`, `@react-three/rapier`)
- **Tutorial:** `driver.js` (primera vez, persistido en `localStorage`)
- **Audio:** Web Audio API con sonido posicional 3D (`PannerNode`) y música loop
- **Backend:** Supabase (Auth, Postgres, Realtime Broadcast & Presence, Edge Functions, RLS, `pg_cron`)
- **Tests:** Vitest (19 tests unitarios de hit-detection, puntajes casuales y fórmulas Ranked)

## Setup local

1. Instalar dependencias:
   ```bash
   npm install --legacy-peer-deps
   ```

2. Configurar variables de entorno:
   ```bash
   cp .env.example .env.local
   ```
   Completá `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` y `NEXT_PUBLIC_SITE_URL`.

3. Ejecutar migraciones SQL en Supabase:
   - **Opción rápida:** abrí **SQL Editor** en Supabase, pegá el contenido de [`supabase/migrations_all.sql`](supabase/migrations_all.sql) y ejecutalo.
   - **Opción CLI:**
     ```bash
     supabase link --project-ref <PROJECT_REF>
     supabase db push
     ```

4. Desplegar las Edge Functions de Supabase:
   ```bash
   supabase functions deploy start_match
   supabase functions deploy lock_shot
   supabase functions deploy resolve_round
   supabase functions deploy handle_disconnect
   supabase functions deploy ranked_queue_join
   supabase functions deploy finalize_ranked_match
   ```

5. Habilitar Realtime en Supabase (**Database → Replication**) para las tablas `rooms` y `room_players`, y configurar Google OAuth en **Authentication → Providers → Google** si deseás login con Google.

6. Correr localmente:
   ```bash
   npm run dev
   ```

## Scripts

- `npm run dev` — servidor de desarrollo (`http://localhost:3000`)
- `npm run build` — build de producción
- `npm run lint` — ESLint
- `npm test` — tests unitarios con Vitest

## Deploy en Producción (Vercel + Supabase)

1. Subí el repositorio a GitHub e importalo en **Vercel**.
2. Agregá las variables de entorno en Vercel (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`).
3. En Supabase **Authentication → URL Configuration**, agregá `https://<tu-dominio-vercel>/auth/callback` en **Redirect URLs**.
4. La app incluye **PWA** (`public/manifest.json` + `public/sw.js`), soporte `100dvh` + safe-areas, pantalla completa y calidad adaptativa automática (`Auto / High / Medium / Low`).
