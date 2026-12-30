(() => {
    const detail = document.getElementById("training-detail");
    const breadcrumb = document.getElementById("breadcrumb-current");
    const id = new URLSearchParams(window.location.search).get("id");

    const renderList = items => items.map(item => `<li>${item}</li>`).join("");

    const renderReferences = training => {
        if (!training.references?.length) {
            return "";
        }

        return `
            <section class="detail-section references-section">
                <h2>근거와 참고 자료</h2>
                ${training.evidenceNote ? `<p class="evidence-note">${training.evidenceNote}</p>` : ""}
                <ol class="reference-list">
                    ${training.references.map((reference, index) => `
                        <li id="reference-${index + 1}">
                            <p class="reference-citation">
                                ${reference.authors}.
                                <a href="${reference.url}" target="_blank" rel="noopener noreferrer">${reference.title}</a>.
                                <em>${reference.journal}</em> (${reference.year}).
                                ${reference.doi ? `<span>DOI: ${reference.doi}</span>` : ""}
                            </p>
                            <p class="reference-supports"><strong>이 글에서 참고한 내용</strong>${reference.supports}</p>
                        </li>
                    `).join("")}
                </ol>
            </section>
        `;
    };

    const renderCourseMap = ({
        gpx, officialMap, profile, distance = profile?.at(-1)[0],
        label = "풀코스", officialMapLabel = "공식 코스맵", gpxLabel = "참고용 GPX 받기"
    }) => `
        <div class="article-course-map" data-course-map>
            <div class="course-map-stage">
                <div class="course-map-view" data-map-view role="region" aria-label="${label} 지도"></div>
                <div class="course-map-distance">${label} <strong>${distance} <span>km</span></strong></div>
                <div class="course-map-tools">
                    <button type="button" data-map-reset hidden>전체 보기</button>
                    <button type="button" data-map-pan aria-pressed="false" hidden>지도 이동</button>
                </div>
            </div>
            <p class="course-map-status" data-map-status role="status">지도를 불러오는 중입니다.</p>
            <div class="course-map-layers" data-course-layers hidden>
                <span class="course-route-key">코스</span>
                <button type="button" data-course-layer="water" aria-pressed="true">급수대 <span></span></button>
                <button type="button" data-course-layer="restroom" aria-pressed="true">공중화장실 <span></span></button>
                <span class="course-banana-key" data-course-bananas hidden><span aria-hidden="true">🍌</span> <span data-banana-distance></span></span>
            </div>
            <details class="course-restrooms" data-course-restrooms hidden>
                <summary>공중화장실 위치 보기</summary>
                <div data-course-restroom-buttons></div>
            </details>
            <figure class="course-elevation" data-course-elevation hidden>
                <figcaption>
                    ${profile
                        ? "<div><strong>고도표</strong><span>공식 고저도 요약</span></div>"
                        : "<div><strong>거리로 코스 살펴보기</strong></div>"}
                    <output for="course-distance" data-course-output></output>
                </figcaption>
                ${profile ? '<canvas role="img" aria-label="약 26km와 34.6km에 오르막이 있는 풀코스 고저도"></canvas>' : ""}
                <div class="course-distance-control">
                    <label class="sr-only" for="course-distance">${profile ? "거리별 고도 탐색" : "거리별 코스 탐색"}</label>
                    <input id="course-distance" type="range" min="0" max="${distance}" value="0" step="any">
                </div>
                <div class="course-map-landmarks" data-course-landmarks></div>
            </figure>
            <div class="course-map-actions">
                <a href="${gpx}" download>${gpxLabel} <span aria-hidden="true">↓</span></a>
                <a href="${officialMap}" target="_blank" rel="noopener noreferrer">${officialMapLabel} <span aria-hidden="true">↗</span></a>
            </div>
        </div>
    `;

    const renderRaceForecast = ({ dateLabel, officialForecast, normals, locationLabel, normalsLabel }) => `
        <section class="article-race-forecast" data-race-forecast aria-label="대회일 날씨">
            <div class="race-forecast-head">
                <h3>대회일 날씨</h3>
                <p>${dateLabel} · ${locationLabel}</p>
            </div>
            <p class="race-forecast-status" data-forecast-status role="status">대회일 예보가 제공되면 여기에 표시됩니다.</p>
            <ul class="race-forecast-hours" data-forecast-hours hidden></ul>
            <p class="race-forecast-normal" data-forecast-normal>${dateLabel} ${normalsLabel} 평년값 <strong>최저 ${normals.low.toFixed(1)}℃ / 최고 ${normals.high.toFixed(1)}℃</strong></p>
            <div class="race-forecast-sources">
                <a href="${officialForecast}" target="_blank" rel="noopener noreferrer">기상청 날씨누리 ↗</a>
                <a href="https://open-meteo.com/" data-forecast-source target="_blank" rel="noopener noreferrer" hidden>예보 데이터 · Open-Meteo</a>
            </div>
        </section>
    `;

    const renderArticleSection = section => `
        <section class="article-section"${section.id ? ` id="${section.id}"` : ""}>
            <h2>${section.title}</h2>
            ${section.formula ? `<p class="article-formula">${section.formula}</p>` : ""}
            ${(section.paragraphs || []).map(paragraph => `<p>${paragraph}</p>`).join("")}
            ${section.courseMap ? renderCourseMap(section.courseMap) : ""}
            ${section.raceForecast ? renderRaceForecast(section.raceForecast) : ""}
            ${section.image ? `
                <figure class="article-inline-figure">
                    <img src="${section.image}" alt="${section.imageAlt}" loading="lazy" decoding="async">
                    ${section.imageCaption ? `<figcaption>${section.imageCaption}</figcaption>` : ""}
                </figure>
            ` : ""}
            ${section.items ? `
                <div class="article-item-list">
                    ${section.items.map(item => `
                        <article class="article-item">
                            <h3>${item.heading}</h3>
                            <p>${item.text}</p>
                        </article>
                    `).join("")}
                </div>
            ` : ""}
            ${section.steps ? `<ol class="article-steps">${renderList(section.steps)}</ol>` : ""}
            ${(section.checklist || []).map(group => `
                <div class="article-checklist">
                    <h3>${group.heading}</h3>
                    <ul>
                        ${group.items.map(item => `
                            <li><label><input type="checkbox"><span>${item}</span></label></li>
                        `).join("")}
                    </ul>
                </div>
            `).join("")}
            ${section.callout ? `<aside class="article-callout">${section.callout}</aside>` : ""}
        </section>
    `;

    const renderArticle = training => {
        document.title = `${training.title} | MODU RUNNING`;
        document.querySelector('meta[name="description"]').content = training.summary;
        breadcrumb.textContent = training.title;

        detail.classList.add("article-detail");
        detail.innerHTML = `
            <header class="article-head">
                <div class="article-head-copy">
                    <p class="detail-category">${training.category}</p>
                    <p class="article-source">${training.sourceLabel}</p>
                    <h1 class="detail-title">${training.title}</h1>
                    <p class="detail-summary">${training.summary}</p>
                    <div class="detail-meta">
                        <span>작성 ${training.author}</span>
                        <span>${training.level}</span>
                        <span>${training.duration}</span>
                        <span>원문 작성 ${training.updated}</span>
                    </div>
                </div>
                <figure class="article-hero-figure">
                    <img src="${training.heroImage}" alt="${training.heroAlt}">
                    ${training.heroCredit ? `<figcaption>${training.heroCredit}</figcaption>` : ""}
                </figure>
            </header>
            <div class="article-layout">
                <article class="article-body">
                    ${(training.articleSections || []).map(renderArticleSection).join("")}
                    ${renderReferences(training)}
                </article>
                <aside class="article-aside">
                    <div class="article-aside-inner">
                        <section>
                            <h2>이 글에 대해</h2>
                            <div class="article-author">
                                <img src="${training.authorImage}" alt="${training.authorImageAlt}">
                                <strong>${training.author}</strong>
                            </div>
                            <p>${training.authorNote}</p>
                        </section>
                        ${training.keyPoints ? `
                            <section>
                                <h2>먼저 기억할 것</h2>
                                <ul>${renderList(training.keyPoints)}</ul>
                            </section>
                        ` : ""}
                        ${training.glossary?.length ? `
                            <section>
                                <h2>용어 주석</h2>
                                <dl class="article-glossary">
                                    ${training.glossary.map(item => `
                                        <div>
                                            <dt>${item.term}<span>${item.english}</span></dt>
                                            <dd>${item.definition}</dd>
                                        </div>
                                    `).join("")}
                                </dl>
                            </section>
                        ` : ""}
                        <section>
                            <h2>핵심 키워드</h2>
                            <div class="detail-tags">
                                ${training.purposeTags.map(tag => `<span class="tag"># ${tag}</span>`).join("")}
                            </div>
                        </section>
                    </div>
                </aside>
            </div>
        `;

        const mapSection = (training.articleSections || []).find(section => section.courseMap);
        if (mapSection) {
            const courseMap = detail.querySelector("[data-course-map]");
            const initializeMap = () => import("./training-course-map.js")
                .then(({ mountCourseMap }) => mountCourseMap(courseMap, mapSection.courseMap))
                .catch(() => {
                    courseMap.querySelector("[data-map-status]").textContent = "지도를 불러오지 못했습니다. 아래 코스 자료와 GPX를 이용할 수 있습니다.";
                });
            const observer = new IntersectionObserver(([entry]) => {
                if (entry.isIntersecting) {
                    observer.disconnect();
                    initializeMap();
                }
            }, { rootMargin: "350px" });
            observer.observe(courseMap);
        }

        const forecastSection = (training.articleSections || []).find(section => section.raceForecast);
        if (forecastSection) {
            const forecast = detail.querySelector("[data-race-forecast]");
            import("./training-race-forecast.js")
                .then(({ mountRaceForecast }) => mountRaceForecast(forecast, forecastSection.raceForecast))
                .catch(() => {
                    forecast.querySelector("[data-forecast-status]").textContent = "예보를 불러오지 못했습니다. 기상청 날씨누리를 확인해 주세요.";
                });
        }
    };

    const renderPaceTables = training => {
        if (!training.paceTable || !training.splitTable) {
            return "";
        }

        const paceColumns = training.paceColumns || [
            { key: "group", label: "그룹", header: true },
            { key: "goal", label: "목표 마라톤" },
            { key: "fast", label: "600m 질주", emphasis: true },
            { key: "pace", label: "1km 환산" },
            { key: "recovery", label: "200m 조깅" },
            { key: "total", label: "1세트" }
        ];
        const splitColumns = training.splitColumns || [
            { key: "group", label: "그룹", header: true },
            { key: "m200", label: "200m" },
            { key: "m400", label: "400m" },
            { key: "m600", label: "600m", emphasis: true }
        ];
        const renderTableHead = columns => columns.map(column => `<th>${column.label}</th>`).join("");
        const renderTableRow = (row, columns) => columns.map(column => {
            const content = column.emphasis ? `<strong>${row[column.key]}</strong>` : row[column.key];
            const tag = column.header ? "th" : "td";
            return `<${tag} data-label="${column.label}">${content}</${tag}>`;
        }).join("");

        return `
            <section class="detail-section pace-section">
                <h2>${training.paceTableTitle || "그룹별 메인 페이스"}</h2>
                <div class="table-scroll">
                    <table class="pace-table">
                        <thead>
                            <tr>${renderTableHead(paceColumns)}</tr>
                        </thead>
                        <tbody>
                            ${training.paceTable.map(row => `<tr>${renderTableRow(row, paceColumns)}</tr>`).join("")}
                        </tbody>
                    </table>
                </div>
            </section>
            <section class="detail-section split-section">
                <h2>${training.splitTableTitle || "트랙 스플릿 체크"}</h2>
                <div class="table-scroll">
                    <table class="pace-table compact">
                        <thead>
                            <tr>${renderTableHead(splitColumns)}</tr>
                        </thead>
                        <tbody>
                            ${training.splitTable.map(row => `<tr>${renderTableRow(row, splitColumns)}</tr>`).join("")}
                        </tbody>
                    </table>
                </div>
                <ul>${renderList(training.splitGuide)}</ul>
            </section>
        `;
    };

    const renderDetail = training => {
        if (training.type === "article") {
            renderArticle(training);
            return;
        }

        document.title = `${training.title} | MODU RUNNING`;
        document.querySelector('meta[name="description"]').content = training.summary;
        breadcrumb.textContent = training.title;

        detail.innerHTML = `
            <header class="detail-head">
                <p class="detail-category">${training.category}</p>
                <h1 class="detail-title">${training.title}</h1>
                <p class="detail-summary">${training.summary}</p>
                <div class="detail-meta">
                    <span>난이도 ${training.level}</span>
                    <span>${training.duration}</span>
                    ${training.designer ? `<span>훈련 디자인 ${training.designer}</span>` : ""}
                    <span>업데이트 ${training.updated}</span>
                </div>
            </header>
            <div class="detail-content">
                <div class="detail-main">
                    <section class="detail-section workout-section">
                        <h2>훈련 구성</h2>
                        <ol class="workout-steps">${renderList(training.structure)}</ol>
                    </section>
                    ${renderPaceTables(training)}
                    ${renderReferences(training)}
                </div>
                <aside class="detail-sidebar" aria-label="훈련 핵심 안내">
                    <div class="detail-sidebar-inner">
                    <section class="detail-section sidebar-section purpose-note">
                        <h2>훈련 목적</h2>
                        <p>${training.purpose}</p>
                        <div class="detail-tags">
                            ${training.purposeTags.map(tag => `<span class="tag"># ${tag}</span>`).join("")}
                        </div>
                    </section>
                    <section class="detail-section sidebar-section target-note">
                        <h2>추천 대상</h2>
                        <p>${training.recommendedFor}</p>
                    </section>
                    <section class="detail-section sidebar-section intensity-note">
                        <h2>강도 기준</h2>
                        <p>${training.intensity}</p>
                    </section>
                    ${training.termNotes ? `
                        <section class="detail-section sidebar-section terms-note">
                            <h2>용어 주석</h2>
                            <dl class="term-list">
                                ${training.termNotes.map(term => `
                                    <div>
                                        <dt>${term.term}</dt>
                                        <dd>${term.description}</dd>
                                    </div>
                                `).join("")}
                            </dl>
                        </section>
                    ` : ""}
                    <section class="detail-section sidebar-section mistakes-note">
                        <h2>자주 하는 실수</h2>
                        <ul class="compact-list">${renderList(training.mistakes)}</ul>
                    </section>
                    <section class="detail-section sidebar-section coach-note">
                        <h2>코치 노트</h2>
                        <p>${training.coachNote}</p>
                    </section>
                    <section class="detail-section sidebar-section caution-note">
                        <h2>주의사항</h2>
                        <p>${training.caution}</p>
                    </section>
                    </div>
                </aside>
            </div>
        `;
    };

    if (!id) {
        breadcrumb.textContent = "찾을 수 없음";
        detail.innerHTML = '<p class="empty-state">선택한 훈련 노트를 찾을 수 없습니다.</p>';
        return;
    }

    fetch("data/training.json")
        .then(response => {
            if (!response.ok) {
                throw new Error("훈련 데이터를 불러오지 못했습니다.");
            }
            return response.json();
        })
        .then(trainings => {
            const training = trainings.find(item => item.id === id);
            if (!training) {
                throw new Error("선택한 훈련이 없습니다.");
            }
            renderDetail(training);
            const target = document.getElementById(window.location.hash.slice(1));
            if (target) {
                const hero = detail.querySelector(".article-hero-figure img");
                Promise.allSettled([document.fonts.ready, hero?.decode()]).then(() => {
                    target.scrollIntoView({ behavior: "instant" });
                });
            }
        })
        .catch(() => {
            breadcrumb.textContent = "찾을 수 없음";
            detail.innerHTML = '<p class="empty-state">선택한 훈련 노트를 불러오지 못했습니다.</p>';
        });
})();
