(() => {
    "use strict";

    const canvas = document.querySelector(".scenery-effects");
    const landscape = document.querySelector(".board-art");
    const toggle = document.getElementById("scenery-toggle");
    const context = canvas.getContext("2d");
    if (!context) return;

    const width = canvas.width;
    const height = canvas.height;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const river = new Path2D(
        "M607 365 C653 356 711 355 759 366 C789 371 824 377 853 377 " +
        "C935 388 1047 404 1122 400 L1122 465 C1061 466 1014 471 955 456 " +
        "C898 450 849 454 800 438 C729 417 697 421 650 399 Z",
    );
    const waterfall = [
        { x: 750, y: 153, dx: -2, length: 61, radius: 6 },
        { x: 827, y: 96, dx: -13, length: 120, radius: 8 },
        { x: 913, y: 153, dx: -6, length: 66, radius: 5 },
    ];
    const between = (min, max) => min + Math.random() * (max - min);
    const spread = (count, create) => Array.from({ length: count }, (_, index) => create(index));

    const ripples = spread(34, index => ({
        y: between(358, 477), phase: Math.random(), speed: between(0.038, 0.08),
        length: between(9, 34), strength: between(0.13, 0.35), warm: index % 3 === 0,
    }));
    const fallingWater = waterfall.map(flow => ({
        ...flow,
        threads: spread(17, () => ({
            phase: Math.random(), speed: between(0.65, 1.55),
            offset: between(-flow.radius, flow.radius), streak: between(3, 11),
        })),
    }));
    const reeds = [
        [457, 389, 35], [563, 427, 46], [630, 455, 34], [979, 505, 38], [1081, 527, 52],
    ].flatMap(([x, y, tall]) => spread(8, index => ({
        x: x + between(-24, 24), y: y + between(-5, 6), length: between(tall * 0.46, tall),
        bend: between(-14, 12), phase: between(-1, 1), seed: index % 3 !== 0,
    })));
    const snow = spread(64, () => ({
        x: between(0, width), y: between(0, height), size: between(0.9, 2.45),
        speed: between(14, 40), phase: between(0, Math.PI * 2), opacity: between(0.24, 0.74),
    }));
    const leaves = spread(9, index => ({
        x: between(38, 360), phase: Math.random(), duration: between(9, 18),
        drift: between(190, 520), size: between(5, 9),
        color: ["#be733f", "#d39156", "#a34b35"][index % 3],
    }));

    let enabled = !motion.matches;
    let userChoice = false;
    let visible = true;
    let ready = false;
    let request = 0;
    let previousFrame = 0;
    let previousDraw = -Infinity;
    let elapsed = 0;

    function drawRiver(time) {
        context.save();
        context.clip(river);
        context.globalAlpha = 0.75;
        // Shift short bands of the existing reflections inside the water boundary.
        for (let y = 350; y < 478; y += 7) {
            const shift = 5.5 * Math.sin(time * 2.2 + y * 0.36) + 2.4 * Math.sin(time * 3.1 - y * 0.1);
            context.drawImage(landscape, 580, y, width - 580, 7, 580 + shift, y, width - 580, 7);
        }
        context.lineCap = "round";
        for (const ripple of ripples) {
            const progress = (ripple.phase + time * ripple.speed) % 1;
            const x = 591 + progress * (width - 581);
            const length = ripple.length * (0.6 + progress * 0.55);
            context.globalAlpha = ripple.strength * Math.sin(Math.PI * progress);
            context.strokeStyle = ripple.warm ? "#ffd391" : "#b5d1f1";
            context.lineWidth = ripple.warm ? 2 : 1.4;
            context.beginPath();
            context.moveTo(x, ripple.y);
            context.quadraticCurveTo(x + length * 0.55, ripple.y - 1.4, x + length, ripple.y);
            context.stroke();
        }
        context.restore();
    }

    function drawWaterfall(time) {
        context.save();
        context.strokeStyle = "#e6f5ff";
        context.lineCap = "round";
        for (const flow of fallingWater) {
            for (const thread of flow.threads) {
                const progress = (thread.phase + time * thread.speed) % 1;
                const depth = progress ** 1.45;
                const x = flow.x + flow.dx * depth + thread.offset * (0.46 + depth * 0.64);
                const y = flow.y + flow.length * depth;
                context.lineWidth = 1.4 + depth * 0.8;
                context.globalAlpha = 0.58 * Math.sin(Math.PI * progress);
                context.beginPath();
                context.moveTo(x, y);
                context.lineTo(x + flow.dx * 0.045, Math.min(flow.y + flow.length, y + thread.streak));
                context.stroke();
            }
            const spread = flow.radius * (1.6 + 0.3 * Math.sin(time * 3));
            const x = flow.x + flow.dx;
            const y = flow.y + flow.length;
            const mist = context.createRadialGradient(x, y, 0, x, y, spread);
            mist.addColorStop(0, "#e6f5ff5e");
            mist.addColorStop(1, "#e6f5ff00");
            context.globalAlpha = 0.65;
            context.fillStyle = mist;
            context.fillRect(x - spread, y - spread, spread * 2, spread * 2);
        }
        context.restore();
    }

    function drawReeds(time) {
        context.save();
        context.lineCap = "round";
        for (const reed of reeds) {
            const wind = 5.5 + 9 * Math.sin(time * 1.9 + reed.phase + reed.x * 0.01);
            const tipX = reed.x + reed.bend + wind;
            const tipY = reed.y - reed.length;
            context.globalAlpha = 0.78;
            context.strokeStyle = "#ab8054";
            context.lineWidth = 1.5;
            context.beginPath();
            context.moveTo(reed.x, reed.y);
            context.quadraticCurveTo(reed.x + wind * 0.12, tipY + reed.length * 0.36, tipX, tipY);
            context.stroke();
            if (reed.seed) {
                context.fillStyle = "#d3af7e";
                context.beginPath();
                context.ellipse(tipX, tipY, 2.25, 6.4, -0.38 - wind * 0.019, 0, Math.PI * 2);
                context.fill();
            }
        }
        context.restore();
    }

    function drawAir(time) {
        context.save();
        for (const leaf of leaves) {
            const progress = (leaf.phase + time / leaf.duration) % 1;
            const x = leaf.x + progress * leaf.drift + 18 * Math.sin(time * 1.6 + leaf.phase * 6);
            const y = 19 + progress * 470 + 11 * Math.sin(time * 2.1 + leaf.phase * 8);
            context.save();
            context.globalAlpha = 0.88 * Math.sin(Math.PI * progress);
            context.translate(x, y);
            context.rotate(time * 1.4 + leaf.phase * 12);
            context.scale(0.4 + 0.6 * Math.abs(Math.cos(time * 2 + leaf.phase * 7)), 1);
            context.fillStyle = leaf.color;
            context.beginPath();
            context.moveTo(0, -leaf.size);
            context.quadraticCurveTo(leaf.size * 1.05, 0, 0, leaf.size);
            context.quadraticCurveTo(-leaf.size * 0.85, 0, 0, -leaf.size);
            context.fill();
            context.restore();
        }
        context.fillStyle = "#f5fbff";
        for (const flake of snow) {
            const x = (flake.x + time * flake.speed * 0.48 + Math.sin(time * 1.3 + flake.phase) * 14 + 20) % width - 20;
            const y = (flake.y + time * flake.speed) % height;
            const fade = Math.min(1, y / 28, (height - y) / 72);
            context.globalAlpha = flake.opacity * fade;
            context.beginPath();
            context.arc(x, y, flake.size, 0, Math.PI * 2);
            context.fill();
        }
        context.restore();
    }

    function paintScene() {
        context.clearRect(0, 0, width, height);
        drawRiver(elapsed);
        drawWaterfall(elapsed);
        drawReeds(elapsed);
        drawAir(elapsed);
    }

    function frame(now) {
        if (previousFrame) elapsed += Math.min(now - previousFrame, 60) / 1000;
        previousFrame = now;
        if (now - previousDraw >= 32) {
            paintScene();
            previousDraw = now;
        }
        request = requestAnimationFrame(frame);
    }

    function synchronize() {
        toggle.setAttribute("aria-pressed", String(enabled));
        if (enabled && ready && visible && !document.hidden) {
            if (!request) request = requestAnimationFrame(frame);
            return;
        }
        cancelAnimationFrame(request);
        request = 0;
        previousFrame = 0;
        if (!enabled) context.clearRect(0, 0, width, height);
    }

    function resize() {
        const bounds = canvas.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        const density = Math.min(devicePixelRatio || 1, 1.7);
        const pixelWidth = Math.ceil(bounds.width * density);
        const pixelHeight = Math.ceil(bounds.height * density);
        if (canvas.width === pixelWidth && canvas.height === pixelHeight) return;
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
        context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
    }

    toggle.hidden = false;
    toggle.addEventListener("click", () => {
        userChoice = true;
        enabled = !enabled;
        synchronize();
    });
    motion.addEventListener("change", () => {
        if (!userChoice) enabled = !motion.matches;
        synchronize();
    });
    document.addEventListener("visibilitychange", synchronize);
    new ResizeObserver(resize).observe(canvas);
    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        synchronize();
    }).observe(canvas);

    function start() {
        ready = true;
        resize();
        synchronize();
    }

    if (landscape.complete && landscape.naturalWidth) start();
    else landscape.addEventListener("load", start, { once: true });
    synchronize();
})();
