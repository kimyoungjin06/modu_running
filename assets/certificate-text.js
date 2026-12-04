const maxSourceSide = 1800;

function luminance(red, green, blue) {
    return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

function bindAreaAction(button, action) {
    let origin = null;
    button.addEventListener("touchstart", event => {
        origin = event.touches.length === 1 ? event.changedTouches[0] : null;
    }, { passive: true });
    button.addEventListener("touchcancel", () => { origin = null; });
    button.addEventListener("touchend", event => {
        const start = origin;
        const end = event.changedTouches[0];
        origin = null;
        if (button.disabled || !start || !end || event.touches.length || end.identifier !== start.identifier) return;
        if (Math.hypot(end.clientX - start.clientX, end.clientY - start.clientY) > 8) return;
        // Complete the tap directly after a crop gesture, which can suppress the browser's synthetic click.
        event.preventDefault();
        action();
    }, { passive: false });
    button.addEventListener("click", action);
}

export function createCertificateText(onChange) {
    const options = document.getElementById("extract-options");
    const source = document.getElementById("extract-source");
    const frame = document.getElementById("certificate-crop-frame");
    const selection = document.getElementById("extract-selection");
    const reset = document.getElementById("extract-reset");
    const tone = document.getElementById("extract-tone");
    const color = document.getElementById("extract-color");
    const cutoff = document.getElementById("extract-cutoff");
    const status = document.getElementById("extract-status");
    const sourcePicker = document.getElementById("extract-region");
    const previewPicker = document.getElementById("preview-region");
    const addRegion = document.getElementById("extract-add");
    const removeRegion = document.getElementById("extract-remove");
    const ranges = ["left", "top", "right", "bottom"].map(edge => document.getElementById(`extract-${edge}`));
    const sourceContext = source.getContext("2d", { willReadFrequently: true });
    let regions = [];
    let active = null;
    let nextRegion = 1;
    let initialTone = "dark";
    let drag = null;
    let nextFrame = 0;

    function newRegion(selected) {
        const image = document.createElement("canvas");
        image.width = image.height = 0;
        return {
            id: nextRegion++, image, selected, revision: 0,
            area: [0, 0, 100, 100], tone: initialTone, color: "white", cutoff: 50,
            placement: { x: 50, y: regions.length ? 14 : 92, size: 78 },
        };
    }

    function updatePickers() {
        for (const picker of [sourcePicker, previewPicker]) {
            picker.replaceChildren(...regions.map(region => new Option(`영역 ${region.id}`, region.id)));
        }
    }

    function updateControls(region) {
        sourcePicker.value = previewPicker.value = region.id;
        region.area.forEach((value, index) => { ranges[index].value = value; });
        tone.value = region.tone;
        color.value = region.color;
        cutoff.value = region.cutoff;
        cutoff.disabled = region.tone === "transparent";
        selection.hidden = !region.selected;
        previewArea(region.area);
        addRegion.disabled = !region.image.width;
        removeRegion.disabled = regions.length === 1 && !region.selected;
        status.textContent = region.selected
            ? (region.image.width ? "" : "이 영역에서 글자가 보이지 않습니다. 글자 밝기나 제거 강도를 바꿔 주세요.")
            : "원본에서 새 글자 영역을 선택하세요.";
    }

    function selectRegion(region) {
        if (!region) return;
        flush();
        active = region;
        updateControls(region);
        onChange();
    }

    function readArea() {
        return ranges.map(range => range.valueAsNumber);
    }

    function previewArea([left, top, right, bottom]) {
        Object.assign(selection.style, {
            left: `${left}%`, top: `${top}%`, width: `${right - left}%`, height: `${bottom - top}%`,
        });
    }

    function extract() {
        nextFrame = 0;
        if (!active) return;

        const region = active;
        region.area = readArea();
        region.tone = tone.value;
        region.color = color.value;
        region.cutoff = cutoff.valueAsNumber;
        cutoff.disabled = region.tone === "transparent";
        if (!region.selected) return;

        const [left, top, right, bottom] = region.area;
        const x = Math.floor(source.width * left / 100);
        const y = Math.floor(source.height * top / 100);
        const width = Math.ceil(source.width * right / 100) - x;
        const height = Math.ceil(source.height * bottom / 100) - y;
        const pixels = sourceContext.getImageData(x, y, width, height);
        const data = pixels.data;
        const preserveAlpha = region.tone === "transparent";
        const darkInk = region.tone === "dark";
        const boundary = region.cutoff * 255 / 100;
        const outputColor = region.color === "black" ? 0 : 255;
        let minX = width;
        let minY = height;
        let maxX = -1;
        let maxY = -1;

        for (let row = 0; row < height; row++) {
            for (let column = 0; column < width; column++) {
                const index = (row * width + column) * 4;
                const brightness = luminance(data[index], data[index + 1], data[index + 2]);
                const strength = darkInk ? 255 - brightness : brightness;
                // Keep a soft edge on each stroke so scaling preserves the shape of the glyph.
                const opacity = preserveAlpha ? 1 : Math.min(1, Math.max(0, (strength - boundary) / 40));
                const alpha = Math.round(data[index + 3] * opacity);
                data[index] = data[index + 1] = data[index + 2] = outputColor;
                data[index + 3] = alpha;
                if (alpha) {
                    minX = Math.min(minX, column);
                    minY = Math.min(minY, row);
                    maxX = Math.max(maxX, column);
                    maxY = Math.max(maxY, row);
                }
            }
        }

        region.image.width = maxX < 0 ? 0 : maxX - minX + 1;
        region.image.height = maxY < 0 ? 0 : maxY - minY + 1;
        if (region.image.width) region.image.getContext("2d").putImageData(pixels, -minX, -minY);
        region.revision++;
        updateControls(region);
        onChange();
    }

    function scheduleExtraction() {
        if (!nextFrame) nextFrame = requestAnimationFrame(extract);
    }

    function writeArea(area) {
        active.selected = true;
        selection.hidden = false;
        area.forEach((value, index) => { ranges[index].value = value; });
        previewArea(readArea());
        scheduleExtraction();
    }

    function getPoint(event) {
        const rect = source.getBoundingClientRect();
        return [
            Math.round(Math.max(0, Math.min(100, (event.clientX - rect.left) * 100 / rect.width))),
            Math.round(Math.max(0, Math.min(100, (event.clientY - rect.top) * 100 / rect.height))),
        ];
    }

    function areaBetween(start, end) {
        return [Math.min(start[0], end[0]), Math.min(start[1], end[1]), Math.max(start[0], end[0]), Math.max(start[1], end[1])];
    }

    source.addEventListener("pointerdown", event => {
        if (!event.isPrimary || event.button !== 0) return;
        drag = { id: event.pointerId, start: getPoint(event) };
        source.setPointerCapture(event.pointerId);
    });
    source.addEventListener("pointermove", event => {
        if (drag?.id !== event.pointerId) return;
        selection.hidden = false;
        previewArea(areaBetween(drag.start, getPoint(event)));
    });
    source.addEventListener("pointerup", event => {
        if (drag?.id !== event.pointerId) return;
        const area = areaBetween(drag.start, getPoint(event));
        if (area[2] > area[0] && area[3] > area[1]) writeArea(area);
    });
    source.addEventListener("lostpointercapture", () => {
        drag = null;
        selection.hidden = !active?.selected;
        previewArea(readArea());
    });

    reset.addEventListener("click", () => writeArea([0, 0, 100, 100]));
    ranges.forEach((range, index) => {
        range.addEventListener("input", () => {
            const opposite = ranges[(index + 2) % ranges.length].valueAsNumber;
            range.value = index < 2 ? Math.min(range.valueAsNumber, opposite - 1) : Math.max(range.valueAsNumber, opposite + 1);
            writeArea(readArea());
        });
    });
    [tone, color, cutoff].forEach(input => input.addEventListener("input", scheduleExtraction));
    [sourcePicker, previewPicker].forEach(picker => picker.addEventListener("change", () => {
        selectRegion(regions.find(region => region.id === Number(picker.value)));
    }));
    bindAreaAction(addRegion, () => {
        const region = newRegion(false);
        regions.push(region);
        updatePickers();
        selectRegion(region);
        sourcePicker.focus();
    });
    bindAreaAction(removeRegion, () => {
        flush();
        const index = regions.indexOf(active);
        active.image.width = active.image.height = 0;
        regions.splice(index, 1);
        if (!regions.length) regions.push(newRegion(false));
        updatePickers();
        selectRegion(regions[Math.min(index, regions.length - 1)]);
        sourcePicker.focus();
    });

    function detectTone() {
        const edgeBrightness = [];
        for (const y of [0.04, 0.27, 0.5, 0.73, 0.96]) {
            for (const x of [0.04, 0.96]) {
                const [red, green, blue, alpha] = sourceContext.getImageData(Math.floor(source.width * x), Math.floor(source.height * y), 1, 1).data;
                if (alpha >= 128) edgeBrightness.push(luminance(red, green, blue));
            }
        }
        if (edgeBrightness.length < 5) return "transparent";
        edgeBrightness.sort((left, right) => left - right);
        return edgeBrightness[Math.floor(edgeBrightness.length / 2)] < 128 ? "light" : "dark";
    }

    function setImage(image) {
        if (nextFrame) cancelAnimationFrame(nextFrame);
        nextFrame = 0;
        options.hidden = !image;
        for (const region of regions) region.image.width = region.image.height = 0;
        regions = [];
        active = null;
        nextRegion = 1;
        status.textContent = "";
        if (!image) {
            source.width = source.height = 0;
            updatePickers();
            return;
        }

        const scale = Math.min(1, maxSourceSide / Math.max(image.naturalWidth, image.naturalHeight));
        source.width = Math.max(1, Math.round(image.naturalWidth * scale));
        source.height = Math.max(1, Math.round(image.naturalHeight * scale));
        frame.style.setProperty("--image-ratio", source.width / source.height);
        sourceContext.drawImage(image, 0, 0, source.width, source.height);
        initialTone = detectTone();
        active = newRegion(true);
        regions.push(active);
        updatePickers();
        updateControls(active);
        scheduleExtraction();
    }

    function flush() {
        if (!nextFrame) return;
        cancelAnimationFrame(nextFrame);
        extract();
    }

    return { get regions() { return regions; }, get active() { return active; }, setImage, flush };
}
