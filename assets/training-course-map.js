const gpxExtensions = "https://kimyoungjin06.github.io/modu_running/gpx/1";
const leafletDist = "https://unpkg.com/leaflet@1.9.4/dist/";

async function loadLeaflet() {
    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = `${leafletDist}leaflet.css`;
    stylesheet.integrity = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
    stylesheet.crossOrigin = "anonymous";
    const script = document.createElement("script");
    script.src = `${leafletDist}leaflet.js`;
    script.integrity = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";
    script.crossOrigin = "anonymous";

    await Promise.all([stylesheet, script].map(element => new Promise((resolve, reject) => {
        element.addEventListener("load", resolve, { once: true });
        element.addEventListener("error", reject, { once: true });
        document.head.append(element);
    })));
    return window.L;
}

async function readCourse(url) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error("GPX download failed");
    }
    const gpx = new DOMParser().parseFromString(await response.text(), "application/xml");
    const readPoint = point => [Number(point.getAttribute("lat")), Number(point.getAttribute("lon"))];
    const readExtension = (point, field) => point.getElementsByTagNameNS(gpxExtensions, field)[0]?.textContent;
    const points = Array.from(gpx.getElementsByTagNameNS("*", "trkpt"), readPoint);
    if (points.length < 2 || points.some(point => !point.every(Number.isFinite))) {
        throw new Error("GPX contains no valid track");
    }
    const landmarks = Array.from(gpx.getElementsByTagNameNS("*", "wpt"), point => ({
        coordinates: readPoint(point),
        name: point.getElementsByTagNameNS("*", "name")[0]?.textContent,
        description: point.getElementsByTagNameNS("*", "desc")[0]?.textContent,
        kind: readExtension(point, "kind"),
        banana: readExtension(point, "banana") === "true",
        km: Number(readExtension(point, "courseKm")),
        trackPosition: Number(readExtension(point, "trackPosition"))
    })).filter(point => point.name && point.coordinates.every(Number.isFinite));
    return { points, landmarks };
}

function buildCourseLocator(map, points, landmarks, total) {
    const distances = [0];
    for (let index = 1; index < points.length; index++) {
        distances.push(distances[index - 1] + map.distance(points[index - 1], points[index]));
    }

    // Fractional track indexes identify the intended pass on the out-and-back roads.
    const anchors = [{ km: 0, meters: 0, coordinates: points[0] }];
    const measuredLandmarks = landmarks.filter(point => Number.isFinite(point.km));
    for (const point of measuredLandmarks.sort((left, right) => left.km - right.km)) {
        const { km, trackPosition, coordinates } = point;
        if (!(km > 0 && km < total && trackPosition > 0 && trackPosition < points.length - 1)) {
            continue;
        }
        const index = Math.floor(trackPosition);
        const meters = distances[index] + (trackPosition - index) * (distances[index + 1] - distances[index]);
        if (km > anchors.at(-1).km && meters > anchors.at(-1).meters) {
            anchors.push({ km, meters, coordinates });
        }
    }
    anchors.push({ km: total, meters: distances.at(-1), coordinates: points.at(-1) });

    return km => {
        const nextAnchor = anchors.findIndex(anchor => anchor.km >= km);
        const right = anchors[nextAnchor];
        if (nextAnchor <= 0 || right.km === km) {
            return (right ?? anchors.at(-1)).coordinates;
        }
        const left = anchors[nextAnchor - 1];
        const meters = left.meters + (km - left.km) / (right.km - left.km) * (right.meters - left.meters);
        const index = distances.findIndex(distance => distance >= meters);
        const fraction = (meters - distances[index - 1]) / (distances[index] - distances[index - 1]);
        return points[index - 1].map((coordinate, axis) => coordinate + (points[index][axis] - coordinate) * fraction);
    };
}

function bindMarkerKeyboard(marker, activate) {
    marker.on("keydown", ({ originalEvent }) => {
        if (originalEvent.key === "Enter" || originalEvent.key === " ") {
            originalEvent.preventDefault();
            activate();
        }
    });
}

function elevationAt(profile, km) {
    const index = profile.findIndex(([distance]) => distance >= km);
    if (index < 0) {
        return profile.at(-1)[1];
    }
    if (index === 0) {
        return profile[0][1];
    }
    const [left, low] = profile[index - 1];
    const [right, high] = profile[index];
    return low + (km - left) / (right - left) * (high - low);
}

function drawElevation(canvas, profile, km) {
    const { width, height } = canvas.getBoundingClientRect();
    const pixelRatio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    const context = canvas.getContext("2d");
    context.scale(pixelRatio, pixelRatio);

    const total = profile.at(-1)[0];
    const bottom = height - 23;
    const min = Math.floor(Math.min(...profile.map(([, elevation]) => elevation)) / 20) * 20;
    const max = Math.ceil(Math.max(...profile.map(([, elevation]) => elevation)) / 20) * 20;
    const x = distance => 30 + distance / total * (width - 52);
    const y = elevation => bottom - (elevation - min) / (max - min) * (bottom - 12);
    context.font = "11px sans-serif";
    context.fillStyle = "#b9bdc7";
    context.strokeStyle = "#3b424e";

    for (let level = min; level <= max; level += 20) {
        const lineY = y(level);
        context.fillText(`${level}m`, 0, lineY + 4);
        context.beginPath();
        context.moveTo(x(0), lineY);
        context.lineTo(x(total), lineY);
        context.stroke();
    }
    context.textAlign = "center";
    for (const distance of [0, 10, 20, 30, total]) {
        context.fillText(`${Number(distance.toFixed(1))}km`, x(distance), bottom + 17);
    }

    const line = new Path2D();
    line.moveTo(x(0), y(profile[0][1]));
    for (const [distance, elevation] of profile) {
        line.lineTo(x(distance), y(elevation));
    }
    const area = new Path2D(line);
    area.lineTo(x(total), bottom);
    area.lineTo(x(0), bottom);
    area.closePath();
    const fill = context.createLinearGradient(0, 8, 0, bottom);
    fill.addColorStop(0, "#ffd25366");
    fill.addColorStop(1, "#ffd25308");
    context.fillStyle = fill;
    context.fill(area);
    context.strokeStyle = "#ffd253";
    context.lineWidth = 1.75;
    context.stroke(line);

    context.beginPath();
    context.setLineDash([3, 3]);
    context.strokeStyle = "#f4f0e3a0";
    context.moveTo(x(km), 12);
    context.lineTo(x(km), bottom);
    context.stroke();
    context.setLineDash([]);
    context.beginPath();
    context.arc(x(km), y(elevationAt(profile, km)), 4.5, 0, Math.PI * 2);
    context.fillStyle = "#fff4c6";
    context.fill();
}

export async function mountCourseMap(container, { gpx, profile, distance = profile?.at(-1)[0] }) {
    const chart = container.querySelector("[data-course-elevation]");
    const canvas = chart.querySelector("canvas");
    const slider = chart.querySelector("input");
    const output = chart.querySelector("output");
    const status = container.querySelector("[data-map-status]");
    const redraw = () => {
        const km = slider.valueAsNumber;
        output.textContent = `${Number(km.toFixed(2))} km`;
        if (canvas) {
            output.textContent += ` · 약 ${Math.round(elevationAt(profile, km))} m`;
            drawElevation(canvas, profile, km);
        }
        slider.setAttribute("aria-valuetext", output.textContent);
    };
    chart.hidden = false;
    slider.addEventListener("input", redraw);
    if (canvas) new ResizeObserver(redraw).observe(canvas);
    redraw();

    const [L, { points, landmarks }] = await Promise.all([loadLeaflet(), readCourse(gpx)]);
    const mapView = container.querySelector("[data-map-view]");
    const touchMap = L.Browser.touch && matchMedia("(pointer: coarse)").matches;
    const map = L.map(mapView, {
        scrollWheelZoom: false,
        dragging: !touchMap,
        fadeAnimation: false,
        zoomSnap: 0.25
    });
    map.attributionControl.setPrefix(false);
    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
    const track = L.featureGroup([
        L.polyline(points, { color: "#202631", weight: 8, interactive: false }),
        L.polyline(points, { color: "#ffc93d", weight: 4.5, interactive: false })
    ]).addTo(map);
    const fitTrack = () => map.fitBounds(track.getBounds(), {
        paddingTopLeft: touchMap ? [44, 32] : [24, 24],
        paddingBottomRight: touchMap ? [22, 42] : [24, 24],
        animate: false
    });
    const updateMarkerDensity = () => mapView.classList.toggle("course-map-overview", map.getZoom() < 13);
    map.on("zoomend", updateMarkerDensity);
    fitTrack();
    updateMarkerDensity();
    status.hidden = true;
    tiles.on("tileerror", () => {
        status.textContent = canvas
            ? "배경 지도를 불러오지 못했습니다. 코스 선과 고도는 계속 볼 수 있습니다."
            : "배경 지도를 불러오지 못했습니다. 코스 선은 계속 볼 수 있습니다.";
        status.hidden = false;
    });
    tiles.on("load", () => {
        if (container.querySelector(".leaflet-tile-loaded")) {
            status.hidden = true;
        }
    });

    const reset = container.querySelector("[data-map-reset]");
    let selectedMarker;
    let selectedButton;
    const clearSelection = () => {
        selectedMarker?.closeTooltip();
        selectedButton?.setAttribute("aria-pressed", "false");
        selectedMarker = undefined;
        selectedButton = undefined;
    };
    reset.hidden = false;
    reset.addEventListener("click", () => {
        clearSelection();
        map.closePopup();
        fitTrack();
    });
    if (touchMap) {
        const pan = container.querySelector("[data-map-pan]");
        pan.hidden = false;
        pan.addEventListener("click", () => {
            if (map.dragging.enabled()) map.dragging.disable();
            else map.dragging.enable();
            pan.setAttribute("aria-pressed", String(map.dragging.enabled()));
        });
    }

    const cursor = L.circleMarker(points[0], { radius: 6, color: "#17202c", weight: 2, fillColor: "#fff4c6", fillOpacity: 1, interactive: false }).addTo(map);
    const locate = buildCourseLocator(map, points, landmarks, distance);
    const moveCursor = () => {
        const position = locate(slider.valueAsNumber);
        cursor.setLatLng(position);
        if (!map.getBounds().contains(position)) {
            map.panTo(position, { animate: false });
        }
    };
    const selectDistance = km => {
        slider.value = km;
        redraw();
        moveCursor();
    };
    slider.addEventListener("input", () => {
        clearSelection();
        map.closePopup();
        moveCursor();
    });

    const buttons = chart.querySelector("[data-course-landmarks]");
    const restroomList = container.querySelector("[data-course-restrooms]");
    const restroomButtons = restroomList.querySelector("[data-course-restroom-buttons]");
    const facilities = { water: L.layerGroup().addTo(map), restroom: L.layerGroup().addTo(map) };
    const layerControls = container.querySelector("[data-course-layers]");
    const bananaKey = layerControls.querySelector("[data-course-bananas]");
    const bananaDistances = landmarks.filter(point => point.banana).map(point => point.km);
    if (bananaDistances.length) {
        bananaKey.querySelector("[data-banana-distance]").textContent = `바나나 ${bananaDistances.join("·")}km`;
        bananaKey.hidden = false;
    }
    const setFacilityVisibility = (kind, visible) => {
        const layer = facilities[kind];
        if (visible) layer.addTo(map);
        else map.removeLayer(layer);
        layerControls.querySelector(`[data-course-layer="${kind}"]`).setAttribute("aria-pressed", String(visible));
        if (kind === "water" && bananaDistances.length) {
            bananaKey.hidden = !visible;
        }
    };
    let turn = 0;
    for (const point of landmarks) {
        const facility = facilities[point.kind];
        const symbol = document.createElement("span");
        if (point.kind === "turn") {
            turn += 1;
        }
        const labels = { start: "S", finish: "F", landmark: "◆", turn, hill: "▲", water: point.km, restroom: "WC" };
        symbol.textContent = labels[point.kind];
        symbol.setAttribute("aria-hidden", "true");
        if (point.banana) {
            const badge = document.createElement("span");
            badge.className = "course-banana-marker";
            badge.textContent = "🍌";
            symbol.append(badge);
        }
        const marker = L.marker(point.coordinates, {
            title: point.name,
            alt: point.name,
            zIndexOffset: facility ? (point.kind === "restroom" ? 100 : 0) : 200,
            icon: L.divIcon({
                className: `course-map-pin course-map-pin--${point.kind}${point.banana ? " course-map-pin--banana" : ""}`,
                html: symbol,
                iconSize: [23, 23],
                iconAnchor: [11.5, 11.5]
            })
        }).addTo(facility || map);
        if (facility) {
            const content = document.createElement("div");
            const title = document.createElement("strong");
            title.textContent = point.name;
            const description = document.createElement("p");
            description.textContent = point.description;
            content.append(title, description);
            marker.bindPopup(content, { minWidth: 145, maxWidth: 205 });
            bindMarkerKeyboard(marker, () => marker.openPopup());
            if (Number.isFinite(point.km)) {
                marker.on("popupopen", () => {
                    clearSelection();
                    selectDistance(point.km);
                });
            }
            if (point.kind === "restroom") {
                const button = document.createElement("button");
                button.type = "button";
                button.textContent = point.name;
                button.addEventListener("click", () => {
                    setFacilityVisibility("restroom", true);
                    clearSelection();
                    mapView.scrollIntoView({ behavior: "instant", block: "start" });
                    map.setView(point.coordinates, Math.max(map.getZoom(), 16), { animate: false });
                    marker.openPopup();
                    marker.getElement().focus({ preventScroll: true });
                });
                restroomButtons.append(button);
            }
            continue;
        }

        const tooltip = document.createElement("span");
        tooltip.textContent = point.name;
        marker.bindTooltip(tooltip, { direction: "top", offset: [0, -9] });
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = point.name;
        button.setAttribute("aria-pressed", "false");
        const select = () => {
            clearSelection();
            map.closePopup();
            selectedMarker = marker;
            selectedButton = button;
            button.setAttribute("aria-pressed", "true");
            selectDistance(point.km);
            marker.openTooltip();
        };
        marker.on("click", select);
        bindMarkerKeyboard(marker, select);
        button.addEventListener("click", () => {
            select();
            map.panTo(point.coordinates, { animate: false });
        });
        buttons.append(button);
    }

    for (const control of layerControls.querySelectorAll("button")) {
        const kind = control.dataset.courseLayer;
        const layer = facilities[kind];
        const count = layer.getLayers().length;
        control.hidden = !count;
        control.querySelector("span").textContent = count;
        control.addEventListener("click", () => setFacilityVisibility(kind, !map.hasLayer(layer)));
    }
    layerControls.hidden = false;
    restroomList.hidden = !restroomButtons.children.length;
}
