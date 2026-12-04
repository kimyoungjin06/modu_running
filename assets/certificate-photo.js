import { bindCanvasGesture, bindTapAction, clamp } from "./certificate-gestures.js";

export function createPhotoFrame(canvas, context, onChange) {
    const handle = document.getElementById("photo-drag");
    const controls = document.getElementById("photo-geometry");
    const zoom = document.getElementById("photo-zoom");
    const x = document.getElementById("photo-x");
    const y = document.getElementById("photo-y");
    const reset = document.getElementById("photo-reset");
    let image = null;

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

    function resetFrame() {
        zoom.value = 100;
        x.value = 50;
        y.value = 50;
    }

    controls.addEventListener("input", onChange);
    bindTapAction(reset, () => {
        resetFrame();
        onChange();
    });

    const stopGesture = bindCanvasGesture(handle, canvas, {
        enabled: () => image && !handle.hidden,
        start: center => ({ center, photo: bounds(), zoom: zoom.valueAsNumber }),
        move(gesture, center) {
            const factor = gesture.center.span > 0 ? center.span / gesture.center.span : 1;
            zoom.value = Math.round(clamp(gesture.zoom * factor, 100, 300));
            const next = bounds();
            const scale = zoom.valueAsNumber / gesture.zoom;
            const left = center.x - (gesture.center.x - gesture.photo.x) * scale;
            const top = center.y - (gesture.center.y - gesture.photo.y) * scale;
            if (next.width > canvas.width) x.value = Math.round(clamp(left * 100 / (canvas.width - next.width), 0, 100));
            if (next.height > canvas.height) y.value = Math.round(clamp(top * 100 / (canvas.height - next.height), 0, 100));
            onChange();
        },
    });

    return {
        setImage(nextImage) {
            image = nextImage;
            resetFrame();
            stopGesture();
        },
        draw(visible, editing) {
            controls.hidden = !visible;
            handle.hidden = !(visible && editing);
            if (handle.hidden) stopGesture();
            if (!visible) return;
            const photo = bounds();
            x.disabled = photo.width - canvas.width < 0.01;
            y.disabled = photo.height - canvas.height < 0.01;
            context.drawImage(image, photo.x, photo.y, photo.width, photo.height);
        },
    };
}
