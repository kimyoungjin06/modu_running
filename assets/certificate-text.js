const maxSourceSide = 1800;

function luminance(red, green, blue) {
    return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

export function createCertificateText(onChange) {
    const options = document.getElementById("extract-options");
    const source = document.getElementById("extract-source");
    const selection = document.getElementById("extract-selection");
    const reset = document.getElementById("extract-reset");
    const tone = document.getElementById("extract-tone");
    const color = document.getElementById("extract-color");
    const cutoff = document.getElementById("extract-cutoff");
    const status = document.getElementById("extract-status");
    const ranges = ["left", "top", "right", "bottom"].map(edge => document.getElementById(`extract-${edge}`));
    const sourceContext = source.getContext("2d", { willReadFrequently: true });
    const layer = document.createElement("canvas");
    const layerContext = layer.getContext("2d");
    let drag = null;
    let nextFrame = 0;
    let revision = 0;
    layer.width = 0;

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
        if (options.hidden) return;

        const [left, top, right, bottom] = readArea();
        const x = Math.floor(source.width * left / 100);
        const y = Math.floor(source.height * top / 100);
        const width = Math.ceil(source.width * right / 100) - x;
        const height = Math.ceil(source.height * bottom / 100) - y;
        const pixels = sourceContext.getImageData(x, y, width, height);
        const data = pixels.data;
        const preserveAlpha = tone.value === "transparent";
        const darkInk = tone.value === "dark";
        const boundary = cutoff.valueAsNumber * 255 / 100;
        const outputColor = color.value === "black" ? 0 : 255;
        cutoff.disabled = preserveAlpha;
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

        layer.width = maxX < 0 ? 0 : maxX - minX + 1;
        layer.height = maxY < 0 ? 0 : maxY - minY + 1;
        if (layer.width) layerContext.putImageData(pixels, -minX, -minY);
        revision++;
        status.textContent = layer.width ? "" : "이 영역에서 글자가 보이지 않습니다. 글자 밝기나 제거 강도를 바꿔 주세요.";
        onChange();
    }

    function scheduleExtraction() {
        if (!nextFrame) nextFrame = requestAnimationFrame(extract);
    }

    function writeArea(area) {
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
        if (drag?.id === event.pointerId) previewArea(areaBetween(drag.start, getPoint(event)));
    });
    source.addEventListener("pointerup", event => {
        if (drag?.id !== event.pointerId) return;
        const area = areaBetween(drag.start, getPoint(event));
        if (area[2] > area[0] && area[3] > area[1]) writeArea(area);
    });
    source.addEventListener("lostpointercapture", () => {
        drag = null;
        previewArea(readArea());
    });

    reset.addEventListener("click", () => writeArea([0, 0, 100, 100]));
    ranges.forEach((range, index) => {
        range.addEventListener("input", () => {
            const opposite = ranges[(index + 2) % ranges.length].valueAsNumber;
            range.value = index < 2 ? Math.min(range.valueAsNumber, opposite - 1) : Math.max(range.valueAsNumber, opposite + 1);
            previewArea(readArea());
            scheduleExtraction();
        });
    });
    [tone, color, cutoff].forEach(input => input.addEventListener("input", scheduleExtraction));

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
        layer.width = 0;
        status.textContent = "";
        if (!image) return;

        const scale = Math.min(1, maxSourceSide / Math.max(image.naturalWidth, image.naturalHeight));
        source.width = Math.max(1, Math.round(image.naturalWidth * scale));
        source.height = Math.max(1, Math.round(image.naturalHeight * scale));
        sourceContext.drawImage(image, 0, 0, source.width, source.height);
        tone.value = detectTone();
        cutoff.value = 50;
        writeArea([0, 0, 100, 100]);
    }

    function flush() {
        if (!nextFrame) return;
        cancelAnimationFrame(nextFrame);
        extract();
    }

    return { layer, setImage, flush, get revision() { return revision; }, isDark: () => color.value === "black" };
}
