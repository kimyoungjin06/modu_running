const timeZone = "Asia/Seoul";
const forecastHorizon = 16;
const directions = ["북", "북동", "동", "남동", "남", "남서", "서", "북서"];

export async function mountRaceForecast(container, { date, latitude, longitude, hours }) {
    const status = container.querySelector("[data-forecast-status]");
    const today = new Date().toLocaleDateString("sv-SE", { timeZone });
    const daysUntilRace = (Date.parse(date) - Date.parse(today)) / 86400000;
    if (daysUntilRace < 0) {
        status.textContent = "대회 날짜가 지났습니다. 아래는 대회일의 기후평년값입니다.";
        return;
    }
    if (daysUntilRace >= forecastHorizon) {
        status.textContent = "아직 대회일 예보가 나오지 않았습니다. 지금은 아래 기후평년값을 참고하세요.";
        return;
    }

    status.textContent = "대회일 예보를 확인하는 중입니다.";
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.search = new URLSearchParams({
        latitude, longitude,
        timezone: timeZone,
        hourly: [
            "temperature_2m", "apparent_temperature", "precipitation_probability", "wind_speed_10m",
            "wind_gusts_10m", "wind_direction_10m", "cloud_cover"
        ].join(","),
        forecast_days: daysUntilRace + 1,
        wind_speed_unit: "ms"
    });
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) {
        throw new Error("Weather forecast request failed");
    }
    const { hourly } = await response.json();
    const list = container.querySelector("[data-forecast-hours]");
    for (const hour of hours) {
        const index = hourly?.time?.indexOf(`${date}T${hour}`);
        const temperature = hourly?.temperature_2m?.[index];
        if (!Number.isFinite(temperature)) {
            continue;
        }

        const item = document.createElement("li");
        const localTime = document.createElement("time");
        localTime.dateTime = `${date}T${hour}+09:00`;
        localTime.textContent = hour;
        const reading = document.createElement("strong");
        reading.textContent = `${Math.round(temperature)}℃`;
        item.append(localTime, reading);
        for (const [name, value, unit] of [
            ["체감", hourly.apparent_temperature?.[index], "℃"],
            ["강수확률", hourly.precipitation_probability?.[index], "%"],
            ["풍속", hourly.wind_speed_10m?.[index], "m/s"],
            ["돌풍", hourly.wind_gusts_10m?.[index], "m/s"],
            ["구름", hourly.cloud_cover?.[index], "%"]
        ]) {
            if (Number.isFinite(value)) {
                const line = document.createElement("span");
                line.textContent = `${name} ${Math.round(value)}${unit}`;
                item.append(line);
            }
        }
        const windBearing = hourly.wind_direction_10m?.[index];
        if (Number.isFinite(windBearing)) {
            const direction = document.createElement("span");
            direction.textContent = `풍향 ${directions[Math.round(windBearing / 45) % directions.length]}풍`;
            item.append(direction);
        }
        list.append(item);
    }
    if (!list.children.length) {
        status.textContent = "아직 대회일 시간대별 예보가 제공되지 않았습니다.";
        return;
    }

    status.textContent = "한국 시간 기준 · 돌풍은 직전 한 시간의 최대 풍속입니다.";
    list.hidden = false;
    container.querySelector("[data-forecast-normal]").hidden = true;
    container.querySelector("[data-forecast-source]").hidden = false;
}
