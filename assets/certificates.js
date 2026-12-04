import { createCertificateText } from "./certificate-text.js?v=20261204-3";
import { createPhotoFrame } from "./certificate-photo.js";
import { createInkControls, paintInk } from "./certificate-ink.js";
import { bindCanvasGesture, bindTapAction, clamp } from "./certificate-gestures.js";

(() => {
    const form = document.getElementById("certificate-form");
    const idInput = document.getElementById("certificate-id");
    const searchButton = document.getElementById("certificate-search");
    const status = document.getElementById("certificate-status");
    const modes = document.getElementById("certificate-modes");
    const officialMode = document.getElementById("official-mode");
    const sources = {
        official: document.getElementById("official-source"),
        manual: document.getElementById("manual-source"),
        image: document.getElementById("image-source"),
    };
    const manualDistance = document.getElementById("manual-distance");
    const manualTime = document.getElementById("manual-time");
    const manualDate = document.getElementById("manual-date");
    const manualName = document.getElementById("manual-name");
    const manualEvent = document.getElementById("manual-event");
    const manualStatus = document.getElementById("manual-status");
    const compositionOptions = document.getElementById("composition-options");
    const photoUnavailable = document.getElementById("photo-unavailable");
    const textUnavailable = document.getElementById("text-unavailable");
    const logoEnabled = document.getElementById("logo-enabled");
    const logoOptions = document.getElementById("logo-options");
    const textOptions = document.getElementById("text-options");
    const textAlignment = document.getElementById("certificate-text-alignment");
    const recordHandle = document.getElementById("record-drag");
    const recordDragHint = document.getElementById("record-drag-hint");
    const previewRegion = document.getElementById("preview-region");
    const toolBar = document.getElementById("certificate-tools");
    const toolTabs = Array.from(toolBar.querySelectorAll("[data-tool]"));
    const toolBody = document.querySelector(".certificate-tool-body");
    const stage = document.getElementById("certificate-stage");
    const original = document.getElementById("certificate-original");
    const resultLabel = document.getElementById("certificate-result-label");
    const emptyPreview = document.getElementById("certificate-preview-empty");
    const description = document.getElementById("certificate-description");
    const canvas = document.getElementById("certificate-image");
    const canvasFrame = document.getElementById("certificate-canvas-wrap");
    const outputRatio = document.getElementById("output-ratio");
    const downloadButton = document.getElementById("certificate-download");
    const downloadStatus = document.getElementById("download-status");
    const logo = new Image();
    const templateSize = { width: canvas.width, height: canvas.height };
    const template = document.createElement("canvas");
    template.width = templateSize.width;
    template.height = templateSize.height;
    const context = template.getContext("2d");
    const preview = canvas.getContext("2d");

    if (!context || !preview) {
        status.textContent = "이 브라우저에서는 기록증 이미지를 표시할 수 없습니다.";
        return;
    }

    const idPattern = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
    const fontFamily = '"Noto Sans KR", "Malgun Gothic", sans-serif';
    const ink = "#20211e";
    const mutedInk = "#545249";
    const gold = "#f5bc00";
    const snapDistance = 8;
    const snapReleaseDistance = 14;
    const records = new Map();
    let selectedRecord = null;
    const uploadedCertificate = { loading: false };
    const uploadedPhoto = { image: null, loading: false };
    let logoReady = false;
    let saving = false;
    let activeTool = "record";
    let recordDragBounds = null;
    const extracted = createCertificateText(renderPreview);
    const logoArtwork = { image: logo, placement: { x: 94, y: 5, size: 16 } };
    const recordPlacements = { manual: { x: null, y: null }, official: { x: null, y: null } };
    const updateLogoAlignment = bindAlignment(logoOptions, () => logoArtwork.placement);
    const updateTextAlignment = bindAlignment(textAlignment, getTextPlacement);
    const logoLayer = bindLayer("logo", () => logoArtwork, logoOptions);
    const textLayer = bindLayer("text", () => extracted.active, textOptions);
    const stopRecordGesture = bindArtworkGesture(
        recordHandle,
        () => recordDragBounds && recordPlacements[modes.querySelector(":checked").value],
        () => recordDragBounds,
    );
    const photoFrame = createPhotoFrame(canvas, preview, renderPreview);
    const inkControls = createInkControls(renderPreview);

    function bindAlignment(container, getPlacement) {
        const details = container.querySelector("[data-alignment-details]");
        bindTapAction(details.querySelector("summary"), () => { details.open = !details.open; });
        const alignments = Array.from(container.querySelectorAll("[data-align-x], [data-align-y]"), button => {
            const coordinates = Object.entries({ x: button.dataset.alignX, y: button.dataset.alignY })
                .filter(([, value]) => value !== undefined)
                .map(([axis, value]) => [axis, Number(value)]);
            bindTapAction(button, () => {
                const placement = getPlacement();
                if (!placement) return;
                for (const [axis, value] of coordinates) placement[axis] = value;
                renderPreview();
            });
            return { button, coordinates };
        });
        return placement => {
            for (const { button, coordinates } of alignments) {
                const pressed = coordinates.every(([axis, value]) => placement[axis] === value);
                button.setAttribute("aria-pressed", String(pressed));
            }
        };
    }

    function getTextPlacement() {
        const mode = modes.querySelector(":checked").value;
        if (mode === "image") return extracted.active?.image.width ? extracted.active.placement : null;
        return uploadedPhoto.image && (mode === "manual" || selectedRecord) ? recordPlacements[mode] : null;
    }

    function selectTool(tab) {
        activeTool = tab.dataset.tool;
        for (const tool of toolTabs) {
            const active = tool === tab;
            tool.setAttribute("aria-selected", String(active));
            tool.tabIndex = active ? 0 : -1;
            document.getElementById(tool.getAttribute("aria-controls")).hidden = !active;
        }
        toolBody.scrollTop = 0;
        renderPreview();
        extracted.revealActiveRegion();
    }

    for (const tab of toolTabs) {
        bindTapAction(tab, () => {
            if (tab.dataset.tool !== activeTool) selectTool(tab);
        });
    }
    toolBar.addEventListener("keydown", event => {
        const index = toolTabs.indexOf(event.target);
        if (index < 0) return;
        const positions = {
            ArrowLeft: (index - 1 + toolTabs.length) % toolTabs.length,
            ArrowRight: (index + 1) % toolTabs.length,
            Home: 0,
            End: toolTabs.length - 1,
        };
        const next = toolTabs[positions[event.key]];
        if (!next) return;
        event.preventDefault();
        selectTool(next);
        next.focus();
    });

    const visualViewport = window.visualViewport;
    if (visualViewport) {
        let restingHeight = visualViewport.height;
        let restingWidth = window.innerWidth;

        function adjustForKeyboard() {
            const editingField = document.activeElement?.matches('.certificate-tool-body input:is([type="text"], [type="number"], [type="date"])');
            const { height, scale } = visualViewport;
            if (!editingField || restingWidth !== window.innerWidth) {
                restingHeight = height;
                restingWidth = window.innerWidth;
            }
            const keyboardOpen = editingField && restingWidth <= 740 && scale === 1 && restingHeight - height > 85;
            document.body.classList.toggle("is-typing", keyboardOpen);
            if (keyboardOpen) document.body.style.setProperty("--editor-height", `${height}px`);
            else document.body.style.removeProperty("--editor-height");
        }

        visualViewport.addEventListener("resize", adjustForKeyboard);
        document.addEventListener("focusin", adjustForKeyboard);
        document.addEventListener("focusout", () => requestAnimationFrame(adjustForKeyboard));
    }

    function isDate(value) {
        if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
        const date = new Date(value);
        return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    }

    function hasMetrics(distance, seconds) {
        return Number.isFinite(distance) && distance > 0 && Number.isSafeInteger(seconds) && seconds > 0
            && Number.isSafeInteger(Math.round(seconds / distance));
    }

    function isRecord(value) {
        return value && typeof value.id === "string" && value.id.length <= 48 && idPattern.test(value.id)
            && typeof value.name === "string" && value.name.trim()
            && typeof value.event === "string" && value.event.trim()
            && hasMetrics(value.distanceKm, value.durationSeconds) && isDate(value.date);
    }

    function readManualRecord() {
        const time = manualTime.value.trim();
        let durationSeconds = 0;
        if (/^\d{1,6}:(?:[0-5]\d:)?[0-5]\d$/.test(time)) {
            durationSeconds = time.split(":").reduce((total, part) => total * 60 + Number(part), 0);
        }
        return {
            name: manualName.value.trim(),
            event: manualEvent.value.trim(),
            date: isDate(manualDate.value) ? manualDate.value : "",
            distanceKm: manualDistance.validity.valid ? manualDistance.valueAsNumber : NaN,
            durationSeconds,
        };
    }

    function formatRecord(record) {
        const twoDigits = number => String(number).padStart(2, "0");
        const seconds = record.durationSeconds;
        const distance = record.distanceKm;
        const pace = Math.round(seconds / distance);
        return {
            date: record.date ? record.date.replaceAll("-", ".") : "날짜 미입력",
            distance: Number.isFinite(distance) ? `${distance.toLocaleString("ko-KR", { maximumFractionDigits: 6 })} km` : "—",
            time: seconds > 0 ? [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(twoDigits).join(":") : "—",
            pace: hasMetrics(distance, seconds) ? `${Math.floor(pace / 60)}:${twoDigits(pace % 60)} /km` : "—",
        };
    }

    function drawText(value, x, y, { size, weight = 500, color = ink, align = "center", maxWidth = 860, effect }) {
        context.fillStyle = color;
        context.textAlign = align;
        context.textBaseline = "middle";
        context.font = `${weight} ${size}px ${fontFamily}`;
        if (effect?.kind === "outline") {
            context.strokeStyle = effect.color;
            context.lineJoin = "round";
            context.lineWidth = effect.size * 2;
            context.strokeText(value, x, y, maxWidth);
        }
        context.fillText(value, x, y, maxWidth);
    }

    function drawPhotoRecord(record, details, metrics) {
        const center = template.width / 2;
        const effect = inkControls.style(true, false);
        const foreground = { color: "#fff", effect };
        const stroke = effect?.kind === "outline" ? effect.size : 0;
        const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };

        function drawLine(value, x, y, { maxWidth = 860, ...style }) {
            drawText(value, x, y, { ...style, maxWidth, ...foreground });
            const line = context.measureText(value);
            const widthScale = Math.min(1, maxWidth / line.width);
            bounds.left = Math.min(bounds.left, x - line.actualBoundingBoxLeft * widthScale - stroke);
            bounds.right = Math.max(bounds.right, x + line.actualBoundingBoxRight * widthScale + stroke);
            bounds.top = Math.min(bounds.top, y - line.actualBoundingBoxAscent - stroke);
            bounds.bottom = Math.max(bounds.bottom, y + line.actualBoundingBoxDescent + stroke);
        }

        context.save();
        if (effect?.kind === "shadow") {
            context.shadowColor = effect.color;
            context.shadowBlur = effect.size;
        }
        drawLine(record.event || "러닝 기록", center, 984, { size: 69, weight: 900 });
        const dateLine = [record.name, details.date, record.id].filter(Boolean).join(" · ");
        drawLine(dateLine, center, 1062, { size: 33 });
        metrics.forEach(([label, value], index) => {
            const x = center + (index - 1) * 318;
            drawLine(label, x, 1162, { size: 32, weight: 700, maxWidth: 285 });
            drawLine(value, x, 1232, { size: 54, weight: 900, maxWidth: 285 });
        });
        context.restore();
        return bounds;
    }

    function drawCertificate(record, withPhoto) {
        const landscapeCard = !withPhoto && canvas.width > canvas.height;
        const width = landscapeCard ? canvas.width : templateSize.width;
        const height = landscapeCard ? canvas.height : templateSize.height;
        if (template.width !== width) template.width = width;
        if (template.height !== height) template.height = height;

        const details = formatRecord(record);
        const title = record.id ? "크루 공식 기록증" : "러닝 기록 카드";
        const footer = record.id ? `발급번호 ${record.id}` : "개인 기록";
        const metrics = [["거리", details.distance], ["완주 기록", details.time], ["평균 페이스", details.pace]];
        const summary = [footer, record.name, record.event, details.date, details.distance, `완주 기록 ${details.time}`, `평균 페이스 ${details.pace}`].filter(Boolean).join(", ");
        context.clearRect(0, 0, template.width, template.height);

        if (withPhoto) return { summary, bounds: drawPhotoRecord(record, details, metrics) };

        const center = templateSize.width / 2;
        const widthScale = width / templateSize.width;
        const heightScale = height / templateSize.height;
        function drawCardText(value, x, y, { size, maxWidth = 860, ...style }) {
            drawText(value, x * widthScale, y * heightScale, {
                ...style, size: size * heightScale, maxWidth: maxWidth * widthScale,
            });
        }

        context.fillStyle = "#fff8e6";
        context.fillRect(0, 0, width, height);
        context.fillStyle = gold;
        context.fillRect(0, 0, width, 20 * heightScale);
        context.strokeStyle = "#b39a60";
        context.lineWidth = 2;
        context.strokeRect(44 * widthScale, 54 * heightScale, 992 * widthScale, 1250 * heightScale);

        if (logoReady) {
            const logoHeight = 86 * heightScale;
            const logoWidth = logoHeight * logo.naturalWidth / logo.naturalHeight;
            context.drawImage(logo, (width - logoWidth) / 2, 103 * heightScale, logoWidth, logoHeight);
        }
        drawCardText("MODU RUNNING", center, 222, { size: 29, weight: 900 });

        drawCardText(title, center, 367, { size: 86, weight: 900 });
        const caption = record.id ? "모두의러닝 크루에서 아래 러닝 기록을 확인합니다." : "직접 입력한 러닝 기록";
        drawCardText(caption, center, 454, { size: 30, color: mutedInk });

        drawCardText("참가자", center, 557, { size: 26, weight: 700, color: mutedInk });
        drawCardText(record.name || "러너", center, 633, { size: 66, weight: 900 });
        drawCardText(record.event, center, 740, { size: 40, weight: 700 });
        drawCardText(details.date, center, 797, { size: 30, color: mutedInk });

        context.fillStyle = "#20211e";
        context.fillRect(94 * widthScale, 884 * heightScale, 892 * widthScale, 202 * heightScale);

        metrics.forEach(([label, value], index) => {
            const x = center + (index - 1) * 288;
            drawCardText(label, x, 947, { size: 28, weight: 700, color: gold, maxWidth: 258 });
            drawCardText(value, x, 1014, { size: 45, weight: 900, color: "#fff8e6", maxWidth: 258 });
        });

        context.fillStyle = "#b39a60";
        context.fillRect(94 * widthScale, 1158 * heightScale, 892 * widthScale, 2 * heightScale);
        drawCardText(footer, center, 1225, { size: 31, weight: 700, color: mutedInk });

        return { summary };
    }

    function drawTemplate(bounds, placement) {
        if (bounds) {
            const width = bounds.right - bounds.left;
            const height = bounds.bottom - bounds.top;
            const defaultX = canvas.width > template.width ? (canvas.width - width) / 2 : bounds.left;
            const x = placement.x === null ? defaultX : (canvas.width - width) * placement.x / 100;
            const y = placement.y === null ? canvas.height - template.height + bounds.top : (canvas.height - height) * placement.y / 100;
            preview.drawImage(template, x - bounds.left, y - bounds.top);
            return { x, y, width, height };
        }
        const scale = Math.min(canvas.width / template.width, canvas.height / template.height);
        const width = template.width * scale;
        const height = template.height * scale;
        preview.fillStyle = "#f5ead1";
        preview.fillRect(0, 0, canvas.width, canvas.height);
        preview.drawImage(template, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
        return null;
    }

    function layerBounds({ image, placement }) {
        const sourceWidth = image.naturalWidth || image.width;
        const sourceHeight = image.naturalHeight || image.height;
        const scale = Math.min(canvas.width / sourceWidth, canvas.height / sourceHeight) * placement.size / 100;
        const width = sourceWidth * scale;
        const height = sourceHeight * scale;
        return { width, height, x: (canvas.width - width) * placement.x / 100, y: (canvas.height - height) * placement.y / 100 };
    }

    function positionDragHandle(handle, { x, y, width, height }) {
        Object.assign(handle.style, {
            left: `${x / canvas.width * 100}%`, top: `${y / canvas.height * 100}%`,
            width: `${width / canvas.width * 100}%`, height: `${height / canvas.height * 100}%`,
        });
    }

    function bindArtworkGesture(handle, getPlacement, getBounds, resize) {
        const hideGuides = () => canvasFrame.classList.remove("snap-x", "snap-y");
        return bindCanvasGesture(canvasFrame, canvas, {
            enabled: () => !handle.hidden,
            start(center) {
                const placement = getPlacement();
                if (!placement || (center.span ? !resize : center.target !== handle)) return null;
                const display = canvas.getBoundingClientRect();
                return {
                    ...getBounds(), placement, center, size: placement.size,
                    displayScale: { x: display.width / canvas.width, y: display.height / canvas.height },
                    snapped: { x: false, y: false },
                };
            },
            move(gesture, center) {
                if (gesture.placement !== getPlacement()) {
                    hideGuides();
                    return;
                }
                const pinch = gesture.center.span > 0;
                const size = pinch ? resize(gesture.size * center.span / gesture.center.span) : gesture.size;
                const factor = pinch ? size / gesture.size : 1;
                const width = gesture.width * factor;
                const height = gesture.height * factor;
                const offsets = {
                    x: gesture.x + (gesture.width - width) / 2 + center.x - gesture.center.x,
                    y: gesture.y + (gesture.height - height) / 2 + center.y - gesture.center.y,
                };
                const travel = { x: canvas.width - width, y: canvas.height - height };
                for (const axis of ["x", "y"]) {
                    const gap = Math.abs(offsets[axis] - travel[axis] / 2) * gesture.displayScale[axis];
                    const threshold = gesture.snapped[axis] ? snapReleaseDistance : snapDistance;
                    const snapped = !pinch && travel[axis] > 0 && gap <= threshold;
                    gesture.snapped[axis] = snapped;
                    canvasFrame.classList.toggle(`snap-${axis}`, snapped);
                    gesture.placement[axis] = snapped || travel[axis] <= 0
                        ? 50 : clamp(Math.round(offsets[axis] * 100 / travel[axis]), 0, 100);
                }
                if (pinch) gesture.placement.size = size;
                renderPreview();
            },
            end: hideGuides,
        });
    }

    function bindLayer(name, getArtwork, options) {
        const inputs = Object.fromEntries(["x", "y", "size"].map(key => [key, document.getElementById(`${name}-${key}`)]));
        const handle = document.getElementById(`${name}-drag`);

        function updatePlacement(artwork) {
            if (!artwork) return;
            for (const [key, input] of Object.entries(inputs)) artwork.placement[key] = input.valueAsNumber;
            renderPreview();
        }

        const stopGesture = bindArtworkGesture(
            handle, () => getArtwork()?.placement, () => layerBounds(getArtwork()),
            size => clamp(Math.round(size), Number(inputs.size.min), Number(inputs.size.max)),
        );
        for (const input of Object.values(inputs)) {
            input.addEventListener("input", () => updatePlacement(getArtwork()));
        }

        return visible => {
            handle.hidden = !visible;
            options.hidden = !visible;
            if (!visible) {
                stopGesture();
                return;
            }
            const artwork = getArtwork();
            for (const [key, input] of Object.entries(inputs)) input.value = artwork.placement[key];
            positionDragHandle(handle, layerBounds(artwork));
        };
    }

    function renderPreview() {
        // Older cached pages store the height without the width.
        const dimensions = /^(?:(\d+)x)?(\d+)$/.exec(outputRatio.value);
        const width = Number(dimensions?.[1]) || templateSize.width;
        const height = Number(dimensions?.[2]) || templateSize.height;
        if (canvas.width !== width || canvas.height !== height) {
            if (canvas.width !== width) canvas.width = width;
            if (canvas.height !== height) canvas.height = height;
            canvasFrame.style.setProperty("--image-ratio", width / height);
        }
        const mode = modes.querySelector(":checked").value;
        for (const [name, section] of Object.entries(sources)) section.hidden = name !== mode;

        const editable = mode !== "official" || Boolean(selectedRecord);
        const photo = editable && uploadedPhoto.image;
        const showLogo = editable && logoEnabled.checked && logoReady;
        compositionOptions.hidden = !editable;
        photoUnavailable.hidden = editable;
        logoEnabled.disabled = !editable || !logoReady;
        const textRegions = mode === "image" ? extracted.regions.filter(region => region.image.width) : [];
        const showText = textRegions.length > 0;
        previewRegion.hidden = mode !== "image" || extracted.regions.length < 2;
        const showOriginal = mode === "image" && activeTool === "record" && Boolean(extracted.active);
        stage.classList.toggle("is-split", showOriginal);
        original.hidden = !showOriginal;
        resultLabel.hidden = !showOriginal;
        const transparent = mode === "image" && !photo;
        let record = null;
        let text = showText ? `기록증에서 추출한 글자 영역 ${textRegions.length}개` : "기록증 이미지를 선택해 주세요.";
        let filename = showText ? `MRC-기록증-${photo ? "합성" : "글자"}.png` : "";
        if (mode === "manual") {
            record = readManualRecord();
            const ready = hasMetrics(record.distanceKm, record.durationSeconds) && record.date;
            const message = ready ? "" : "거리, 완주 시간, 날짜를 입력하세요.";
            if (manualStatus.textContent !== message) manualStatus.textContent = message;
            filename = ready ? `MRC-${record.date}.png` : "";
        } else if (mode === "official") {
            text = "발급번호를 입력해 기록을 조회해 주세요.";
            if (selectedRecord) {
                record = selectedRecord;
                filename = `${selectedRecord.id}${photo || showLogo ? "-편집" : ""}.png`;
            }
        }

        canvas.classList.toggle("is-transparent", transparent);
        preview.clearRect(0, 0, canvas.width, canvas.height);
        photoFrame.draw(Boolean(photo), activeTool === "photo");
        recordDragBounds = null;
        if (record) {
            const drawing = drawCertificate(record, Boolean(photo));
            text = drawing.summary;
            recordDragBounds = drawTemplate(drawing.bounds, recordPlacements[mode]);
        }
        const canStyleText = showText || Boolean(photo && record);
        inkControls.show(canStyleText);
        textUnavailable.hidden = canStyleText;
        for (const region of textRegions) {
            const effect = inkControls.style(Boolean(photo), region.color === "black");
            paintInk(preview, region.image, layerBounds(region), effect, region.revision);
        }
        const editingText = activeTool === "text" && mode === "image" && Boolean(extracted.active?.image.width);
        const editingRecord = activeTool === "text" && Boolean(recordDragBounds);
        const editingLogo = activeTool === "logo" && showLogo;
        canvasFrame.classList.toggle("can-pinch-layer", editingText || editingLogo);
        textLayer(editingText);
        recordHandle.hidden = !editingRecord;
        recordDragHint.hidden = !editingRecord;
        if (editingRecord) positionDragHandle(recordHandle, recordDragBounds);
        else stopRecordGesture();
        if (showLogo) paintInk(preview, logo, layerBounds(logoArtwork));
        logoLayer(editingLogo);
        if (editingLogo) updateLogoAlignment(logoArtwork.placement);
        const textPlacement = activeTool === "text" ? getTextPlacement() : null;
        textAlignment.hidden = !textPlacement;
        if (textPlacement) updateTextAlignment(textPlacement);

        emptyPreview.hidden = Boolean(record || showText || photo);
        emptyPreview.textContent = mode === "official" ? text : "기록증에서 추출한 글자가 여기에 표시됩니다.";
        description.textContent = [text, photo && "배경 사진", showLogo && "MRC 로고"].filter(Boolean).join(", ");
        if ((editable && uploadedPhoto.loading) || (mode === "image" && uploadedCertificate.loading)) filename = "";
        downloadButton.disabled = saving || !filename;
        return filename;
    }

    function showRecord(record) {
        selectedRecord = record;
        downloadStatus.textContent = "";
        renderPreview();
    }

    function bindImagePicker(prefix, upload, prompt, setImage, getTarget) {
        const input = document.getElementById(`${prefix}-file`);
        const choose = document.getElementById(`${prefix}-choose`);
        const remove = document.getElementById(`${prefix}-remove`);
        const message = document.getElementById(`${prefix}-status`);
        let revision = 0;

        choose?.addEventListener("click", () => {
            input.value = "";
            input.click();
        });

        input.addEventListener("change", async () => {
            const file = input.files[0];
            if (!file) return;

            const currentRevision = ++revision;
            const target = getTarget?.();
            upload.loading = true;
            if (!getTarget) {
                setImage(null);
                remove.hidden = false;
            }
            message.textContent = "이미지를 여는 중입니다.";
            renderPreview();

            let url;
            try {
                if (!/\.(png|jpe?g|webp)$/i.test(file.name) || (file.type && !/^image\/(png|jpeg|webp)$/.test(file.type))) {
                    throw new Error("Unsupported image file");
                }
                url = URL.createObjectURL(file);
                const image = new Image();
                image.src = url;
                await image.decode();
                if (revision !== currentRevision) return;
                if (setImage(image, file.name, target) !== false) remove.hidden = false;
                message.textContent = "";
            } catch {
                if (revision === currentRevision) {
                    message.textContent = "이미지를 열지 못했습니다. PNG, JPG, WebP 파일을 확인해 주세요.";
                }
            } finally {
                if (url) URL.revokeObjectURL(url);
                if (revision === currentRevision) {
                    upload.loading = false;
                    renderPreview();
                }
            }
        });

        remove.addEventListener("click", () => {
            revision++;
            input.value = "";
            upload.loading = false;
            setImage(null);
            remove.hidden = true;
            message.textContent = prompt;
            renderPreview();
            (choose ?? input).focus();
        });
    }

    async function loadRecords() {
        try {
            const response = await fetch("data/certificates.json", { cache: "no-cache" });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const entries = await response.json();
            if (!Array.isArray(entries)) throw new Error("Invalid certificate list");

            for (const entry of entries) {
                if (!isRecord(entry) || records.has(entry.id)) throw new Error("Invalid or duplicate certificate");
                records.set(entry.id, entry);
            }

            if (records.size === 0) {
                status.textContent = "아직 발급할 수 있는 공식 기록증이 없습니다.";
                return;
            }
            status.textContent = "";
            idInput.disabled = false;
            searchButton.disabled = false;
            officialMode.hidden = false;
        } catch {
            records.clear();
            status.textContent = "발급 목록을 불러오지 못했습니다. 페이지를 새로고침해 주세요.";
        }
    }

    idInput.addEventListener("input", () => {
        status.textContent = "";
        if (selectedRecord) showRecord(null);
    });

    form.addEventListener("submit", event => {
        event.preventDefault();
        const id = idInput.value.trim().toUpperCase();
        if (!idPattern.test(id)) {
            showRecord(null);
            status.textContent = "발급번호를 영문, 숫자, 하이픈으로 입력해 주세요.";
            return;
        }

        const record = records.get(id);
        showRecord(record || null);
        status.textContent = record
            ? "공식 기록을 확인했습니다. PNG를 저장하거나 사진을 합성할 수 있습니다."
            : "해당 발급번호의 기록이 없습니다. 운영진이 안내한 번호를 확인해 주세요.";
    });

    modes.addEventListener("change", () => {
        downloadStatus.textContent = "";
        renderPreview();
    });
    sources.manual.addEventListener("input", renderPreview);
    logoEnabled.addEventListener("change", renderPreview);
    outputRatio.addEventListener("change", renderPreview);
    bindImagePicker("source", uploadedCertificate, "", extracted.setImage, () => extracted.active);
    bindImagePicker("photo", uploadedPhoto, "", image => {
        uploadedPhoto.image = image;
        photoFrame.setImage(image);
    });

    bindTapAction(downloadButton, async () => {
        if (saving) return;
        saving = true;
        downloadButton.disabled = true;
        downloadStatus.textContent = "";
        try {
            await document.fonts.ready;
            extracted.flush();
            const filename = renderPreview();
            if (!filename) return;
            const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
            if (!blob) throw new Error("PNG export failed");

            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = filename;
            link.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch {
            downloadStatus.textContent = "이미지를 저장하지 못했습니다. 다시 시도해 주세요.";
        } finally {
            saving = false;
            renderPreview();
        }
    });

    logo.addEventListener("load", () => {
        logoReady = true;
        renderPreview();
    });
    logo.src = "img/mrc_logo_1.svg";
    modes.disabled = false;
    renderPreview();
    document.fonts.ready.then(renderPreview);
    loadRecords();
})();
