# 🌴 StitchMaps — Human-Centric Route Exchange

StitchMaps is a crowdsourced pedestrian navigation platform built around **segments** (the atomic, taggable units of a walking path) that users can **stitch together** into full custom routes. It provides a visual, human-centric competitor to traditional maps, focusing on qualitative factors (safety, shade, lighting, scenery) instead of just the shortest A-to-B line.

---

## 🎨 Premium Frontend Overhaul
The application features a state-of-the-art **Dark Glassmorphic UI** design system:
- **Atmospheric Palette**: Dark sleek background (`#040508`) with glowing electric violet (`#8b5cf6`) and neon emerald (`#10b981`) accents.
- **Glassmorphic Panels**: Floating sidebars and HUD widgets utilizing backdrop filters, fine semi-transparent borders, and smooth zoom scaling animations.
- **Walk Simulator HUD**: A dashboard showing active walk progress, pedestrian speed calculations, distance remaining, and time-to-destination updates.

---

## 🌟 Advanced Demonstration Features

### 1. 3D Perspective Tilt Mode
- **What it does**: Toggles a 3D perspective mapping angle on the Leaflet container using CSS 3D perspective rotations.
- **UI Interaction**: Available via the **3D Perspective** button on the floating Map View switcher widget in the top-right corner.

### 2. 🔊 Voice Guidance & Turn Narration
- **What it does**: Integrates real-time text-to-speech audio updates. As the Walk Simulator moves across segment boundaries, it speaks out descriptions and qualitative caution tags using the browser's native Web Speech API (`speechSynthesis`) as the simulator walks.
- **UI Interaction**: Toggle voice synthesis using the **Voice: On/Off** button in the Simulation HUD controls.

### 3. 🌧️ Ambient Weather Conditions Simulator
- **What it does**: Dynamically alters the visual atmosphere of the map overlay using real-time CSS filter mappings (contrast, brightness, saturation, and hue) to simulate clear, rainy, or night walks.
- **Options**:
  - **Clear/Sunny**: High-visibility map colors.
  - **Rainy**: Cold blue filter with drop shadow atmospheric overlay.
  - **Night**: High-contrast, darkened theme simulating night walks.

---

## 📡 Automatic OSRM Road Snapping
- During database seeding, the `seed.py` script queries the public **OSRM (Open Source Routing Machine) API** dynamically for all checkpoints of every segment.
- Instead of raw straight-line paths, the database stores high-resolution snapped coordinate paths, ensuring routes in the **Explore** tab follow the actual walking paths, sidewalks, and streets.

---

## ⚙️ Technology Stack

### Backend
- **FastAPI** & Pydantic v2
- **PostgreSQL** + **PostGIS** for spatial routing and proximity query joins (`ST_DWithin`)
- **SQLAlchemy** + **GeoAlchemy2** ORM

### Frontend
- **Leaflet.js** for geographic visualization
- **Vanilla CSS** with modern styling properties (CSS Variables, Flexbox/Grid, Backdrop-filters, 3D Transitions)
- **Web Speech API** for turn-by-turn audio narration

---

## 🚀 Setup & WSL Deployment Guide

Since PostgreSQL runs inside WSL, running the backend natively on Windows can lead to database timeouts when WSL goes to sleep. It is recommended to run both services directly inside WSL.

### 1. Database & Tables (WSL)
```bash
# Start PostgreSQL service inside WSL Ubuntu
wsl -d Ubuntu -u root /etc/init.d/postgresql start

# Run database creation inside WSL
wsl -d Ubuntu bash -c "cd /mnt/c/Users/nohit/Desktop/stitchmaps && source venv-wsl/bin/activate && python create_tables.py"
```

### 2. Database Seeding (OSRM Snapping)
Run the seeding script to clean up tables and seed detailed, road-snapped segments for the **Miyapur Metro** and **RDB Coconut Grove** presets:
```bash
python seed.py
```

### 3. Running the Server (WSL)
Run the server inside WSL to keep the distribution active and maintain persistent Postgres socket connections:
```bash
wsl -d Ubuntu bash -c "cd /mnt/c/Users/nohit/Desktop/stitchmaps && source venv-wsl/bin/activate && python -m uvicorn app.main:app --host 0.0.0.0 --port 8000"
```
The server will bind to port `8000` and will be immediately accessible on the Windows host at **`http://localhost:8000/`**.
