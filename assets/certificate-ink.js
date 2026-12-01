const contourOffsets = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [0.7, -0.7], [-0.7, 0.7], [-0.7, -0.7]];
const silhouettes = new WeakMap();

export function createInkControls(onChange) {
    const settings = document.getElementById("ink-settings");
    const effect = document.getElementById("ink-effect");
    const strength = document.getElementById("ink-strength");
    const strengthField = document.getElementById("ink-strength-field");
    settings.addEventListener("input", onChange);

    return {
        show(visible) {
            settings.hidden = !visible;
            strengthField.hidden = effect.value === "auto" || effect.value === "none";
        },
        style(withPhoto, darkInk) {
            const color = darkInk ? "#fff" : "#000";
            if (effect.value === "auto") return withPhoto ? { kind: "shadow", color, size: 14 } : null;
            if (effect.value === "none" || strength.valueAsNumber === 0) return null;
            const maxSize = effect.value === "outline" ? 12 : 38;
            return { kind: effect.value, color, size: maxSize * strength.valueAsNumber / 100 };
        },
    };
}

function silhouette(image, color, revision) {
    let entry = silhouettes.get(image);
    if (!entry) {
        const mask = document.createElement("canvas");
        entry = { mask, context: mask.getContext("2d"), color: "", revision: -1 };
        silhouettes.set(image, entry);
    }
    if (entry.color !== color || entry.revision !== revision) {
        const { mask, context } = entry;
        mask.width = image.width;
        mask.height = image.height;
        context.drawImage(image, 0, 0);
        context.globalCompositeOperation = "source-in";
        context.fillStyle = color;
        context.fillRect(0, 0, mask.width, mask.height);
        entry.color = color;
        entry.revision = revision;
    }
    return entry.mask;
}

export function paintInk(context, image, { x, y, width, height }, effect, revision) {
    if (effect?.kind === "outline") {
        const mask = silhouette(image, effect.color, revision);
        for (const [horizontal, vertical] of contourOffsets) {
            context.drawImage(mask, x + horizontal * effect.size, y + vertical * effect.size, width, height);
        }
    }
    context.save();
    if (effect?.kind === "shadow") {
        context.shadowColor = effect.color;
        context.shadowBlur = effect.size;
    }
    context.drawImage(image, x, y, width, height);
    context.restore();
}
