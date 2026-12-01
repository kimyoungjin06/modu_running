function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

export function createPhotoFrame(canvas, context, onChange) {
    const toggle = document.getElementById("photo-edit");
    const hint = document.getElementById("photo-gesture-hint");
    const handle = document.getElementById("photo-drag");
    const controls = document.getElementById("photo-geometry");
    const zoom = document.getElementById("photo-zoom");
    const x = document.getElementById("photo-x");
    const y = document.getElementById("photo-y");
    const reset = document.getElementById("photo-reset");
    const activePointers = new Map();
    let image = null;
    let editing = false;
    let gesture = null;

    function bounds(zoomLevel = zoom.valueAsNumber) {
        const scale = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight) * zoomLevel / 100;
        const width = image.naturalWidth * scale;
        const height = image.naturalHeight * scale;
        return {
            width, height,
            x: (canvas.width - width) * x.valueAsNumber / 100,
            y: (canvas.height - height) * y.valueAsNumber / 100,
        };
    }

    function frameCenter() {
        const [first, second] = activePointers.values();
        return second ? {
            x: (first.x + second.x) / 2,
            y: (first.y + second.y) / 2,
            span: Math.hypot(first.x - second.x, first.y - second.y),
        } : { ...first, span: 0 };
    }

    function captureFrame() {
        gesture = activePointers.size ? { center: frameCenter(), photo: bounds(), zoom: zoom.valueAsNumber } : null;
    }

    function point(event) {
        const rect = canvas.getBoundingClientRect();
        return { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height };
    }

    function resetFrame() {
        zoom.value = 100;
        x.value = 50;
        y.value = 50;
    }

    function stopGesture() {
        activePointers.clear();
        gesture = null;
    }

    toggle.addEventListener("click", () => {
        editing = !editing;
        stopGesture();
        onChange();
    });
    controls.addEventListener("input", onChange);
    reset.addEventListener("click", () => {
        resetFrame();
        onChange();
    });

    handle.addEventListener("pointerdown", event => {
        if (event.button !== 0 || activePointers.size >= 2) return;
        activePointers.set(event.pointerId, point(event));
        handle.setPointerCapture(event.pointerId);
        captureFrame();
    });
    handle.addEventListener("pointermove", event => {
        if (!gesture || !activePointers.has(event.pointerId)) return;
        activePointers.set(event.pointerId, point(event));
        const center = frameCenter();
        const factor = gesture.center.span > 0 ? center.span / gesture.center.span : 1;
        zoom.value = Math.round(clamp(gesture.zoom * factor, 100, 300));
        const next = bounds();
        const scale = zoom.valueAsNumber / gesture.zoom;
        const left = center.x - (gesture.center.x - gesture.photo.x) * scale;
        const top = center.y - (gesture.center.y - gesture.photo.y) * scale;
        if (next.width > canvas.width) x.value = Math.round(clamp(left * 100 / (canvas.width - next.width), 0, 100));
        if (next.height > canvas.height) y.value = Math.round(clamp(top * 100 / (canvas.height - next.height), 0, 100));
        onChange();
    });
    function releasePointer(event) {
        if (activePointers.delete(event.pointerId)) captureFrame();
    }
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(type => handle.addEventListener(type, releasePointer));

    return {
        setImage(nextImage) {
            image = nextImage;
            editing = false;
            resetFrame();
            stopGesture();
        },
        draw(visible) {
            const active = visible && editing;
            toggle.hidden = !visible;
            toggle.setAttribute("aria-pressed", String(active));
            toggle.textContent = active ? "구도 조정 완료" : "사진 구도";
            controls.hidden = !active;
            hint.hidden = !active;
            handle.hidden = !active;
            if (!visible) return;
            const photo = bounds();
            x.disabled = photo.width - canvas.width < 0.01;
            y.disabled = photo.height - canvas.height < 0.01;
            context.drawImage(image, photo.x, photo.y, photo.width, photo.height);
        },
    };
}
