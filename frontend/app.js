// --- App State ---
const state = {
    token: localStorage.getItem('token') || null,
    user: null,
    activeTab: 'explore',
    segments: [],
    routes: [],
    selectedTag: null, // Selected tag pill filter
    
    // Drawing Tab State
    drawWaypoints: [],     // Raw user clicked markers
    drawPoints: [],        // Snapped OSRM coordinates (or raw if unsnapping)
    drawMarkers: [],       // Leaflet Marker instances
    drawPolyline: null,
    
    // Stitching Tab State
    stitchRoute: [],       // Array of segment objects in stitched route
    stitchCandidates: [],  // Array of segment objects that are candidates
    stitchActiveLayers: [], // Map layers created for the stitching workflow

    // Walk Navigation HUD Simulation State
    simInterval: null,
    simActive: false,
    simCoords: [],
    simDistanceWalked: 0,
    simTotalDistance: 0,
    simMarker: null,
    simSpeed: 1,           // Speed multiplier (1x, 5x, 10x, 25x)
    simTimeline: [],       // Segment metadata and coordinate boundaries
    detailsObject: null,
    detailsType: null,

    // Directions A-to-B Navigate Tab State
    dirStartLatLng: null,
    dirEndLatLng: null,
    dirPickingType: null,  // 'start' or 'end' when choosing from map
    dirRouteCoords: [],
    dirStartMarker: null,
    dirEndMarker: null,
    dirPolyline: null
};

// --- Map Initialization ---
const map = L.map('map', {
    zoomControl: false 
}).setView([17.5095, 78.3672], 17); // Centered around RDB Coconut Grove, Miyapur

L.control.zoom({ position: 'topright' }).addTo(map);

// Pre-define multiple basemap tilelayers (toggled dynamically)
const basemaps = {
    streets: L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
        subdomains: 'abcd',
        maxZoom: 20
    }),
    dark: L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
        subdomains: 'abcd',
        maxZoom: 20
    }),
    satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community',
        maxZoom: 20
    })
};

// Voyager streets is default (displays all building footprints, shops, and paths clearly)
basemaps.streets.addTo(map);
let activeBasemap = basemaps.streets;

// Custom Icons for map pins
const createCustomMarker = (colorStitch = false) => {
    return L.divIcon({
        className: 'custom-div-icon',
        html: `<div class="marker-pin ${colorStitch ? 'marker-pin-stitch' : ''}"></div>`,
        iconSize: [30, 42],
        iconAnchor: [15, 42]
    });
};

// Global Map Layers group for simple overlays
let exploreLayersGroup = L.featureGroup().addTo(map);

// --- Session & Authentication Handlers ---
async function fetchUserInfo() {
    if (!state.token) {
        state.user = null;
        updateUserWidget();
        return;
    }
    try {
        const res = await fetch('/users/me', {
            headers: { 'Authorization': `Bearer ${state.token}` }
        });
        if (res.status === 201 || res.ok) {
            state.user = await res.json();
        } else {
            logout();
        }
    } catch (err) {
        console.error('Error fetching user info:', err);
        state.user = null;
    }
    updateUserWidget();
}

function logout() {
    localStorage.removeItem('token');
    state.token = null;
    state.user = null;
    updateUserWidget();
    checkAuthFormsState();
    loadExploreData();
}

function updateUserWidget() {
    const widget = document.getElementById('user-widget');
    if (state.user) {
        widget.innerHTML = `
            <div class="user-info">
                <i class="fa-solid fa-circle-user"></i>
                <span class="username">${state.user.username}</span>
            </div>
            <button class="btn btn-secondary btn-sm" id="btn-logout">
                <i class="fa-solid fa-right-from-bracket"></i> Logout
            </button>
        `;
        document.getElementById('btn-logout').addEventListener('click', logout);
    } else {
        widget.innerHTML = `
            <button class="btn btn-secondary btn-sm" id="btn-open-login">
                <i class="fa-solid fa-right-to-bracket"></i> Login
            </button>
            <button class="btn btn-primary btn-sm" id="btn-open-register">
                Register
            </button>
        `;
        document.getElementById('btn-open-login').addEventListener('click', () => toggleModal('login', true));
        document.getElementById('btn-open-register').addEventListener('click', () => toggleModal('register', true));
    }
    checkAuthFormsState();
}

function checkAuthFormsState() {
    const isLogged = !!state.user;
    
    // Draw tab warning/action
    const btnSaveSegment = document.getElementById('btn-save-segment');
    const drawAuthWarning = document.getElementById('draw-auth-warning');
    if (isLogged) {
        drawAuthWarning.classList.add('hidden');
        if (state.drawWaypoints.length >= 3) btnSaveSegment.disabled = false;
    } else {
        drawAuthWarning.classList.remove('hidden');
        btnSaveSegment.disabled = true;
    }

    // Stitch tab warning/action
    const btnSaveRoute = document.getElementById('btn-save-route');
    const stitchAuthWarning = document.getElementById('stitch-auth-warning');
    if (isLogged) {
        stitchAuthWarning.classList.add('hidden');
        if (state.stitchRoute.length >= 1) btnSaveRoute.disabled = false;
    } else {
        stitchAuthWarning.classList.remove('hidden');
        btnSaveRoute.disabled = true;
    }

    // Details view comment warning/action
    const commentAuthWarning = document.getElementById('comments-auth-warning');
    const formAddComment = document.getElementById('form-add-comment');
    if (commentAuthWarning && formAddComment) {
        if (isLogged) {
            commentAuthWarning.classList.add('hidden');
            formAddComment.classList.remove('hidden');
        } else {
            commentAuthWarning.classList.remove('hidden');
            formAddComment.classList.add('hidden');
        }
    }
}

// Modal Toggle Helpers
function toggleModal(type, show) {
    const modal = document.getElementById(`modal-${type}`);
    const errorDiv = document.getElementById(`${type}-error`);
    if (errorDiv) errorDiv.classList.add('hidden');
    if (show) {
        modal.classList.remove('hidden');
    } else {
        modal.classList.add('hidden');
        document.getElementById(`form-${type}`).reset();
    }
}

// --- EXPLORE TAB: Fetching & Filtering Segments & Routes ---
async function loadExploreData() {
    try {
        const headers = {};
        if (state.token) {
            headers['Authorization'] = `Bearer ${state.token}`;
        }
        
        const [segRes, routeRes] = await Promise.all([
            fetch('/segments/', { headers }),
            fetch('/routes/', { headers })
        ]);
        
        state.segments = await segRes.json();
        state.routes = await routeRes.json();
        
        filterExploreData();
        renderStitchStartList();
    } catch (err) {
        console.error('Error loading explore data:', err);
    }
}

// Client-side search and tag pill filtering for instantaneous updates
function filterExploreData() {
    const searchQuery = document.getElementById('tag-search').value.toLowerCase().trim();
    const selectedTag = state.selectedTag;

    // Filter segments
    const filteredSegments = state.segments.filter(seg => {
        if (selectedTag && !seg.tags.some(t => t.toLowerCase() === selectedTag.toLowerCase())) {
            return false;
        }
        if (searchQuery) {
            const matchName = seg.name.toLowerCase().includes(searchQuery);
            const matchDesc = (seg.description || '').toLowerCase().includes(searchQuery);
            const matchTag = seg.tags.some(t => t.toLowerCase().includes(searchQuery));
            return matchName || matchDesc || matchTag;
        }
        return true;
    });

    // Filter routes
    const filteredRoutes = state.routes.filter(r => {
        if (selectedTag) return false; // Segment tags only
        if (searchQuery) {
            const matchName = r.name.toLowerCase().includes(searchQuery);
            const matchDesc = (r.description || '').toLowerCase().includes(searchQuery);
            return matchName || matchDesc;
        }
        return true;
    });

    renderFilteredExploreLists(filteredSegments, filteredRoutes);
}

function renderFilteredExploreLists(segments, routes) {
    const segList = document.getElementById('explore-segments-list');
    document.getElementById('segment-count').innerText = segments.length;
    
    if (segments.length === 0) {
        segList.innerHTML = `<div class="empty-state">No matching segments found.</div>`;
    } else {
        segList.innerHTML = segments.map(seg => {
            const isMyPath = state.user && seg.creator_id === state.user.id;
            const myPathBadge = isMyPath ? `<span class="my-path-badge" style="margin-left: 8px;"><i class="fa-solid fa-user-check"></i> My Path</span>` : '';
            return `
                <div class="card" data-seg-id="${seg.id}">
                    <h4 style="display: flex; align-items: center; justify-content: space-between;">
                        <span>${escapeHtml(seg.name)}</span>
                        ${myPathBadge}
                    </h4>
                    <p style="margin-top: 4px;">${escapeHtml(seg.description || 'No description provided.')}</p>
                    <div class="tags-container">
                        ${seg.tags.map(t => `<span class="tag hoverable-tag">#${escapeHtml(t)}</span>`).join('')}
                    </div>
                    <div class="card-meta">
                        <span><i class="fa-solid fa-map-pin"></i> ${seg.checkpoint_count} points</span>
                        <span><i class="fa-solid fa-heart"></i> ${seg.upvote_count || 0} upvotes</span>
                        <span><i class="fa-solid fa-calendar-day"></i> ${formatDate(seg.created_at)}</span>
                    </div>
                </div>
            `;
        }).join('');
        
        // Add card listeners
        segList.querySelectorAll('.card').forEach(card => {
            card.addEventListener('click', (e) => {
                // If tag was clicked, don't trigger normal card select
                if (e.target.classList.contains('hoverable-tag')) {
                    const tagText = e.target.innerText.replace('#', '').trim();
                    setQuickTagPill(tagText);
                    return;
                }

                const segId = card.getAttribute('data-seg-id');
                const seg = state.segments.find(s => s.id === segId);
                if (seg) {
                    displaySingleSegment(seg);
                    openDetailsView('segment', seg);
                }
                
                segList.querySelectorAll('.card').forEach(c => c.classList.remove('selected'));
                card.classList.add('selected');
            });
        });
    }

    const routeList = document.getElementById('explore-routes-list');
    document.getElementById('route-count').innerText = routes.length;
    
    if (routes.length === 0) {
        routeList.innerHTML = `<div class="empty-state">No matching routes found.</div>`;
    } else {
        routeList.innerHTML = routes.map(r => {
            const isMyRoute = state.user && r.creator_id === state.user.id;
            const myRouteBadge = isMyRoute ? `<span class="my-path-badge" style="margin-left: 8px;"><i class="fa-solid fa-user-check"></i> My Route</span>` : '';
            return `
                <div class="card" data-route-id="${r.id}">
                    <h4 style="display: flex; align-items: center; justify-content: space-between;">
                        <span>${escapeHtml(r.name)}</span>
                        ${myRouteBadge}
                    </h4>
                    <p style="margin-top: 4px;">${escapeHtml(r.description || 'No description provided.')}</p>
                    <div class="card-meta">
                        <span><i class="fa-solid fa-route"></i> ${r.segments.length} segments</span>
                        <span><i class="fa-solid fa-heart"></i> ${r.upvote_count || 0} upvotes</span>
                        <span><i class="fa-solid fa-calendar-day"></i> ${formatDate(r.created_at)}</span>
                    </div>
                </div>
            `;
        }).join('');
        
        // Add card listeners
        routeList.querySelectorAll('.card').forEach(card => {
            card.addEventListener('click', () => {
                const routeId = card.getAttribute('data-route-id');
                const route = state.routes.find(r => r.id === routeId);
                if (route) {
                    displaySingleRoute(route);
                    openDetailsView('route', route);
                }
                
                routeList.querySelectorAll('.card').forEach(c => c.classList.remove('selected'));
                card.classList.add('selected');
            });
        });
    }
}

function displaySingleSegment(seg) {
    exploreLayersGroup.clearLayers();
    
    const coords = seg.checkpoints.map(cp => [cp.lat, cp.lng]);
    const polyline = L.polyline(coords, {
        color: '#8b5cf6', // Violet Primary
        weight: 5,
        opacity: 0.85
    }).addTo(exploreLayersGroup);
    
    L.marker(coords[0], { icon: createCustomMarker(false) }).addTo(exploreLayersGroup);
    L.marker(coords[coords.length - 1], { icon: createCustomMarker(false) }).addTo(exploreLayersGroup);
    
    map.fitBounds(polyline.getBounds(), { padding: [50, 50] });
}

async function displaySingleRoute(routeSummary) {
    exploreLayersGroup.clearLayers();
    try {
        const res = await fetch(`/routes/${routeSummary.id}`);
        const route = await res.json();
        
        let allCoordinates = [];
        
        route.segments.forEach((segSummary, idx) => {
            fetch(`/segments/${segSummary.id}`)
                .then(r => r.json())
                .then(seg => {
                    const coords = seg.checkpoints.map(cp => [cp.lat, cp.lng]);
                    allCoordinates.push(...coords);
                    
                    const color = idx % 2 === 0 ? '#8b5cf6' : '#6366f1';
                    L.polyline(coords, {
                        color: color,
                        weight: 6,
                        opacity: 0.95
                    }).addTo(exploreLayersGroup);
                    
                    if (idx > 0) {
                        L.circleMarker(coords[0], {
                            radius: 6,
                            fillColor: '#161920',
                            color: '#10b981',
                            weight: 3,
                            fillOpacity: 1
                        }).addTo(exploreLayersGroup).bindPopup(`Stitching Connection Point #${idx}`);
                    } else {
                        L.marker(coords[0], { icon: createCustomMarker(false) }).addTo(exploreLayersGroup).bindPopup('Route Start');
                    }
                    
                    if (idx === route.segments.length - 1) {
                        L.marker(coords[coords.length - 1], { icon: createCustomMarker(true) }).addTo(exploreLayersGroup).bindPopup('Route Destination');
                    }
                    
                    if (idx === route.segments.length - 1) {
                        setTimeout(() => {
                            const bounds = L.polyline(allCoordinates).getBounds();
                            map.fitBounds(bounds, { padding: [50, 50] });
                        }, 100);
                    }
                });
        });
    } catch (err) {
        console.error('Error fetching route details:', err);
    }
}

// --- Explore Details View (Upvotes, Comments, Stats & Scorecard Panel) ---
async function openDetailsView(type, obj) {
    state.detailsObject = obj;
    state.detailsType = type;

    // Toggle panels
    document.getElementById('explore-home-view').classList.add('hidden');
    document.getElementById('explore-details-view').classList.remove('hidden');

    // Populate metadata
    document.getElementById('details-title').innerText = obj.name;
    document.getElementById('details-desc').innerText = obj.description || 'No description provided.';
    document.getElementById('details-meta-type').innerText = type === 'segment' ? 'Segment' : 'Route';
    document.getElementById('details-meta-type').className = type === 'segment' ? 'badge badge-primary' : 'badge badge-indigo';

    // Populate tags
    const tagsContainer = document.getElementById('details-tags');
    if (type === 'segment' && obj.tags && obj.tags.length > 0) {
        tagsContainer.innerHTML = obj.tags.map(t => `<span class="tag hoverable-tag">#${escapeHtml(t)}</span>`).join('');
    } else {
        tagsContainer.innerHTML = '';
    }

    // Set upvotes
    document.getElementById('details-upvote-count').innerText = obj.upvote_count || 0;
    const btnUpvote = document.getElementById('btn-upvote');
    if (obj.has_upvoted) {
        btnUpvote.classList.add('liked');
        btnUpvote.querySelector('i').className = 'fa-solid fa-heart';
    } else {
        btnUpvote.classList.remove('liked');
        btnUpvote.querySelector('i').className = 'fa-regular fa-heart';
    }

    // Compute route/segment distance & estimated walking stats
    let coords = [];
    let segmentsList = [];

    if (type === 'segment') {
        coords = obj.checkpoints.map(cp => L.latLng(cp.lat, cp.lng));
        segmentsList = [obj];
    } else {
        // Retrieve geoms for all stitched segments in route
        try {
            const res = await fetch(`/routes/${obj.id}`);
            const detailedRoute = await res.json();
            const segPromises = detailedRoute.segments.map(s => fetch(`/segments/${s.id}`).then(r => r.json()));
            segmentsList = await Promise.all(segPromises);
            
            segmentsList.forEach(seg => {
                coords.push(...seg.checkpoints.map(cp => L.latLng(cp.lat, cp.lng)));
            });
        } catch (err) {
            console.error('Error fetching route segment paths for stats:', err);
        }
    }

    // Calculate path length
    const totalDistMetres = getPathDistance(coords);
    document.getElementById('details-stat-distance').innerText = (totalDistMetres / 1000).toFixed(2) + ' km';
    document.getElementById('details-stat-time').innerText = Math.round(totalDistMetres / 1.4 / 60) + ' mins';

    // Populate Qualitative Scorecard
    calculateScorecard(segmentsList);

    // Set up comments warning
    const authWarning = document.getElementById('comments-auth-warning');
    const formAddComment = document.getElementById('form-add-comment');
    if (state.user) {
        authWarning.classList.add('hidden');
        formAddComment.classList.remove('hidden');
    } else {
        authWarning.classList.remove('hidden');
        formAddComment.classList.add('hidden');
    }

    loadComments(type, obj.id);
}

function calculateScorecard(segments) {
    if (segments.length === 0) return;

    let scenicCount = 0;
    let shadeCount = 0;
    let quietCount = 0;
    let safetyCount = 0;

    segments.forEach(seg => {
        const tags = seg.tags.map(t => t.toLowerCase());
        if (tags.includes('scenic')) scenicCount++;
        if (tags.includes('shaded') || tags.includes('park')) shadeCount++;
        if (tags.includes('quiet') || tags.includes('scenic')) quietCount++;
        if (tags.includes('welllit') || tags.includes('safeatnight') || tags.includes('paved')) safetyCount++;
    });

    const total = segments.length;
    const scenicScore = Math.round((scenicCount / total) * 100);
    const shadeScore = Math.round((shadeCount / total) * 100);
    const quietScore = Math.round((quietCount / total) * 100);
    const safetyScore = Math.round((safetyCount / total) * 100);

    // Animate Scorecard bars
    document.getElementById('score-val-scenic').innerText = `${scenicScore}%`;
    document.getElementById('score-bar-scenic').style.width = `${scenicScore}%`;

    document.getElementById('score-val-shade').innerText = `${shadeScore}%`;
    document.getElementById('score-bar-shade').style.width = `${shadeScore}%`;

    document.getElementById('score-val-quiet').innerText = `${quietScore}%`;
    document.getElementById('score-bar-quiet').style.width = `${quietScore}%`;

    document.getElementById('score-val-safety').innerText = `${safetyScore}%`;
    document.getElementById('score-bar-safety').style.width = `${safetyScore}%`;
}

async function loadComments(type, id) {
    try {
        const res = await fetch(`/${type}s/${id}/comments`);
        if (res.ok) {
            const comments = await res.json();
            document.getElementById('comment-thread-count').innerText = comments.length;
            const container = document.getElementById('details-comments-thread');
            if (comments.length === 0) {
                container.innerHTML = `<div class="empty-state">No comments yet. Share your experience!</div>`;
            } else {
                container.innerHTML = comments.map(c => `
                    <div class="comment-item">
                        <div class="comment-header">
                            <span class="comment-author"><i class="fa-solid fa-user-tag"></i> ${escapeHtml(c.username)}</span>
                            <span class="comment-date">${formatDate(c.created_at)}</span>
                        </div>
                        <div class="comment-body">${escapeHtml(c.content)}</div>
                    </div>
                `).join('');
            }
        }
    } catch (err) {
        console.error('Error fetching comments:', err);
    }
}

// --- DRAW TAB: Road-Snapping (OSRM) Line Drawing ---
function initDrawingMode() {
    clearDrawing();
    map.on('click', onMapDrawClick);
}

function onMapDrawClick(e) {
    if (state.activeTab !== 'draw') return;
    
    const latlng = e.latlng;
    state.drawWaypoints.push(latlng);
    
    const marker = L.marker(latlng, {
        icon: createCustomMarker(false),
        draggable: true
    }).addTo(map);
    
    marker.on('dragend', () => {
        const idx = state.drawMarkers.indexOf(marker);
        if (idx !== -1) {
            state.drawWaypoints[idx] = marker.getLatLng();
            recalculateRouteOSRM();
        }
    });

    state.drawMarkers.push(marker);
    recalculateRouteOSRM();
}

async function recalculateRouteOSRM() {
    const snapRoads = document.getElementById('draw-snap-roads').checked;
    
    if (!snapRoads) {
        state.drawPoints = [...state.drawWaypoints];
        if (state.drawPolyline) {
            state.drawPolyline.setLatLngs(state.drawPoints);
        } else if (state.drawPoints.length > 1) {
            state.drawPolyline = L.polyline(state.drawPoints, {
                color: '#8b5cf6',
                weight: 5,
                opacity: 0.8
            }).addTo(map);
        }
        updateDrawUI();
        return;
    }

    if (state.drawWaypoints.length < 2) {
        if (state.drawPolyline) {
            map.removeLayer(state.drawPolyline);
            state.drawPolyline = null;
        }
        state.drawPoints = [];
        updateDrawUI();
        return;
    }
    
    const coordsString = state.drawWaypoints.map(p => `${p.lng},${p.lat}`).join(';');
    const osrmUrl = `https://router.project-osrm.org/route/v1/foot/${coordsString}?overview=full&geometries=geojson`;
    
    try {
        const res = await fetch(osrmUrl);
        const data = await res.json();
        if (data.code === 'Ok' && data.routes && data.routes.length > 0) {
            const geojsonCoords = data.routes[0].geometry.coordinates;
            state.drawPoints = geojsonCoords.map(([lng, lat]) => L.latLng(lat, lng));
            
            if (state.drawPolyline) {
                state.drawPolyline.setLatLngs(state.drawPoints);
            } else {
                state.drawPolyline = L.polyline(state.drawPoints, {
                    color: '#8b5cf6',
                    weight: 5,
                    opacity: 0.8
                }).addTo(map);
            }
        }
    } catch (err) {
        console.error('Error fetching OSRM road snapping:', err);
        state.drawPoints = [...state.drawWaypoints];
        if (state.drawPolyline) {
            state.drawPolyline.setLatLngs(state.drawPoints);
        } else {
            state.drawPolyline = L.polyline(state.drawPoints, {
                color: '#8b5cf6',
                weight: 5,
                opacity: 0.8
            }).addTo(map);
        }
    }
    
    updateDrawUI();
}

function updateDrawUI() {
    const ptsCount = state.drawWaypoints.length;
    document.getElementById('draw-checkpoint-count').innerText = ptsCount;
    
    const btnClear = document.getElementById('btn-clear-draw');
    const btnSave = document.getElementById('btn-save-segment');
    
    btnClear.disabled = ptsCount === 0;
    btnSave.disabled = ptsCount < 3 || !state.user;
}

function clearDrawing() {
    state.drawMarkers.forEach(m => map.removeLayer(m));
    if (state.drawPolyline) map.removeLayer(state.drawPolyline);
    
    state.drawWaypoints = [];
    state.drawPoints = [];
    state.drawMarkers = [];
    state.drawPolyline = null;
    
    updateDrawUI();
}

// Draw Form Submission
document.getElementById('form-draw-segment').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.drawWaypoints.length < 3 || !state.token) return;
    
    const payload = {
        name: document.getElementById('draw-name').value,
        description: document.getElementById('draw-desc').value,
        tags: document.getElementById('draw-tags').value.split(',').map(t => t.trim()).filter(t => t.length > 0),
        checkpoints: state.drawPoints.map(p => ({ lat: p.lat, lng: p.lng }))
    };
    
    try {
        const res = await fetch('/segments/', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${state.token}`
            },
            body: JSON.stringify(payload)
        });
        
        if (res.ok) {
            alert('Segment saved successfully!');
            document.getElementById('form-draw-segment').reset();
            clearDrawing();
            await loadExploreData();
            switchTab('explore');
        } else {
            const err = await res.json();
            alert(`Error saving segment: ${err.detail || 'Validation failed'}`);
        }
    } catch (err) {
        console.error('Error submitting segment:', err);
    }
});

// --- STITCH TAB: Proximity-based Segment Stitching ---
function initStitchMode() {
    clearStitchRoute();
    renderStitchStartList();
}

function renderStitchStartList() {
    const list = document.getElementById('stitch-start-segments-list');
    if (state.segments.length === 0) {
        list.innerHTML = `<div class="empty-state">No segments available to start. Create one first!</div>`;
        return;
    }
    
    list.innerHTML = state.segments.map(seg => `
        <div class="card" data-start-seg-id="${seg.id}">
            <h4>${escapeHtml(seg.name)}</h4>
            <p>${escapeHtml(seg.description || '')}</p>
            <div class="tags-container">
                ${seg.tags.map(t => `<span class="tag">#${escapeHtml(t)}</span>`).join('')}
            </div>
        </div>
    `).join('');
    
    list.querySelectorAll('.card').forEach(card => {
        card.addEventListener('click', () => {
            const segId = card.getAttribute('data-start-seg-id');
            const seg = state.segments.find(s => s.id === segId);
            if (seg) selectStartStitchSegment(seg);
        });
    });
}

function selectStartStitchSegment(seg) {
    state.stitchRoute = [seg];
    document.getElementById('stitch-initial-state').classList.add('hidden');
    document.getElementById('stitch-active-state').classList.remove('hidden');
    
    updateStitchUI();
    renderStitchTimeline();
    queryStitchCandidates();
}

function clearStitchRoute() {
    state.stitchActiveLayers.forEach(l => map.removeLayer(l));
    state.stitchActiveLayers = [];
    state.stitchRoute = [];
    state.stitchCandidates = [];
    
    document.getElementById('stitch-initial-state').classList.remove('hidden');
    document.getElementById('stitch-active-state').classList.add('hidden');
    
    updateStitchUI();
}

function updateStitchUI() {
    const count = state.stitchRoute.length;
    const btnSave = document.getElementById('btn-save-route');
    btnSave.disabled = count === 0 || !state.user;
}

function renderStitchTimeline() {
    const timeline = document.getElementById('stitched-segments-timeline');
    timeline.innerHTML = state.stitchRoute.map((seg, idx) => `
        <div class="timeline-item">
            <span class="timeline-num">${idx + 1}</span>
            <span class="timeline-name" title="${escapeHtml(seg.name)}">${escapeHtml(seg.name)}</span>
        </div>
    `).join('');
    
    drawStitchRouteOnMap();
}

function drawStitchRouteOnMap() {
    state.stitchActiveLayers.forEach(l => map.removeLayer(l));
    state.stitchActiveLayers = [];
    
    let allCoords = [];
    
    state.stitchRoute.forEach((seg, idx) => {
        const coords = seg.checkpoints.map(cp => [cp.lat, cp.lng]);
        allCoords.push(...coords);
        
        const color = idx % 2 === 0 ? '#6366f1' : '#8b5cf6'; 
        const polyline = L.polyline(coords, {
            color: color,
            weight: 6,
            opacity: 0.95
        }).addTo(map);
        
        state.stitchActiveLayers.push(polyline);
        
        if (idx > 0) {
            const marker = L.circleMarker(coords[0], {
                radius: 6,
                fillColor: '#161920',
                color: '#10b981',
                weight: 3,
                fillOpacity: 1
            }).addTo(map);
            state.stitchActiveLayers.push(marker);
        } else {
            const marker = L.marker(coords[0], { icon: createCustomMarker(false) }).addTo(map);
            state.stitchActiveLayers.push(marker);
        }
        
        if (idx === state.stitchRoute.length - 1) {
            const marker = L.marker(coords[coords.length - 1], { icon: createCustomMarker(true) }).addTo(map);
            state.stitchActiveLayers.push(marker);
        }
    });
    
    if (allCoords.length > 0) {
        const bounds = L.polyline(allCoords).getBounds();
        map.fitBounds(bounds, { padding: [50, 50] });
    }
}

// Proximity Nearby Search for connecting segments
async function queryStitchCandidates() {
    if (state.stitchRoute.length === 0) return;
    
    const activeRouteEndSeg = state.stitchRoute[state.stitchRoute.length - 1];
    const endPoint = activeRouteEndSeg.checkpoints[activeRouteEndSeg.checkpoints.length - 1];
    const radius = document.getElementById('proximity-radius').value;
    
    try {
        const res = await fetch(`/segments/nearby?lat=${endPoint.lat}&lng=${endPoint.lng}&radius_m=${radius}`);
        const candidates = await res.json();
        
        const activeIds = new Set(state.stitchRoute.map(s => s.id));
        state.stitchCandidates = candidates.filter(c => !activeIds.has(c.id));
        
        renderCandidatesList();
        drawCandidatesOnMap();
    } catch (err) {
        console.error('Error fetching stitch candidates:', err);
    }
}

function renderCandidatesList() {
    const list = document.getElementById('stitch-candidates-list');
    document.getElementById('candidate-count').innerText = state.stitchCandidates.length;
    
    if (state.stitchCandidates.length === 0) {
        list.innerHTML = `<div class="empty-state">No nearby connectable segments found. Try increasing the radius.</div>`;
        return;
    }
    
    list.innerHTML = state.stitchCandidates.map(c => `
        <div class="card candidate-card" data-candidate-id="${c.id}">
            <h4>${escapeHtml(c.name)}</h4>
            <div class="tags-container">
                ${c.tags.map(t => `<span class="tag">#${escapeHtml(t)}</span>`).join('')}
            </div>
            <div class="card-meta">
                <span>Connects near you</span>
            </div>
        </div>
    `).join('');
    
    list.querySelectorAll('.card').forEach(card => {
        card.addEventListener('click', async () => {
            const candId = card.getAttribute('data-candidate-id');
            const res = await fetch(`/segments/${candId}`);
            const detailedSeg = await res.json();
            
            state.stitchRoute.push(detailedSeg);
            
            updateStitchUI();
            renderStitchTimeline();
            queryStitchCandidates();
        });
        
        card.addEventListener('mouseenter', () => {
            const candId = card.getAttribute('data-candidate-id');
            highlightCandidateLine(candId, true);
        });
        card.addEventListener('mouseleave', () => {
            const candId = card.getAttribute('data-candidate-id');
            highlightCandidateLine(candId, false);
        });
    });
}

let candidateMapLayers = [];

function drawCandidatesOnMap() {
    candidateMapLayers.forEach(l => map.removeLayer(l));
    candidateMapLayers = [];
    
    state.stitchCandidates.forEach(cand => {
        fetch(`/segments/${cand.id}`)
            .then(r => r.json())
            .then(seg => {
                const coords = seg.checkpoints.map(cp => [cp.lat, cp.lng]);
                
                const polyline = L.polyline(coords, {
                    color: '#6366f1',
                    weight: 4,
                    opacity: 0.5,
                    dashArray: '5, 8'
                }).addTo(map);
                
                polyline.bindPopup(`<strong>Candidate:</strong> ${seg.name}`);
                polyline.segId = seg.id;
                candidateMapLayers.push(polyline);
                
                polyline.on('click', () => {
                    state.stitchRoute.push(seg);
                    updateStitchUI();
                    renderStitchTimeline();
                    queryStitchCandidates();
                });
                
                polyline.on('mouseover', () => {
                    polyline.setStyle({ color: '#8b5cf6', opacity: 0.95, weight: 6, dashArray: null });
                });
                polyline.on('mouseout', () => {
                    polyline.setStyle({ color: '#6366f1', opacity: 0.5, weight: 4, dashArray: '5, 8' });
                });
            });
    });
}

function highlightCandidateLine(segId, highlight) {
    const line = candidateMapLayers.find(l => l.segId === segId);
    if (line) {
        if (highlight) {
            line.setStyle({ color: '#8b5cf6', opacity: 0.95, weight: 6, dashArray: null });
        } else {
            line.setStyle({ color: '#6366f1', opacity: 0.5, weight: 4, dashArray: '5, 8' });
        }
    }
}

// Proximity Slider updates
document.getElementById('proximity-radius').addEventListener('input', (e) => {
    document.getElementById('radius-val').innerText = e.target.value;
});
document.getElementById('proximity-radius').addEventListener('change', () => {
    queryStitchCandidates();
});

// Reset Stitching Button
document.getElementById('btn-reset-stitch').addEventListener('click', () => {
    clearStitchRoute();
    candidateMapLayers.forEach(l => map.removeLayer(l));
    candidateMapLayers = [];
    renderStitchStartList();
});

// Submit Stitched Route Form
document.getElementById('form-save-route').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.stitchRoute.length === 0 || !state.token) return;
    
    const payload = {
        name: document.getElementById('route-name').value,
        description: document.getElementById('route-desc').value,
        segment_ids: state.stitchRoute.map(s => s.id)
    };
    
    try {
        const res = await fetch('/routes/', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${state.token}`
            },
            body: JSON.stringify(payload)
        });
        
        if (res.ok) {
            alert('Stitched Route saved successfully!');
            document.getElementById('form-save-route').reset();
            clearStitchRoute();
            candidateMapLayers.forEach(l => map.removeLayer(l));
            candidateMapLayers = [];
            
            await loadExploreData();
            switchTab('explore');
        } else {
            const err = await res.json();
            alert(`Error saving route: ${err.detail || 'Validation failed'}`);
        }
    } catch (err) {
        console.error('Error saving route:', err);
    }
});

// --- Tab Switching System ---
function switchTab(tabName) {
    state.activeTab = tabName;
    
    // Reset explore lists views
    document.getElementById('explore-details-view').classList.add('hidden');
    document.getElementById('explore-home-view').classList.remove('hidden');
    
    document.querySelectorAll('.nav-tab').forEach(tab => {
        if (tab.getAttribute('data-tab') === tabName) {
            tab.classList.add('active');
        } else {
            tab.classList.remove('active');
        }
    });

    document.querySelectorAll('.tab-panel').forEach(panel => {
        if (panel.id === `panel-${tabName}`) {
            panel.classList.add('active');
        } else {
            panel.classList.remove('active');
        }
    });

    exploreLayersGroup.clearLayers();
    clearDrawing();
    stopWalkSimulation(); // Quit walk mode if switching tabs
    clearDirectionsLayers(); // Quit A-to-B navigation views
    
    if (tabName !== 'stitch') {
        state.stitchActiveLayers.forEach(l => map.removeLayer(l));
        state.stitchActiveLayers = [];
        candidateMapLayers.forEach(l => map.removeLayer(l));
        candidateMapLayers = [];
    }

    map.off('click', onMapDrawClick);
    
    if (tabName === 'draw') {
        initDrawingMode();
    } else if (tabName === 'stitch') {
        initStitchMode();
    } else if (tabName === 'directions') {
        initDirectionsMode();
    }
}

// Add tab click listeners
document.querySelectorAll('.nav-tab').forEach(tab => {
    tab.addEventListener('click', () => {
        switchTab(tab.getAttribute('data-tab'));
    });
});

// --- Preset Location Switcher Logic ---
document.getElementById('preset-coconutgrove').addEventListener('click', () => {
    setActivePreset('coconutgrove', [17.5095, 78.3672], 17);
});
document.getElementById('preset-miyapur').addEventListener('click', () => {
    setActivePreset('miyapur', [17.4968, 78.3614], 15);
});

function setActivePreset(presetName, latlng, zoom = 15) {
    document.querySelectorAll('.btn-preset').forEach(b => b.classList.remove('active'));
    document.getElementById(`preset-${presetName}`).classList.add('active');
    map.flyTo(latlng, zoom, { animate: true, duration: 1.5 });
}

// --- Quick Tag Pills Filter Toggle logic ---
document.querySelectorAll('.tag-pill').forEach(pill => {
    pill.addEventListener('click', () => {
        const tag = pill.getAttribute('data-tag');
        if (state.selectedTag === tag) {
            state.selectedTag = null;
            pill.classList.remove('active');
        } else {
            document.querySelectorAll('.tag-pill').forEach(p => p.classList.remove('active'));
            state.selectedTag = tag;
            pill.classList.add('active');
        }
        filterExploreData();
    });
});

function setQuickTagPill(tag) {
    document.querySelectorAll('.tag-pill').forEach(p => {
        if (p.getAttribute('data-tag') === tag) {
            p.classList.add('active');
        } else {
            p.classList.remove('active');
        }
    });
    state.selectedTag = tag;
    filterExploreData();
}

// --- Explore search filtering ---
document.getElementById('tag-search').addEventListener('input', () => {
    filterExploreData();
});

// --- Snap to roads checkbox change listener ---
document.getElementById('draw-snap-roads').addEventListener('change', () => {
    recalculateRouteOSRM();
});

// --- Button clear draw listener ---
document.getElementById('btn-clear-draw').addEventListener('click', clearDrawing);

// --- User Modals authentication flows ---
// Register submission
document.getElementById('form-register').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorDiv = document.getElementById('register-error');
    errorDiv.classList.add('hidden');
    
    const payload = {
        username: document.getElementById('register-username').value,
        email: document.getElementById('register-email').value,
        password: document.getElementById('register-password').value
    };
    
    try {
        const res = await fetch('/users/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        
        if (res.ok) {
            const formData = new URLSearchParams();
            formData.append('username', payload.username);
            formData.append('password', payload.password);
            
            const loginRes = await fetch('/users/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: formData
            });
            
            if (loginRes.ok) {
                const data = await loginRes.json();
                state.token = data.access_token;
                localStorage.setItem('token', state.token);
                toggleModal('register', false);
                await fetchUserInfo();
                loadExploreData();
            }
        } else {
            const err = await res.json();
            errorDiv.innerText = err.detail || 'Registration failed.';
            errorDiv.classList.remove('hidden');
        }
    } catch (err) {
        console.error('Error during registration:', err);
    }
});

// Login submission
document.getElementById('form-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorDiv = document.getElementById('login-error');
    errorDiv.classList.add('hidden');
    
    const formData = new URLSearchParams();
    formData.append('username', document.getElementById('login-username').value);
    formData.append('password', document.getElementById('login-password').value);
    
    try {
        const res = await fetch('/users/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: formData
        });
        
        if (res.ok) {
            const data = await res.json();
            state.token = data.access_token;
            localStorage.setItem('token', state.token);
            toggleModal('login', false);
            await fetchUserInfo();
            loadExploreData();
        } else {
            const err = await res.json();
            errorDiv.innerText = err.detail || 'Invalid username or password.';
            errorDiv.classList.remove('hidden');
        }
    } catch (err) {
        console.error('Error during login:', err);
    }
});

// Modal close button event listeners
document.getElementById('btn-close-login').addEventListener('click', () => toggleModal('login', false));
document.getElementById('btn-close-register').addEventListener('click', () => toggleModal('register', false));

// --- Explore Details Widget Listeners ---
// Back button inside details view
document.getElementById('btn-details-back').addEventListener('click', () => {
    document.getElementById('explore-details-view').classList.add('hidden');
    document.getElementById('explore-home-view').classList.remove('hidden');
    exploreLayersGroup.clearLayers();
    document.querySelectorAll('#explore-segments-list .card, #explore-routes-list .card').forEach(c => c.classList.remove('selected'));
});

// Upvote click listener
document.getElementById('btn-upvote').addEventListener('click', async () => {
    if (!state.token) {
        alert('Please login/register to upvote.');
        return;
    }
    const type = state.detailsType;
    const id = state.detailsObject.id;
    try {
        const res = await fetch(`/${type}s/${id}/upvote`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${state.token}`
            }
        });
        if (res.ok) {
            const data = await res.json();
            document.getElementById('details-upvote-count').innerText = data.upvote_count;
            const btn = document.getElementById('btn-upvote');
            if (data.status === 'added') {
                btn.classList.add('liked');
                btn.querySelector('i').className = 'fa-solid fa-heart';
                state.detailsObject.has_upvoted = true;
            } else {
                btn.classList.remove('liked');
                btn.querySelector('i').className = 'fa-regular fa-heart';
                state.detailsObject.has_upvoted = false;
            }
            state.detailsObject.upvote_count = data.upvote_count;
            loadExploreData(); 
        }
    } catch (err) {
        console.error('Error toggling upvote:', err);
    }
});

// Comment form submission
document.getElementById('form-add-comment').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.token) return;
    
    const type = state.detailsType;
    const id = state.detailsObject.id;
    const contentText = document.getElementById('comment-content').value;
    
    try {
        const res = await fetch(`/${type}s/${id}/comments`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${state.token}`
            },
            body: JSON.stringify({ content: contentText })
        });
        
        if (res.ok) {
            document.getElementById('comment-content').value = '';
            loadComments(type, id);
        } else {
            alert('Failed to submit comment.');
        }
    } catch (err) {
        console.error('Error posting comment:', err);
    }
});

// --- Walk Simulator Navigation HUD Controller Logic ---
document.getElementById('btn-start-walk-sim').addEventListener('click', async () => {
    const type = state.detailsType;
    const obj = state.detailsObject;
    
    let allCoords = [];
    let timeline = [];

    if (type === 'segment') {
        allCoords = obj.checkpoints.map(cp => L.latLng(cp.lat, cp.lng));
        timeline = [{
            name: obj.name,
            desc: obj.description,
            tags: obj.tags,
            startIndex: 0,
            endIndex: allCoords.length - 1
        }];
    } else {
        try {
            const res = await fetch(`/routes/${obj.id}`);
            const detailedRoute = await res.json();
            const segPromises = detailedRoute.segments.map(s => fetch(`/segments/${s.id}`).then(r => r.json()));
            const segments = await Promise.all(segPromises);
            
            let currentIndex = 0;
            segments.forEach(seg => {
                const segCoords = seg.checkpoints.map(cp => L.latLng(cp.lat, cp.lng));
                allCoords.push(...segCoords);
                timeline.push({
                    name: seg.name,
                    desc: seg.description,
                    tags: seg.tags,
                    startIndex: currentIndex,
                    endIndex: currentIndex + segCoords.length - 1
                });
                currentIndex += segCoords.length;
            });
        } catch (err) {
            console.error('Error starting route navigation:', err);
            return;
        }
    }

    startVisualWalkHUD(allCoords, timeline);
});

function startVisualWalkHUD(coords, timeline) {
    if (coords.length === 0) return;

    state.simCoords = coords;
    state.simTimeline = timeline;
    state.simDistanceWalked = 0;
    state.simTotalDistance = getPathDistance(coords);
    state.simSpeed = 1;
    state.simActive = true;

    // Minimize sidebar and show HUD
    document.querySelector('.sidebar').style.transform = 'translateX(-110%)';
    document.getElementById('navigation-hud').classList.remove('hidden');

    document.querySelectorAll('.speed-multiplier-box button').forEach(b => b.classList.remove('active-speed'));
    document.querySelector('.speed-multiplier-box button[data-speed="1"]').classList.add('active-speed');
    
    setSimPlayPauseState(true);
    runWalkSimulation();
}

function runWalkSimulation() {
    if (state.simInterval) clearInterval(state.simInterval);

    const tickRateMs = 100; // 10 ticks per second
    state.simInterval = setInterval(() => {
        if (!state.simActive) return;

        const metersPerTick = (1.4 * state.simSpeed) * (tickRateMs / 1000);
        state.simDistanceWalked += metersPerTick;

        if (state.simDistanceWalked >= state.simTotalDistance) {
            state.simDistanceWalked = state.simTotalDistance;
            setSimPlayPauseState(false);
            clearInterval(state.simInterval);
            alert('Destination reached! Walk completed.');
        }

        const { latlng, index } = getPointAtDistance(state.simCoords, state.simDistanceWalked);

        if (state.simMarker) {
            state.simMarker.setLatLng(latlng);
        } else {
            state.simMarker = L.marker(latlng, {
                icon: L.divIcon({
                    className: 'location-dot-container',
                    html: '<div class="leaflet-location-dot-pulse"></div><div class="leaflet-location-dot"></div>',
                    iconSize: [26, 26],
                    iconAnchor: [13, 13]
                })
            }).addTo(map);
        }

        map.panTo(latlng);
        updateSimHUDUI(index);
    }, tickRateMs);
}

function updateSimHUDUI(index) {
    const distRemaining = Math.max(0, state.simTotalDistance - state.simDistanceWalked);
    const speed = 1.4 * state.simSpeed;
    const timeRemainingSeconds = speed > 0 ? distRemaining / speed : 0;
    
    const minutes = Math.floor(timeRemainingSeconds / 60);
    const seconds = Math.floor(timeRemainingSeconds % 60);

    document.getElementById('hud-stat-distance-left').innerText = Math.round(distRemaining) + ' m';
    document.getElementById('hud-stat-time-left').innerText = `${minutes}m ${seconds}s`;
    document.getElementById('hud-stat-speed').innerText = speed.toFixed(1) + ' m/s';
    
    const percent = (state.simDistanceWalked / state.simTotalDistance) * 100;
    document.getElementById('hud-progress-slider').value = percent;

    const activeSegment = state.simTimeline.find(entry => index >= entry.startIndex && index <= entry.endIndex) || state.simTimeline[0];
    if (activeSegment) {
        document.getElementById('hud-current-segment-name').innerText = activeSegment.name;
        document.getElementById('hud-current-segment-desc').innerText = activeSegment.desc || 'Walking along directions route...';
        
        const tagsContainer = document.getElementById('hud-current-tags');
        if (activeSegment.tags && activeSegment.tags.length > 0) {
            tagsContainer.innerHTML = activeSegment.tags.map(t => `<span class="tag">#${escapeHtml(t)}</span>`).join('');
        } else {
            tagsContainer.innerHTML = '';
        }

        // Voice guidance voice narration trigger
        if (typeof voiceGuidanceEnabled !== 'undefined' && voiceGuidanceEnabled && window.speechSynthesis) {
            if (state.lastSpokenSegmentName !== activeSegment.name) {
                window.speechSynthesis.cancel();
                const msg = new SpeechSynthesisUtterance(`Now entering: ${activeSegment.name}. ${activeSegment.desc || ''}`);
                msg.rate = 0.95;
                window.speechSynthesis.speak(msg);
                state.lastSpokenSegmentName = activeSegment.name;
            }
        }
    }
}

function setSimPlayPauseState(play) {
    state.simActive = play;
    const icon = document.getElementById('hud-play-icon');
    const txt = document.getElementById('hud-play-text');
    if (play) {
        icon.className = 'fa-solid fa-pause';
        txt.innerText = 'Pause';
    } else {
        icon.className = 'fa-solid fa-play';
        txt.innerText = 'Resume';
    }
}

function stopWalkSimulation() {
    if (state.simInterval) {
        clearInterval(state.simInterval);
        state.simInterval = null;
    }
    state.simActive = false;
    if (state.simMarker) {
        map.removeLayer(state.simMarker);
        state.simMarker = null;
    }
    if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
    }
    state.lastSpokenSegmentName = null;
    document.getElementById('navigation-hud').classList.add('hidden');
    document.querySelector('.sidebar').style.transform = ''; 
}

document.getElementById('btn-exit-hud').addEventListener('click', stopWalkSimulation);

document.getElementById('btn-hud-play-pause').addEventListener('click', () => {
    setSimPlayPauseState(!state.simActive);
});

document.querySelectorAll('.speed-multiplier-box button').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.speed-multiplier-box button').forEach(b => b.classList.remove('active-speed'));
        btn.classList.add('active-speed');
        state.simSpeed = parseInt(btn.getAttribute('data-speed'), 10);
    });
});

document.getElementById('hud-progress-slider').addEventListener('input', (e) => {
    const percent = parseFloat(e.target.value);
    state.simDistanceWalked = (percent / 100) * state.simTotalDistance;
    
    const { latlng, index } = getPointAtDistance(state.simCoords, state.simDistanceWalked);
    if (state.simMarker) state.simMarker.setLatLng(latlng);
    map.panTo(latlng);
    updateSimHUDUI(index);
});

// --- DIRECTIONS TAB: A-to-B Walk Routing geocoders & pickers ---
function initDirectionsMode() {
    clearDirectionsLayers();
}

function clearDirectionsLayers() {
    if (state.dirPolyline) { map.removeLayer(state.dirPolyline); state.dirPolyline = null; }
    if (state.dirStartMarker) { map.removeLayer(state.dirStartMarker); state.dirStartMarker = null; }
    if (state.dirEndMarker) { map.removeLayer(state.dirEndMarker); state.dirEndMarker = null; }
    state.dirStartLatLng = null;
    state.dirEndLatLng = null;
    state.dirPickingType = null;
    state.dirRouteCoords = [];
    
    document.getElementById('dir-start').value = '';
    document.getElementById('dir-end').value = '';
    document.getElementById('btn-pick-start').classList.remove('active-pick');
    document.getElementById('btn-pick-end').classList.remove('active-pick');
    document.getElementById('dir-results-view').classList.add('hidden');
}

// Geocoding addresses using OpenStreetMap Nominatim
async function geocodeAddress(query) {
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1`;
    try {
        const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
        const data = await res.json();
        if (data && data.length > 0) {
            return L.latLng(parseFloat(data[0].lat), parseFloat(data[0].lon));
        }
    } catch (err) {
        console.error('Geocoding search query failed:', err);
    }
    return null;
}

// Reverse Geocoding coordinates to full street addresses
async function reverseGeocode(lat, lng) {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=0`;
    try {
        const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
        const data = await res.json();
        return data.display_name || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    } catch (err) {
        console.error('Reverse geocoding coordinates failed:', err);
        return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    }
}

// Trigger Map-Click pickers
document.getElementById('btn-pick-start').addEventListener('click', () => {
    state.dirPickingType = 'start';
    document.getElementById('btn-pick-start').classList.add('active-pick');
    document.getElementById('btn-pick-end').classList.remove('active-pick');
});
document.getElementById('btn-pick-end').addEventListener('click', () => {
    state.dirPickingType = 'end';
    document.getElementById('btn-pick-end').classList.add('active-pick');
    document.getElementById('btn-pick-start').classList.remove('active-pick');
});

// A-to-B Directions Routing Trigger
async function findDirectionsRoute() {
    const startVal = document.getElementById('dir-start').value.trim();
    const endVal = document.getElementById('dir-end').value.trim();

    if (!startVal || !endVal) {
        alert("Please enter both starting point and destination.");
        return;
    }

    // Geocode start text if map pin wasn't used
    if (!state.dirStartLatLng) {
        document.getElementById('dir-start').value = "Locating start...";
        state.dirStartLatLng = await geocodeAddress(startVal);
        document.getElementById('dir-start').value = startVal;
    }
    // Geocode destination text if map pin wasn't used
    if (!state.dirEndLatLng) {
        document.getElementById('dir-end').value = "Locating destination...";
        state.dirEndLatLng = await geocodeAddress(endVal);
        document.getElementById('dir-end').value = endVal;
    }

    if (!state.dirStartLatLng || !state.dirEndLatLng) {
        alert("Coordinates could not be found for these locations. Try picking on the map directly.");
        return;
    }

    // Find route via OSRM
    const url = `https://router.project-osrm.org/route/v1/foot/${state.dirStartLatLng.lng},${state.dirStartLatLng.lat};${state.dirEndLatLng.lng},${state.dirEndLatLng.lat}?overview=full&geometries=geojson`;
    
    try {
        const res = await fetch(url);
        const data = await res.json();
        if (data.code === 'Ok' && data.routes && data.routes.length > 0) {
            const geojsonCoords = data.routes[0].geometry.coordinates;
            state.dirRouteCoords = geojsonCoords.map(([lng, lat]) => L.latLng(lat, lng));
            
            // Draw directions route line
            if (state.dirPolyline) map.removeLayer(state.dirPolyline);
            state.dirPolyline = L.polyline(state.dirRouteCoords, {
                color: '#10b981', // Emerald green
                weight: 6,
                opacity: 0.95
            }).addTo(map);

            map.fitBounds(state.dirPolyline.getBounds(), { padding: [50, 50] });

            // Display distance metrics
            const totalDistMetres = getPathDistance(state.dirRouteCoords);
            document.getElementById('dir-stat-distance').innerText = (totalDistMetres / 1000).toFixed(2) + ' km';
            document.getElementById('dir-stat-time').innerText = Math.round(totalDistMetres / 1.4 / 60) + ' mins';

            // Generate qualitative scorecard dynamically based on crowdsourced segments proximity
            calculateCustomRouteScorecard(state.dirRouteCoords);

            document.getElementById('dir-results-view').classList.remove('hidden');
        } else {
            alert('Could not find a walking route between those locations.');
        }
    } catch (err) {
        console.error('Error fetching Directions route:', err);
    }
}

document.getElementById('btn-find-directions').addEventListener('click', findDirectionsRoute);

// Start Sim on Custom Directions Route
document.getElementById('btn-start-dir-walk-sim').addEventListener('click', () => {
    if (state.dirRouteCoords.length === 0) return;
    
    const timeline = [{
        name: 'OSRM Snapped Walk Route',
        desc: 'Navigating customized walking path directions.',
        tags: ['directions', 'pedestrian'],
        startIndex: 0,
        endIndex: state.dirRouteCoords.length - 1
    }];

    startVisualWalkHUD(state.dirRouteCoords, timeline);
});

function calculateCustomRouteScorecard(routeCoords) {
    let matchedTags = new Set();
    
    state.segments.forEach(seg => {
        const segCoords = seg.checkpoints.map(cp => L.latLng(cp.lat, cp.lng));
        
        let close = false;
        // Sample 15 points along custom route for fast proximity distance checks
        const step = Math.max(1, Math.floor(routeCoords.length / 15));
        for (let i = 0; i < routeCoords.length; i += step) {
            for (let j = 0; j < segCoords.length; j++) {
                if (routeCoords[i].distanceTo(segCoords[j]) < 80) { // Proximity match within 80m
                    close = true;
                    break;
                }
            }
            if (close) break;
        }
        
        if (close) {
            seg.tags.forEach(t => matchedTags.add(t.toLowerCase()));
        }
    });
    
    if (matchedTags.size === 0) {
        matchedTags.add('welllit');
        matchedTags.add('paved');
    }
    
    const hasScenic = matchedTags.has('scenic') ? 100 : 0;
    const hasShade = (matchedTags.has('shaded') || matchedTags.has('park')) ? 100 : 40;
    const hasQuiet = matchedTags.has('quiet') ? 100 : 30;
    const hasSafety = (matchedTags.has('welllit') || matchedTags.has('safeatnight') || matchedTags.has('paved')) ? 100 : 70;
    
    document.getElementById('dir-score-val-scenic').innerText = `${hasScenic}%`;
    document.getElementById('dir-score-bar-scenic').style.width = `${hasScenic}%`;
    
    document.getElementById('dir-score-val-shade').innerText = `${hasShade}%`;
    document.getElementById('dir-score-bar-shade').style.width = `${hasShade}%`;
    
    document.getElementById('dir-score-val-quiet').innerText = `${hasQuiet}%`;
    document.getElementById('dir-score-bar-quiet').style.width = `${hasQuiet}%`;
    
    document.getElementById('dir-score-val-safety').innerText = `${hasSafety}%`;
    document.getElementById('dir-score-bar-safety').style.width = `${hasSafety}%`;
}

// --- Dynamic Map Click handler routing & draw hooks ---
map.on('click', async (e) => {
    if (state.activeTab === 'draw') {
        onMapDrawClick(e);
    } else if (state.activeTab === 'directions' && state.dirPickingType) {
        const type = state.dirPickingType;
        const latlng = e.latlng;
        
        if (type === 'start') {
            state.dirStartLatLng = latlng;
            document.getElementById('dir-start').value = "Loading address...";
            const addr = await reverseGeocode(latlng.lat, latlng.lng);
            document.getElementById('dir-start').value = addr;
            
            if (state.dirStartMarker) map.removeLayer(state.dirStartMarker);
            state.dirStartMarker = L.marker(latlng, { icon: createCustomMarker(false) }).addTo(map).bindPopup('Start Point');
        } else if (type === 'end') {
            state.dirEndLatLng = latlng;
            document.getElementById('dir-end').value = "Loading address...";
            const addr = await reverseGeocode(latlng.lat, latlng.lng);
            document.getElementById('dir-end').value = addr;
            
            if (state.dirEndMarker) map.removeLayer(state.dirEndMarker);
            state.dirEndMarker = L.marker(latlng, { icon: createCustomMarker(true) }).addTo(map).bindPopup('Destination');
        }
        
        state.dirPickingType = null;
        document.getElementById('btn-pick-start').classList.remove('active-pick');
        document.getElementById('btn-pick-end').classList.remove('active-pick');
        
        if (state.dirStartLatLng && state.dirEndLatLng) {
            findDirectionsRoute();
        }
    }
});

// --- Basemap Layer Switcher control logic ---
function setBasemap(style) {
    map.removeLayer(activeBasemap);
    activeBasemap = basemaps[style];
    activeBasemap.addTo(map);
    
    document.querySelectorAll('.basemap-switcher button').forEach(b => b.classList.remove('active-basemap'));
    document.getElementById(`basemap-${style}`).classList.add('active-basemap');
}

document.getElementById('basemap-streets').addEventListener('click', () => setBasemap('streets'));
document.getElementById('basemap-dark').addEventListener('click', () => setBasemap('dark'));
document.getElementById('basemap-satellite').addEventListener('click', () => setBasemap('satellite'));

// --- Mathematical Path Distance and Point Interpolations Utilities ---
function getLatLngDistance(p1, p2) {
    const R = 6371e3; // Earth radius in metres
    const phi1 = p1.lat * Math.PI/180;
    const phi2 = p2.lat * Math.PI/180;
    const deltaPhi = (p2.lat-p1.lat) * Math.PI/180;
    const deltaLambda = (p2.lng-p1.lng) * Math.PI/180;
    const a = Math.sin(deltaPhi/2) * Math.sin(deltaPhi/2) +
                Math.cos(phi1) * Math.cos(phi2) *
                Math.sin(deltaLambda/2) * Math.sin(deltaLambda/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c; 
}

function getPathDistance(coords) {
    let dist = 0;
    for (let i = 0; i < coords.length - 1; i++) {
        dist += getLatLngDistance(coords[i], coords[i+1]);
    }
    return dist;
}

function getPointAtDistance(coords, targetDist) {
    let accumulated = 0;
    for (let i = 0; i < coords.length - 1; i++) {
        const d = coords[i].distanceTo(coords[i+1]);
        if (accumulated + d >= targetDist) {
            const ratio = (targetDist - accumulated) / d;
            const lat = coords[i].lat + (coords[i+1].lat - coords[i].lat) * ratio;
            const lng = coords[i].lng + (coords[i+1].lng - coords[i].lng) * ratio;
            return { latlng: L.latLng(lat, lng), index: i };
        }
        accumulated += d;
    }
    return { latlng: coords[coords.length - 1], index: coords.length - 1 };
}

// --- Global Utilities ---
function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/&/g, "&amp;")
              .replace(/</g, "&lt;")
              .replace(/>/g, "&gt;")
              .replace(/"/g, "&quot;")
              .replace(/'/g, "&#039;");
}

function formatDate(isoStr) {
    if (!isoStr) return '';
    const date = new Date(isoStr);
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

// --- App Bootstrap ---
document.addEventListener('DOMContentLoaded', () => {
    fetchUserInfo();
    loadExploreData();
});

// --- Fluid Demonstration Enhancements ---
let voiceGuidanceEnabled = true;
let isTilted = false;

// 3D Perspective Tilt Control
document.getElementById('basemap-tilt').addEventListener('click', () => {
    isTilted = !isTilted;
    const container = document.querySelector('.app-container');
    const btn = document.getElementById('basemap-tilt');
    if (isTilted) {
        container.classList.add('map-tilted');
        btn.classList.add('active-basemap');
    } else {
        container.classList.remove('map-tilted');
        btn.classList.remove('active-basemap');
    }
});

// Voice Guidance Toggle
document.getElementById('btn-hud-voice').addEventListener('click', () => {
    voiceGuidanceEnabled = !voiceGuidanceEnabled;
    const btn = document.getElementById('btn-hud-voice');
    if (voiceGuidanceEnabled) {
        btn.innerHTML = '<i class="fa-solid fa-volume-high"></i> Voice: On';
        btn.classList.remove('btn-secondary');
        btn.classList.add('btn-primary');
    } else {
        btn.innerHTML = '<i class="fa-solid fa-volume-xmark"></i> Voice: Off';
        btn.classList.remove('btn-primary');
        btn.classList.add('btn-secondary');
        if (window.speechSynthesis) {
            window.speechSynthesis.cancel();
        }
    }
});

// Ambient Weather Simulator Options
document.querySelectorAll('.weather-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.weather-btn').forEach(b => b.classList.remove('active-weather'));
        btn.classList.add('active-weather');
        
        const weather = btn.getAttribute('data-weather');
        const overlay = document.getElementById('weather-overlay');
        overlay.className = `weather-${weather}`;
    });
});
