import { bindTapAction, clamp } from "./certificate-gestures.js";

const maxSourceSide = 1800;

function luminance(red, green, blue) {
    return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

function detectTone(context) {
    const { width, height } = context.canvas;
    const edgeBrightness = [];
    for (const y of [0.04, 0.27, 0.5, 0.73, 0.96]) {
        for (const x of [0.04, 0.96]) {
            const [red, green, blue, alpha] = context.getImageData(Math.floor(width * x), Math.floor(height * y), 1, 1).data;
            if (alpha >= 128) edgeBrightness.push(luminance(red, green, blue));
        }
    }
    if (edgeBrightness.length < 5) return "transparent";
    edgeBrightness.sort((left, right) => left - right);
    return edgeBrightness[Math.floor(edgeBrightness.length / 2)] < 128 ? "light" : "dark";
}

export function createCertificateText(onChange) {
    const options = document.getElementById("extract-options");
    const source = document.getElementById("extract-source");
    const frame = document.getElementById("certificate-crop-frame");
    const selection = document.getElementById("extract-selection");
    const settings = document.getElementById("extract-settings");
    const reset = document.getElementById("extract-reset");
    const tone = document.getElementById("extract-tone");
    const color = document.getElementById("extract-color");
    const cutoff = document.getElementById("extract-cutoff");
    const status = document.getElementById("extract-status");
    const sourcePicker = document.getElementById("extract-region");
    const previewPicker = document.getElementById("preview-region");
    const sourceChoose = document.getElementById("source-choose");
    const sourceName = document.getElementById("source-name");
    const pickers = [sourcePicker, previewPicker];
    const addRegion = document.getElementById("extract-add");
    const removeRegion = document.getElementById("extract-remove");
    const ranges = ["left", "top", "right", "bottom"].map(edge => document.getElementById(`extract-${edge}`));
    const sourceContext = source.getContext("2d");
    let regions = [];
    let active = null;
    let nextRegion = 1;
    let visibleSource = null;
    let drag = null;
    let nextFrame = 0;

    function newRegion(original, selected) {
        const image = document.createElement("canvas");
        image.width = image.height = 0;
        return {
            id: nextRegion++, image, original, selected, revision: 0,
            area: selected ? [0, 0, 100, 100] : [20, 20, 80, 80], tone: original.tone, color: "white", cutoff: 50,
            placement: { x: 50, y: regions.length ? 14 : 92, size: 78 },
        };
    }

    function updatePickers() {
        for (const picker of pickers) {
            picker.replaceChildren(...regions.map(region => {
                const button = document.createElement("button");
                button.type = "button";
                button.className = "certificate-tool-button";
                button.textContent = `영역 ${region.id}`;
                button.dataset.region = region.id;
                bindTapAction(button, () => selectRegion(region));
                return button;
            }));
        }
    }

    function revealActiveRegion() {
        for (const picker of pickers) {
            const button = picker.querySelector('[aria-pressed="true"]');
            if (!button || !picker.clientWidth) continue;
            const strip = picker.getBoundingClientRect();
            const item = button.getBoundingClientRect();
            if (item.left < strip.left) picker.scrollLeft += item.left - strip.left;
            else if (item.right > strip.right) picker.scrollLeft += item.right - strip.right;
        }
    }

    function updateControls(region) {
        for (const picker of pickers) {
            for (const button of picker.children) {
                button.setAttribute("aria-pressed", String(Number(button.dataset.region) === region.id));
            }
        }
        region.area.forEach((value, index) => { ranges[index].value = value; });
        tone.value = region.tone;
        color.value = region.color;
        cutoff.value = region.cutoff;
        cutoff.disabled = region.tone === "transparent";
        selection.hidden = false;
        previewArea(region.area);
        addRegion.disabled = !region.selected;
        removeRegion.disabled = regions.length === 1 && !region.selected;
        status.textContent = region.selected
            ? (region.image.width ? "" : "이 영역에서 글자가 보이지 않습니다. 글자 밝기나 제거 강도를 바꿔 주세요.")
            : "사각형을 옮기거나 모서리를 끌어 자를 영역을 맞추세요.";
    }

    function selectRegion(region) {
        if (region === active) return;
        flush();
        active = region;
        drag = null;
        showSource(region.original);
        updateControls(region);
        onChange();
        revealActiveRegion();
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
        extractRegion(region);
        updateControls(region);
        onChange();
    }

    function extractRegion(region) {
        const { context } = region.original;
        const { width: sourceWidth, height: sourceHeight } = context.canvas;
        const [left, top, right, bottom] = region.area;
        const x = Math.floor(sourceWidth * left / 100);
        const y = Math.floor(sourceHeight * top / 100);
        const width = Math.ceil(sourceWidth * right / 100) - x;
        const height = Math.ceil(sourceHeight * bottom / 100) - y;
        const pixels = context.getImageData(x, y, width, height);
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

    function adjustedArea(event) {
        const [left, top, right, bottom] = drag.area;
        const dx = Math.round((event.clientX - drag.x) * 100 / drag.width);
        const dy = Math.round((event.clientY - drag.y) * 100 / drag.height);
        const { edge } = drag;
        if (!edge) {
            const offsetX = clamp(dx, -left, 100 - right);
            const offsetY = clamp(dy, -top, 100 - bottom);
            return [left + offsetX, top + offsetY, right + offsetX, bottom + offsetY];
        }
        return [
            edge.includes("w") ? clamp(left + dx, 0, right - 1) : left,
            edge.includes("n") ? clamp(top + dy, 0, bottom - 1) : top,
            edge.includes("e") ? clamp(right + dx, left + 1, 100) : right,
            edge.includes("s") ? clamp(bottom + dy, top + 1, 100) : bottom,
        ];
    }

    selection.addEventListener("pointerdown", event => {
        if (!active || drag || !event.isPrimary || event.button !== 0) return;
        const { width, height } = source.getBoundingClientRect();
        drag = {
            region: active, id: event.pointerId, area: readArea(),
            edge: event.target.dataset.cropEdge, x: event.clientX, y: event.clientY, width, height,
        };
        selection.setPointerCapture(event.pointerId);
    });
    selection.addEventListener("pointermove", event => {
        if (drag?.id === event.pointerId && drag.region === active) previewArea(adjustedArea(event));
    });
    selection.addEventListener("pointerup", event => {
        if (drag?.id !== event.pointerId) return;
        if (drag.region === active) {
            const area = adjustedArea(event);
            if (!active.selected || area.some((value, index) => value !== drag.area[index])) writeArea(area);
        }
        drag = null;
    });
    selection.addEventListener("lostpointercapture", event => {
        if (drag?.id !== event.pointerId) return;
        drag = null;
        if (active) previewArea(readArea());
    });

    bindTapAction(reset, () => writeArea([0, 0, 100, 100]));
    bindTapAction(settings.querySelector("summary"), () => { settings.open = !settings.open; });
    ranges.forEach((range, index) => {
        range.addEventListener("input", () => {
            const opposite = ranges[(index + 2) % ranges.length].valueAsNumber;
            range.value = index < 2 ? Math.min(range.valueAsNumber, opposite - 1) : Math.max(range.valueAsNumber, opposite + 1);
            writeArea(readArea());
        });
    });
    [tone, color, cutoff].forEach(input => input.addEventListener("input", scheduleExtraction));
    bindTapAction(addRegion, () => {
        const region = newRegion(active.original, false);
        regions.push(region);
        updatePickers();
        selectRegion(region);
        sourcePicker.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    });
    bindTapAction(removeRegion, () => {
        flush();
        const index = regions.indexOf(active);
        active.image.width = active.image.height = 0;
        regions.splice(index, 1);
        if (!regions.length) regions.push(newRegion(active.original, false));
        updatePickers();
        selectRegion(regions[Math.min(index, regions.length - 1)]);
        sourcePicker.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    });

    function showSource(original) {
        if (original === visibleSource) return;
        visibleSource = original;
        if (sourceChoose) sourceChoose.textContent = original ? "원본 바꾸기" : "기존 기록증 선택";
        if (sourceName) {
            sourceName.textContent = original?.name ?? "";
            sourceName.hidden = !sourceName.textContent;
        }
        source.width = original?.context.canvas.width ?? 0;
        source.height = original?.context.canvas.height ?? 0;
        if (!original) return;
        frame.style.setProperty("--image-ratio", source.width / source.height);
        sourceContext.drawImage(original.context.canvas, 0, 0);
    }

    function clear() {
        if (nextFrame) cancelAnimationFrame(nextFrame);
        nextFrame = 0;
        for (const region of regions) region.image.width = region.image.height = 0;
        regions = [];
        active = null;
        drag = null;
        selection.hidden = true;
        nextRegion = 1;
        status.textContent = "";
        options.hidden = settings.hidden = true;
        settings.open = false;
        showSource(null);
        updatePickers();
    }

    function setImage(image, name, region = active) {
        if (!image) {
            clear();
            return;
        }
        if (region && !regions.includes(region)) return false;
        flush();

        const canvas = document.createElement("canvas");
        const scale = Math.min(1, maxSourceSide / Math.max(image.naturalWidth, image.naturalHeight));
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext("2d", { willReadFrequently: true });
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const original = { context, name, tone: detectTone(context) };

        if (region) {
            Object.assign(region, { original, tone: original.tone, cutoff: 50, area: [0, 0, 100, 100], selected: true });
        } else {
            region = active = newRegion(original, true);
            regions.push(region);
            updatePickers();
        }
        extractRegion(region);
        options.hidden = settings.hidden = false;
        if (region === active) {
            drag = null;
            showSource(original);
            updateControls(region);
        }
    }

    function flush() {
        if (!nextFrame) return;
        cancelAnimationFrame(nextFrame);
        extract();
    }

    return { get regions() { return regions; }, get active() { return active; }, setImage, flush, revealActiveRegion };
}
