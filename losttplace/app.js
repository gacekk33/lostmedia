(() => {

    "use strict";

    // ==========================================
    // CONFIGURATION
    // ==========================================

    const COLORS = [
        "#ffffff",
        "#c4c7cc",
        "#888b93",
        "#34363d",
        "#000000",

        "#ffb5c2",
        "#ff4fa3",
        "#d90067",
        "#7d1749",

        "#ff9f70",
        "#ff6b35",
        "#c94716",

        "#ffd166",
        "#ffe600",

        "#a5d65b",
        "#39b54a",
        "#087f45",

        "#9be7c4",
        "#52d6d6",
        "#168aad",

        "#2474d2",
        "#3546bd",
        "#7b61d1",

        "#b56be0",
        "#e6a8ff",

        "#8b5a2b",
        "#c18a55",
        "#f2d6b3"
    ];

    // Rozmiar siatki pikseli.
    const PIXEL_ZOOM = 10;

    const config = window.LOSTTPLACE_CONFIG || {};

    const configured =
        config.SUPABASE_URL &&
        config.SUPABASE_ANON_KEY &&
        !config.SUPABASE_URL.includes("TWOJ-") &&
        !config.SUPABASE_ANON_KEY.includes("TWOJ_");

    const database =
        configured && window.supabase
            ? window.supabase.createClient(
                config.SUPABASE_URL,
                config.SUPABASE_ANON_KEY
            )
            : null;


    // ==========================================
    // DOM
    // ==========================================

    const $ = id => document.getElementById(id);

    const palette = $("palette");

    const connectionStatus = $("connectionStatus");

    const pixelCount = $("pixelCount");

    const coordinates = $("coordinates");


    // ==========================================
    // MAP
    // ==========================================

    const map = L.map("map", {

        minZoom: 2,

        maxZoom: 19,

        worldCopyJump: true,

        zoomControl: true

    }).setView([20, 0], 2);


    L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        {

            maxZoom: 19,

            attribution:
                '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'

        }
    ).addTo(map);


    const pixelLayer = L.layerGroup().addTo(map);


    // ==========================================
    // STATE
    // ==========================================

    let selectedColor = "#ff4fa3";

    let currentTool = "paint";

    let drawing = false;

    let lastCell = null;

    let lastPaintTime = 0;

    const pixels = new Map();

    const pending = new Map();


    // ==========================================
    // CONNECTION STATUS
    // ==========================================

    function setStatus(message, connected = false) {

        connectionStatus.textContent = message;

        connectionStatus.style.color =
            connected ? "#45d69a" : "#ffb36b";

    }


    // ==========================================
    // PALETTE
    // ==========================================

    function createPalette() {

        COLORS.forEach(color => {

            const button = document.createElement("button");

            button.className = "swatch";

            button.style.background = color;

            button.title = color;

            if (color === selectedColor) {
                button.classList.add("selected");
            }

            button.addEventListener("click", () => {

                selectedColor = color;

                $("currentColor").style.background = color;

                document.querySelectorAll(".swatch")
                    .forEach(item => {
                        item.classList.toggle(
                            "selected",
                            item === button
                        );
                    });

            });

            palette.appendChild(button);

        });

        $("currentColor").style.background = selectedColor;

    }


    // ==========================================
    // PIXEL GRID
    // ==========================================

    function getCell(latlng) {

        const scale = 256 * Math.pow(2, PIXEL_ZOOM);

        const latitude = Math.max(
            -85.05112878,
            Math.min(85.05112878, latlng.lat)
        );

        const sin = Math.sin(latitude * Math.PI / 180);

        const x = Math.floor(
            (latlng.lng + 180) / 360 * scale
        );

        const y = Math.floor(
            (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI))
            * scale
        );

        return {

            x,

            y,

            key: `${x}:${y}`

        };

    }


    function getCellBounds(x, y) {

        const scale = 256 * Math.pow(2, PIXEL_ZOOM);

        const west =
            x / scale * 360 - 180;

        const east =
            (x + 1) / scale * 360 - 180;

        const n1 =
            Math.PI - 2 * Math.PI * y / scale;

        const n2 =
            Math.PI - 2 * Math.PI * (y + 1) / scale;

        const north =
            180 / Math.PI * Math.atan(Math.sinh(n1));

        const south =
            180 / Math.PI * Math.atan(Math.sinh(n2));

        return [
            [south, west],
            [north, east]
        ];

    }


    // ==========================================
    // RENDER PIXEL
    // ==========================================

    function renderPixel(key, color) {

        if (pixels.has(key)) {

            pixelLayer.removeLayer(
                pixels.get(key)
            );

            pixels.delete(key);

        }

        if (!color) return;

        const [x, y] = key.split(":").map(Number);

        if (!Number.isFinite(x) || !Number.isFinite(y)) {
            return;
        }

        const rectangle = L.rectangle(
            getCellBounds(x, y),
            {

                color: color,

                fillColor: color,

                fillOpacity: 1,

                opacity: 0.9,

                weight: 0.5,

                interactive: false

            }
        );

        rectangle.addTo(pixelLayer);

        pixels.set(key, rectangle);

    }


    function updatePixelCount() {

        pixelCount.textContent =
            pixels.size.toLocaleString("pl-PL");

    }


    // ==========================================
    // LOAD ALL PIXELS
    // ==========================================

    async function loadPixels() {

        if (!database) {

            setStatus("DATABASE NOT CONFIGURED");

            console.warn(
                "Supabase is not configured. Map works visually, but pixels will not synchronize."
            );

            return;

        }

        setStatus("LOADING PIXELS...");

        try {

            let offset = 0;

            const pageSize = 1000;

            while (true) {

                const { data, error } = await database
                    .from("pixels")
                    .select("cell_key,color")
                    .range(offset, offset + pageSize - 1);

                if (error) throw error;

                data.forEach(row => {

                    if (!row.color) return;

                    renderPixel(
                        row.cell_key,
                        row.color
                    );

                });

                if (data.length < pageSize) break;

                offset += pageSize;

            }

            updatePixelCount();

            setStatus("CONNECTED", true);

            listenForChanges();

        } catch (error) {

            console.error(error);

            setStatus("DATABASE ERROR");

        }

    }


    // ==========================================
    // REALTIME
    // ==========================================

    function listenForChanges() {

        database
            .channel("losttplace-global-canvas")

            .on(
                "postgres_changes",
                {
                    event: "*",
                    schema: "public",
                    table: "pixels"
                },
                payload => {

                    const row =
                        payload.new?.cell_key
                            ? payload.new
                            : payload.old;

                    if (!row?.cell_key) return;

                    // Nie nadpisuj lokalnej zmiany,
                    // która jeszcze czeka na zapis.
                    if (pending.has(row.cell_key)) return;

                    if (
                        payload.eventType === "DELETE" ||
                        !payload.new?.color
                    ) {

                        renderPixel(row.cell_key, null);

                    } else {

                        renderPixel(
                            row.cell_key,
                            payload.new.color
                        );

                    }

                    updatePixelCount();

                }
            )

            .subscribe(status => {

                if (status === "SUBSCRIBED") {

                    setStatus("LIVE SYNC", true);

                }

                if (status === "CHANNEL_ERROR") {

                    setStatus("SYNC ERROR");

                }

            });

    }


    // ==========================================
    // SAVE PIXEL
    // ==========================================

    async function savePixel(cell, color) {

        if (!database) return;

        pending.set(cell.key, true);

        try {

            let result;

            if (color) {

                result = await database
                    .from("pixels")
                    .upsert(
                        {

                            cell_key: cell.key,

                            x: cell.x,

                            y: cell.y,

                            color: color,

                            updated_at: new Date().toISOString()

                        },
                        {
                            onConflict: "cell_key"
                        }
                    );

            } else {

                result = await database
                    .from("pixels")
                    .delete()
                    .eq("cell_key", cell.key);

            }

            if (result.error) {
                throw result.error;
            }

        } catch (error) {

            console.error("Pixel save error:", error);

            setStatus("SAVE ERROR");

        } finally {

            pending.delete(cell.key);

        }

    }


    // ==========================================
    // PAINT
    // ==========================================

    function paintAt(latlng) {

        const cell = getCell(latlng);

        if (cell.key === lastCell) return;

        lastCell = cell.key;

        lastPaintTime = Date.now();

        const color =
            currentTool === "eraser"
                ? null
                : selectedColor;

        renderPixel(cell.key, color);

        updatePixelCount();

        savePixel(cell, color);

    }


    // ==========================================
    // MOUSE DRAWING
    // ==========================================

    map.on("mousedown", event => {

        if (event.originalEvent.button !== 0) return;

        drawing = true;

        lastCell = null;

        paintAt(event.latlng);

    });


    map.on("mousemove", event => {

        coordinates.textContent =
            `${event.latlng.lat.toFixed(4)}, ${event.latlng.lng.toFixed(4)}`;

        if (drawing) {

            paintAt(event.latlng);

        }

    });


    map.on("mouseup", () => {

        drawing = false;

    });


    map.on("mouseout", () => {

        drawing = false;

    });


    document.addEventListener("mouseup", () => {

        drawing = false;

    });


    // Kliknięcie i dotknięcie ekranu.
    map.on("click", event => {

        const cell = getCell(event.latlng);

        // Zwykły klik myszy jest już obsłużony przez mousedown.
        if (
            cell.key === lastCell &&
            Date.now() - lastPaintTime < 500
        ) {
            return;
        }

        lastCell = null;

        paintAt(event.latlng);

    });


    // ==========================================
    // TOOLS
    // ==========================================

    $("paintButton").addEventListener("click", () => {

        currentTool = "paint";

        $("paintButton").classList.add("active");

        $("eraserButton").classList.remove("active");

        $("mode").textContent = "PAINT";

    });


    $("eraserButton").addEventListener("click", () => {

        currentTool = "eraser";

        $("eraserButton").classList.add("active");

        $("paintButton").classList.remove("active");

        $("mode").textContent = "ERASER";

    });


    // ==========================================
    // NAVIGATION
    // ==========================================

    $("worldButton").addEventListener("click", () => {

        map.setView([20, 0], 2);

    });


    $("locationButton").addEventListener("click", () => {

        if (!navigator.geolocation) {

            alert("Geolocation is not supported.");

            return;

        }

        navigator.geolocation.getCurrentPosition(

            position => {

                map.setView(
                    [
                        position.coords.latitude,
                        position.coords.longitude
                    ],
                    12
                );

            },

            () => {

                alert("Could not get your location.");

            }

        );

    });


    // ==========================================
    // ABOUT DIALOG
    // ==========================================

    const dialog = $("aboutDialog");

    $("aboutButton").addEventListener("click", () => {

        dialog.showModal();

    });


    $("closeDialog").addEventListener("click", () => {

        dialog.close();

    });


    $("understandButton").addEventListener("click", () => {

        dialog.close();

    });


    // ==========================================
    // START
    // ==========================================

    createPalette();

    loadPixels();

})();
