export function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

export function bindTapAction(control, action) {
    let origin = null;
    control.addEventListener("touchstart", event => {
        origin = event.touches.length === 1 ? event.changedTouches[0] : null;
    }, { passive: true });
    control.addEventListener("touchcancel", () => { origin = null; });
    control.addEventListener("touchend", event => {
        const start = origin;
        const end = event.changedTouches[0];
        origin = null;
        if (control.disabled || !start || !end || event.touches.length || end.identifier !== start.identifier) return;
        if (Math.hypot(end.clientX - start.clientX, end.clientY - start.clientY) > 8) return;
        // Complete taps after a drag or pinch, which can suppress the browser's synthetic click.
        event.preventDefault();
        action();
    }, { passive: false });
    control.addEventListener("click", event => {
        event.preventDefault();
        if (!control.disabled) action();
    });
}

export function bindCanvasGesture(surface, canvas, { enabled, start, move, end }) {
    const pointers = new Map();
    let anchor = null;

    function point(event) {
        const rect = canvas.getBoundingClientRect();
        return {
            x: (event.clientX - rect.left) * canvas.width / rect.width,
            y: (event.clientY - rect.top) * canvas.height / rect.height,
        };
    }

    function currentFrame() {
        const [first, second] = pointers.values();
        return second ? {
            x: (first.x + second.x) / 2,
            y: (first.y + second.y) / 2,
            span: Math.hypot(first.x - second.x, first.y - second.y),
            target: first.target,
        } : { ...first, span: 0 };
    }

    function updateAnchor() {
        if (anchor) end?.();
        anchor = pointers.size ? start(currentFrame()) : null;
    }

    surface.addEventListener("pointerdown", event => {
        if (!enabled() || event.button !== 0 || pointers.size >= 2) return;
        if (pointers.size && event.pointerType !== "touch") return;
        pointers.set(event.pointerId, { ...point(event), target: event.target });
        surface.setPointerCapture(event.pointerId);
        updateAnchor();
    });

    surface.addEventListener("pointermove", event => {
        const pointer = pointers.get(event.pointerId);
        if (!pointer || !anchor) return;
        Object.assign(pointer, point(event));
        move(anchor, currentFrame());
    });

    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
        surface.addEventListener(type, event => {
            if (pointers.delete(event.pointerId)) updateAnchor();
        });
    }

    return () => {
        const captured = [...pointers.keys()];
        pointers.clear();
        if (anchor) end?.();
        anchor = null;
        for (const id of captured) {
            if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id);
        }
    };
}
