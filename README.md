# Human-Centric Route Exchange — Backend (FastAPI)

A crowdsourced navigation API built around **segments** (the atomic, taggable
unit of a path) that users **stitch together** into full routes — rather than
storing only full A-to-B routes.

## Stack
- FastAPI + Pydantic v2
- PostgreSQL + **PostGIS** (geospatial queries: `ST_DWithin` for proximity/stitching search)
- SQLAlchemy + GeoAlchemy2
- Shapely (WKT <-> checkpoint conversion)

## Data model
- `users` — creators of segments/routes
- `segments` — an ordered path (>=3 checkpoints, enforced by Pydantic validator),
  stored as a PostGIS `Geography(LINESTRING)`, plus denormalized `start_point`/
  `end_point` for fast proximity search
- `tags` / `segment_tags` — many-to-many qualitative tags (`#scenic`, `#safeAtNight`, etc.)
- `routes` / `route_segments` — a route is an **ordered list of segment IDs**
  (the association object `RouteSegment` carries `order_index`)

## Setup

```bash
# 1. Start Postgres (already configured with PostGIS in this environment)
service postgresql start

# 2. Install deps
python3 -m venv venv
./venv/bin/pip install fastapi "uvicorn[standard]" sqlalchemy psycopg2-binary geoalchemy2 pydantic pydantic-settings python-dotenv shapely

# 3. Create tables
./venv/bin/python create_tables.py

# 4. Run the server
./venv/bin/uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Interactive API docs: `http://localhost:8000/docs`

## Key endpoints

| Method | Path                | Purpose |
|--------|----------------------|---------|
| POST   | `/users/`            | Create a user |
| POST   | `/segments/`         | Create a segment (min 3 checkpoints, tags) |
| GET    | `/segments/?tag=scenic` | List/filter segments by tag |
| GET    | `/segments/nearby?lat=&lng=&radius_m=` | **Stitching search** — find segments whose start/end is near a point |
| POST   | `/routes/`           | Stitch a list of `segment_ids` into an ordered route |
| GET    | `/routes/{id}`       | Get a full route with its ordered segments |

## What's intentionally NOT built (see project scope discussion)
- Gamification / reputation / leaderboards — deferred, needs real user base to matter
- Live GPS tracking mode — deferred, mobile background tracking is a big separate lift
- Route clustering (DBSCAN/K-Means over trajectory similarity) — deferred; would
  need a proper shape-distance metric (e.g. Fréchet distance) before clustering,
  not naive point-based K-Means
- Auth/JWT sessions — password hashing exists (`app/core/security.py`) but there's
  no login/token endpoint yet; `creator_id` is currently passed directly in requests

## Next steps
1. Add a login endpoint + JWT so `creator_id` comes from an auth token, not the request body
2. Build the frontend: Leaflet/Mapbox map, "Draw & Drop" checkpoint editor, stitching UI
3. Seed ~15-20 real segments around one area (e.g. a campus) so demos aren't empty
