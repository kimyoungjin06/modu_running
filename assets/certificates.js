(() => {
    const form = document.getElementById("certificate-form");
    const idInput = document.getElementById("certificate-id");
    const searchButton = document.getElementById("certificate-search");
    const status = document.getElementById("certificate-status");
    const modes = document.getElementById("certificate-modes");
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
    const logoEnabled = document.getElementById("logo-enabled");
    const logoOptions = document.getElementById("logo-options");
    const logoX = document.getElementById("logo-x");
    const logoY = document.getElementById("logo-y");
    const logoSize = document.getElementById("logo-size");
    const logoDrag = document.getElementById("logo-drag");
    const previewLabel = document.getElementById("preview-label");
    const emptyPreview = document.getElementById("certificate-preview-empty");
    const description = document.getElementById("certificate-description");
    const canvas = document.getElementById("certificate-image");
    const downloadButton = document.getElementById("certificate-download");
    const downloadStatus = document.getElementById("download-status");
    const logo = new Image();
    const template = document.createElement("canvas");
    template.width = canvas.width;
    template.height = canvas.height;
    const context = template.getContext("2d");
    const preview = canvas.getContext("2d");

    if (!context || !preview) {
        status.textContent = "이 브라우저에서는 기록증 이미지를 표시할 수 없습니다.";
        return;
    }

    const sample = {
        name: "김모두",
        event: "MRC 10K 타임트라이얼",
        date: "2026-11-29",
        distanceKm: 10,
        durationSeconds: 2718,
    };
    const idPattern = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
    const fontFamily = '"Noto Sans KR", "Malgun Gothic", sans-serif';
    const ink = "#20211e";
    const mutedInk = "#545249";
    const gold = "#f5bc00";
    const records = new Map();
    let selectedRecord = null;
    const uploadedCertificate = { image: null, loading: false };
    const uploadedPhoto = { image: null, loading: false };
    let logoReady = false;
    let saving = false;
    let drag = null;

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

    function drawText(value, x, y, { size, weight = 500, color = ink, align = "center", maxWidth = 860 }) {
        context.fillStyle = color;
        context.textAlign = align;
        context.textBaseline = "middle";
        context.font = `${weight} ${size}px ${fontFamily}`;
        context.fillText(value, x, y, maxWidth);
    }

    function drawCertificate(record, isManual) {
        const details = formatRecord(record);
        const center = template.width / 2;

        context.fillStyle = "#fff8e6";
        context.fillRect(0, 0, template.width, template.height);
        context.fillStyle = gold;
        context.fillRect(0, 0, template.width, 20);
        context.strokeStyle = "#b39a60";
        context.lineWidth = 2;
        context.strokeRect(44, 54, 992, 1250);

        if (logoReady) {
            const logoHeight = 86;
            const logoWidth = logoHeight * logo.naturalWidth / logo.naturalHeight;
            context.drawImage(logo, center - logoWidth / 2, 103, logoWidth, logoHeight);
        }
        drawText("MODU RUNNING", center, 222, { size: 29, weight: 900 });

        const title = isManual ? "러닝 기록 카드" : record.id ? "크루 공식 기록증" : "크루 기록증 예시";
        drawText(title, center, 367, { size: 86, weight: 900 });
        const caption = isManual ? "직접 입력한 러닝 기록" : "모두의러닝 크루에서 아래 러닝 기록을 확인합니다.";
        drawText(caption, center, 454, { size: 30, color: mutedInk });

        drawText("참가자", center, 557, { size: 26, weight: 700, color: mutedInk });
        drawText(record.name || "러너", center, 633, { size: 66, weight: 900 });
        drawText(record.event, center, 740, { size: 40, weight: 700 });
        drawText(details.date, center, 797, { size: 30, color: mutedInk });

        context.fillStyle = "#20211e";
        context.fillRect(94, 884, 892, 202);

        const metrics = [
            ["거리", details.distance],
            ["완주 기록", details.time],
            ["평균 페이스", details.pace],
        ];
        metrics.forEach(([label, value], index) => {
            const x = center + (index - 1) * 288;
            drawText(label, x, 947, { size: 28, weight: 700, color: gold, maxWidth: 258 });
            drawText(value, x, 1014, { size: 45, weight: 900, color: "#fff8e6", maxWidth: 258 });
        });

        context.fillStyle = "#b39a60";
        context.fillRect(94, 1158, 892, 2);
        const footer = isManual ? "개인 기록" : record.id ? `발급번호 ${record.id}` : "미리보기 · 예시 기록";
        drawText(footer, center, 1225, { size: 31, weight: 700, color: mutedInk });

        return [footer, record.name, record.event, details.date, details.distance, `완주 기록 ${details.time}`, `평균 페이스 ${details.pace}`].filter(Boolean).join(", ");
    }

    function drawImageFit(image, fraction, verticalAnchor, fit) {
        const width = image.naturalWidth || image.width;
        const height = image.naturalHeight || image.height;
        const scale = fit(canvas.width * fraction / width, canvas.height * fraction / height);
        const scaledWidth = width * scale;
        const scaledHeight = height * scale;
        preview.drawImage(image, (canvas.width - scaledWidth) / 2, (canvas.height - scaledHeight) * verticalAnchor, scaledWidth, scaledHeight);
    }

    function logoBounds() {
        const width = canvas.width * Number(logoSize.value) / 100;
        const height = width * logo.naturalHeight / logo.naturalWidth;
        return {
            width,
            height,
            x: (canvas.width - width) * Number(logoX.value) / 100,
            y: (canvas.height - height) * Number(logoY.value) / 100,
        };
    }

    function drawLogo() {
        const { x, y, width, height } = logoBounds();
        preview.drawImage(logo, x, y, width, height);
        Object.assign(logoDrag.style, {
            left: `${x / canvas.width * 100}%`,
            top: `${y / canvas.height * 100}%`,
            width: `${width / canvas.width * 100}%`,
            height: `${height / canvas.height * 100}%`,
        });
    }

    function renderPreview() {
        const mode = modes.querySelector(":checked").value;
        for (const [name, section] of Object.entries(sources)) section.hidden = name !== mode;

        const editable = mode !== "official" || Boolean(selectedRecord);
        const photo = editable && uploadedPhoto.image;
        const showLogo = editable && logoEnabled.checked && logoReady;
        compositionOptions.hidden = !editable;
        logoOptions.hidden = !showLogo;
        logoDrag.hidden = !showLogo;

        let image = uploadedCertificate.image;
        let label = "";
        let text = image ? "기존 기록증 이미지" : "기록증 이미지를 선택해 주세요.";
        let filename = image ? "MRC-기록증-편집.png" : "";
        if (mode === "manual") {
            const record = readManualRecord();
            const ready = hasMetrics(record.distanceKm, record.durationSeconds) && record.date;
            label = ready ? "개인 기록" : "입력 중";
            const message = ready
                ? "개인 기록 카드를 저장할 수 있어요."
                : "거리, 유효한 시간, 날짜를 입력해 주세요.";
            if (manualStatus.textContent !== message) manualStatus.textContent = message;
            text = drawCertificate(record, true);
            image = template;
            filename = ready ? `MRC-${record.date}.png` : "";
        } else if (mode === "official") {
            label = selectedRecord ? "" : "예시";
            text = drawCertificate(selectedRecord || sample, false);
            image = template;
            filename = selectedRecord ? `${selectedRecord.id}${photo || showLogo ? "-편집" : ""}.png` : "";
        }

        preview.fillStyle = "#20211e";
        preview.fillRect(0, 0, canvas.width, canvas.height);
        if (photo) drawImageFit(photo, 1, 0.5, Math.max);
        if (image) drawImageFit(image, photo ? 0.59 : 1, photo ? 0.9 : 0.5, Math.min);
        if (showLogo) drawLogo();

        previewLabel.hidden = !label;
        previewLabel.textContent = label;
        emptyPreview.hidden = Boolean(image || photo);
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

    function bindImagePicker(prefix, upload, prompt) {
        const input = document.getElementById(`${prefix}-file`);
        const remove = document.getElementById(`${prefix}-remove`);
        const message = document.getElementById(`${prefix}-status`);
        let revision = 0;

        input.addEventListener("change", async () => {
            const file = input.files[0];
            if (!file) return;

            const currentRevision = ++revision;
            upload.image = null;
            upload.loading = true;
            remove.hidden = false;
            message.textContent = "이미지를 여는 중입니다.";
            renderPreview();

            const url = URL.createObjectURL(file);
            try {
                const image = new Image();
                image.src = url;
                await image.decode();
                if (revision !== currentRevision) return;
                upload.image = image;
                message.textContent = "";
            } catch {
                if (revision === currentRevision) {
                    message.textContent = "이미지를 열지 못했습니다. PNG, JPG, WebP 파일을 확인해 주세요.";
                }
            } finally {
                URL.revokeObjectURL(url);
                if (revision === currentRevision) {
                    upload.loading = false;
                    renderPreview();
                }
            }
        });

        remove.addEventListener("click", () => {
            revision++;
            input.value = "";
            upload.image = null;
            upload.loading = false;
            remove.hidden = true;
            message.textContent = prompt;
            renderPreview();
            input.focus();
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
    logoOptions.addEventListener("input", renderPreview);
    bindImagePicker("source", uploadedCertificate, "PNG, JPG, WebP 파일을 선택해 주세요.");
    bindImagePicker("photo", uploadedPhoto, "");

    logoDrag.addEventListener("pointerdown", event => {
        if (!event.isPrimary || event.button !== 0) return;
        drag = { ...logoBounds(), pointer: event.pointerId, clientX: event.clientX, clientY: event.clientY };
        logoDrag.setPointerCapture(event.pointerId);
    });
    logoDrag.addEventListener("pointermove", event => {
        if (!drag || drag.pointer !== event.pointerId) return;
        const bounds = canvas.getBoundingClientRect();
        const x = drag.x + (event.clientX - drag.clientX) * canvas.width / bounds.width;
        const y = drag.y + (event.clientY - drag.clientY) * canvas.height / bounds.height;
        logoX.value = Math.round(x * 100 / (canvas.width - drag.width));
        logoY.value = Math.round(y * 100 / (canvas.height - drag.height));
        renderPreview();
    });
    logoDrag.addEventListener("lostpointercapture", () => { drag = null; });

    downloadButton.addEventListener("click", async () => {
        if (saving) return;
        saving = true;
        downloadButton.disabled = true;
        downloadStatus.textContent = "";
        try {
            await document.fonts.ready;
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
        logoEnabled.disabled = false;
        renderPreview();
    });
    logo.src = "img/mrc_logo_1.svg";
    modes.disabled = false;
    renderPreview();
    document.fonts.ready.then(renderPreview);
    loadRecords();
})();
