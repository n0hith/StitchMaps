# Walkthrough - Human-Centric Route Exchange

We have fully implemented the frontend Single Page Application (SPA), restructured the FastAPI project directory, added JWT user registration/login endpoints, refactored creation endpoints to use authenticated user contexts, and seeded the PostGIS database.

Additionally, to turn StitchMaps into a premium, highly usable pedestrian competitor to Google Maps, we have implemented the following final polished launch features:
1. **OSRM Pedestrian Road-Snapping Routing**
2. **Social Upvote and Comment Systems** (JWT-authenticated)
3. **Preset Location Switchers** (Boston 🇺🇸 / Hyderabad 🇮🇳)
4. **Qualitative Scorecards** (Scenic, Shade, Quiet, Safety indices)
5. **Interactive Walk Navigation HUD Simulator Overlay** (100ms high-fidelity engine)
6. **A-to-B Custom Walking Directions with Geocoding** (using OSM Nominatim and OSRM)
7. **Map Layers Switcher Control** (Detailed street mapping with shops, Dark Mode, and Esri Satellite view)

---

## Detailed Launch Feature Walkthrough

### 1. Basemap Layer Switcher (Shops, Buildings, and Satellite Views)
In the top-right corner of the map, a floating switcher allows the user to change views:
- **Street Map**: CartoDB Voyager. Displays highly detailed street names, walking paths, parks, transit stops, and **building footprints/shop names** (fully resolving the missing building details request).
- **Dark Mode**: CartoDB Dark Matter. Clean dark theme.
- **Satellite View**: Esri World Imagery. High-resolution global aerial satellite photography.

### 2. A-to-B Directions Tab & Geocoding
We added a new **Navigate Tab** to the sidebar layout:
- **Start & Destination Search**: Users can type *any address in the world* (e.g., "Miyapur Metro Station", "MIT Building 7") and search. Nominatim geocodes these locations to latitude/longitude.
- **Map Click Coordinates Pinning**: Clicking the red map-pin icon next to inputs enters coordinate selection mode. Click *any coordinate* directly on the map to set starting or ending points. The input automatically **reverse-geocodes** the point to a clean street address on-the-fly.
- **OSRM Snapped Custom Route**: Computes the optimal foot routing path between start and end coordinates. This automatically snapped walking route is drawn on the map in emerald green.
- **Walk Statistics**: Shows exact distance (in km) and walk time (in mins).

### 3. Crowdsourced Scorecard Proximity Merging
- Once the custom A-to-B route is calculated, the system scans the neighborhood for crowdsourced segments.
- It tests intersections: if any segment checkpoints lie within **80 meters** of the calculated route, it merges their qualitative tags to compute the **Route Scorecard** dynamically!
- If no tagged segments are nearby, it displays the baseline street safety score based on standard walk indexes.

### 4. Direct Walk Simulator Sync
- Clicking **Start Walk Simulator** on a custom geocoded route launches the high-fidelity Walk HUD simulator directly along the generated coordinates.

---

## Code Additions & Structure

### Frontend HTML Layout
- [frontend/index.html](file:///c:/Users/nohit/Desktop/stitchmaps/frontend/index.html):
  - Embedded floating Basemap Switcher Widget markup.
  - Added navigation button for Directions.
  - Created `#panel-directions` inputs, stats summaries, and directions scorecards.

### Style overrides
- [frontend/style.css](file:///c:/Users/nohit/Desktop/stitchmaps/frontend/style.css):
  - Added glassmorphic styling, hover, and selection highlights for map view switcher layers.

### Controller Logic
- [frontend/app.js](file:///c:/Users/nohit/Desktop/stitchmaps/frontend/app.js):
  - Declared `basemaps` container containing voyager, dark, and satellite TileLayers.
  - `geocodeAddress(query)`: Nominatim address look-up.
  - `reverseGeocode(lat, lng)`: Reverse coordinates address look-up.
  - `findDirectionsRoute()`: Solves A-to-B pedestrian routing and fits camera.
  - `calculateCustomRouteScorecard(coords)`: Scans database segments nearby and blends tags.

---

## How to Test Locally

Since the uvicorn server is running on your machine, you can test it directly:
1. Open your browser and navigate to: **`http://localhost:8000/`**
2. In the top-right corner, click **Street Map** or **Satellite** view to check that shops, building outlines, and aerial photography load.
3. Switch to the **Navigate** tab in the sidebar.
4. Type **"Miyapur Metro Station"** in Starting Point, and **"Allwyn X Road"** in Destination, and click **Find Directions**.
5. The map will snap a walking path precisely along Mumbai Highway.
6. Alternatively, click the map-pin button next to Starting Point, and click on Gangaram Lake on the map. Watch it automatically reverse-geocode to a street address!
7. Click **Start Walk Simulator** to walk your custom snapped geocoded directions.
