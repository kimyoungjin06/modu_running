(() => {
    "use strict";

    // Pad centers in the coordinate space of the background image.
    const outer = [
        [995, 1098], [985, 1020], [965, 901], [948, 782], [930, 674],
        [907, 568], [766, 570], [628, 570], [489, 570], [354, 570],
        [212, 567], [194, 672], [178, 782], [164, 899], [146, 1019],
        [126, 1098], [314, 1101], [489, 1101], [658, 1101], [820, 1101],
    ];
    const diagonal = [outer[5], [770, 670], [674, 741], [560, 815], [436, 899], [324, 977], outer[15]];
    const startingCorner = 5;
    const steps = 3;
    const routes = [
        {
            button: document.getElementById("route-outer"),
            path: outer.slice(startingCorner, startingCorner + steps + 1),
            preview: "바깥길 · B조 잡기",
            capturedPath: outer.slice(startingCorner, startingCorner + steps).reverse(),
        },
        {
            button: document.getElementById("route-diagonal"),
            path: diagonal.slice(0, steps + 1),
            preview: "지름길 · 중앙 쉼터 도착",
        },
    ];

    // A team image can be a single transparent sprite or an evenly spaced sprite sheet.
    const teams = {
        A: { color: "#ffd14c", character: "img/yut-sunflower-captain.webp", frames: 2, captain: true, start: outer[startingCorner], count: 2 },
        B: { color: "#81cbff", character: "", start: outer[startingCorner + steps], count: 1 },
        C: { color: "#ffa49a", character: "", start: outer[12], count: 1 },
    };

    const boardArt = document.querySelector(".board-art");
    const boardWidth = Number(boardArt.getAttribute("width"));
    const boardHeight = Number(boardArt.getAttribute("height"));
    const routeLayer = document.querySelector(".route");
    const pieceLayer = document.querySelector(".pieces");
    const play = document.getElementById("play");
    const status = document.querySelector(".status");
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const pieces = {};
    let selected = routes[1];
    let moving = false;
    let completed = false;

    function place(element, [x, y]) {
        element.style.left = `${x / boardWidth * 100}%`;
        element.style.top = `${y / boardHeight * 100}%`;
    }

    function createPiece(id, team) {
        const piece = document.createElement("div");
        piece.className = "piece";
        if (team.captain) piece.classList.add("piece--captain");
        piece.dataset.team = id;
        piece.style.setProperty("--team-color", team.color);

        const pawn = document.createElement("span");
        pawn.className = "pawn";
        const label = document.createElement("span");
        label.className = "piece-label";
        label.textContent = team.count > 1 ? `${id} ×${team.count}` : id;
        piece.append(pawn, label);

        if (team.character) {
            const image = new Image();
            image.alt = "";
            image.addEventListener("load", () => {
                const frames = team.frames ?? 1;
                const character = document.createElement("span");
                character.className = "character";
                const frame = document.createElement("span");
                frame.className = "character-frame";
                if (frames > 1) frame.classList.add("character-frame--sheet");
                frame.style.aspectRatio = `${image.naturalWidth / frames} / ${image.naturalHeight}`;
                frame.style.setProperty("--frames", frames);
                frame.append(image);
                character.append(frame);
                piece.classList.add("piece--character");
                pawn.replaceWith(character);
            }, { once: true });
            image.src = team.character;
        }

        place(piece, team.start);
        return piece;
    }

    function drawRoute() {
        const marks = document.createDocumentFragment();
        const { path } = selected;
        for (let i = 1; i < path.length; i++) {
            const [fromX, fromY] = path[i - 1];
            const [toX, toY] = path[i];
            const dx = toX - fromX;
            const dy = toY - fromY;
            const line = document.createElement("div");
            line.className = "route-segment";
            line.style.width = `${Math.hypot(dx, dy) / boardWidth * 100}%`;
            line.style.transform = `translateY(-50%) rotate(${Math.atan2(dy, dx)}rad)`;
            place(line, path[i - 1]);
            marks.append(line);
        }
        path.slice(1).forEach((pad, index) => {
            const marker = document.createElement("div");
            marker.className = index === path.length - 2 ? "route-step destination" : "route-step";
            place(marker, pad);
            marks.append(marker);
        });
        routeLayer.replaceChildren(marks);
    }

    function showControls() {
        for (const route of routes) {
            route.button.setAttribute("aria-pressed", String(route === selected));
            route.button.disabled = moving || completed;
        }
        play.disabled = moving;
        play.textContent = completed ? "다시 보기" : "이동 미리보기";
    }

    function showPreview() {
        drawRoute();
        status.textContent = selected.preview;
        showControls();
    }

    async function movePiece(id, from, path) {
        const piece = pieces[id];
        if (!reducedMotion.matches) piece.classList.add("is-running");
        for (const pad of path) {
            if (pad[0] !== from[0]) piece.style.setProperty("--facing", pad[0] < from[0] ? "-1" : "1");
            place(piece, pad);
            from = pad;
            if (!reducedMotion.matches) await new Promise(resolve => setTimeout(resolve, 270));
        }
        piece.classList.remove("is-running");
    }

    for (const [id, team] of Object.entries(teams)) {
        pieces[id] = createPiece(id, team);
        pieceLayer.append(pieces[id]);
    }

    for (const route of routes) {
        route.button.addEventListener("click", () => {
            selected = route;
            showPreview();
        });
    }

    play.addEventListener("click", async () => {
        if (moving) return;
        if (completed) {
            for (const [id, team] of Object.entries(teams)) {
                pieces[id].style.removeProperty("--facing");
                place(pieces[id], team.start);
            }
            completed = false;
            showPreview();
            return;
        }

        moving = true;
        showControls();
        status.textContent = "A조 말 두 개가 이동 중";
        await movePiece("A", selected.path[0], selected.path.slice(1));
        if (selected.capturedPath) {
            await movePiece("B", teams.B.start, selected.capturedPath);
            status.textContent = "B조 잡기 성공 · 상대 말 3칸 후퇴";
        } else {
            status.textContent = "A조 말 두 개가 중앙 쉼터에 도착";
        }
        completed = true;
        moving = false;
        showControls();
    });

    showPreview();
})();
