// =========================
// ASETUKSET
// =========================
// Kurssin rajapinta (luento 7, dia 41)
const API_BASE = "https://vectorsigma.org/briefer/api/v1";
const CUSTOMER_ID = "5"; // oma asiakasnumerosi

const MAX_RETRIES = 3; // 429-vastauksen uudelleenyritykset
const MAX_WAIT_MS = 10000; // pisin odotus yhden yrityksen välillä

// Osoitteet rakennetaan URL-oliolla, ei liimaamalla
function buildUrl(path, params = {}) {
    const url = new URL(API_BASE + path);
    url.searchParams.set("customer", CUSTOMER_ID);
    url.searchParams.set("lang", "fi");
    for (const [key, value] of Object.entries(params)) {
        url.searchParams.set(key, value);
    }
    return url.toString();
}

function itemsUrl(cursor) {
    return cursor ? buildUrl("/items", { cursor }) : buildUrl("/items");
}

function customerUrl() {
    return buildUrl("/customer");
}


// =========================
// APUFUNKTIOT
// =========================

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Palauttaa arvon tekstinä tai varatekstin, jos arvo on tyhjä.
// Näin sivulle ei koskaan tule "null" tai "undefined".
function clean(value, fallback = "") {
    if (value === null || value === undefined) return fallback;
    const text = String(value).trim();
    if (text === "" || text === "null" || text === "undefined") return fallback;
    return text;
}

// Ottaa ensimmäisen löytyvän kentän (API:n kenttien nimet voivat vaihdella)
function pick(obj, keys) {
    if (!obj) return null;
    for (const key of keys) {
        if (obj[key] !== null && obj[key] !== undefined && obj[key] !== "") {
            return obj[key];
        }
    }
    return null;
}

// Hakee JSONin. 429: odottaa ja yrittää uudelleen, lopulta luovuttaa.
async function fetchJson(url, onWait) {
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {

        let response;

        try {
            response = await fetch(url);
        } catch (error) {
            throw new Error(
                "Yhteys palvelimeen epäonnistui. Tarkista verkkoyhteys ja yritä uudelleen."
            );
        }

        if (response.status === 429) {

            if (attempt === MAX_RETRIES) {
                throw new Error(
                    "Palvelin on tällä hetkellä ruuhkautunut. Yritä hetken kuluttua uudelleen."
                );
            }

            const retryAfter = Number(response.headers.get("Retry-After"));
            const waitMs = Math.min(
                retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt,
                MAX_WAIT_MS
            );

            if (onWait) {
                onWait(
                    `Palvelin on kiireinen, yritetään uudelleen (${attempt + 1}/${MAX_RETRIES})…`
                );
            }

            await sleep(waitMs);
            continue;
        }

        if (!response.ok) {
            throw new Error(
                `Tietojen haku epäonnistui (virhe ${response.status}). Yritä uudelleen.`
            );
        }

        try {
            return await response.json();
        } catch (error) {
            throw new Error("Palvelimen vastaus oli virheellinen. Yritä uudelleen.");
        }
    }
}


// =========================
// LISTING-SIVU
// =========================

const animalsEl = document.querySelector("#animals");

if (animalsEl) {

    const searchInput = document.querySelector("#search");
    const statusEl = document.querySelector("#status");
    const errorBox = document.querySelector("#error");
    const errorText = document.querySelector("#errorText");
    const retryBtn = document.querySelector("#retry");
    const loadMoreBtn = document.querySelector("#loadMore");

    let allItems = [];
    let nextUrl = null;
    let failedUrl = null;
    let loading = false;
    let total = null;

    function setStatus(message) {
        statusEl.textContent = message;
    }

    // "next" on rajapinnan kirjanmerkki (cursor): annetaan takaisin sellaisenaan
    function toUrl(next) {
        return itemsUrl(String(next));
    }

    function createPlaceholder() {
        const div = document.createElement("div");
        div.className = "animal-placeholder";
        div.textContent = "Kuva ei ole saatavilla";
        return div;
    }

    function createImage(src, alt) {
        if (!src) return createPlaceholder();

        const img = document.createElement("img");
        img.alt = alt;
        img.loading = "lazy";
        img.src = src;

        // Jos kuva ei lataudu, näytetään varakuva rikkinäisen kuvan sijaan
        img.addEventListener("error", () => img.replaceWith(createPlaceholder()));

        return img;
    }

    const SEX_LABELS = { female: "naaras", male: "uros" };

    function formatAge(value) {
        if (value === null || value === undefined || value === "") return "";
        const years = Number(value);
        if (Number.isNaN(years)) return "";
        if (years < 1) return "alle 1 vuosi";
        return years === 1 ? "1 vuosi" : `${years} vuotta`;
    }

    function parseDay(day) {
        const date = new Date(`${day}T12:00`);
        return Number.isNaN(date.getTime()) ? null : date;
    }

    function traitsOf(item) {
        return Array.isArray(item.traits)
            ? item.traits.map(t => clean(t)).filter(Boolean)
            : [];
    }

    // Esim. "Marsu, valkoruskea, naaras, alle 1 vuosi"
    function describe(item) {
        const kind = clean(item.kind);
        return [
            kind.charAt(0).toUpperCase() + kind.slice(1),
            clean(item.colour),
            SEX_LABELS[item.sex] || "",
            formatAge(item.age_years)
        ].filter(Boolean).join(", ");
    }

    function addLine(card, label, text, className) {
        if (!text) return;
        const p = document.createElement("p");
        if (className) p.className = className;
        if (label) {
            const strong = document.createElement("strong");
            strong.textContent = `${label}: `;
            p.append(strong);
        }
        p.append(text);
        card.append(p);
    }

    function createCard(item) {
        const name = clean(item.name, "Nimetön eläin");
        const kind = clean(item.kind);
        const adopted = item.adopted === true;

        const card = document.createElement("article");
        card.className = "animal-card" + (adopted ? " animal-card--adopted" : "");

        card.append(createImage(
            clean(item.image),
            kind ? `${name}, ${kind}` : name
        ));

        const heading = document.createElement("h3");
        heading.textContent = name;
        card.append(heading);

        if (adopted) {
            addLine(card, "", "Adoptoitu – löysi kodin!", "animal-badge");
        }

        addLine(card, "", describe(item));
        addLine(card, "", clean(item.story));
        addLine(card, "Luonne", traitsOf(item).join(", "));

        const arrived = parseDay(clean(item.arrived));
        if (arrived) {
            if (adopted) {
                addLine(card, "Saapui", arrived.toLocaleDateString("fi-FI"));
            } else {
                const days = Math.floor((Date.now() - arrived.getTime()) / 86400000);
                if (days >= 0) {
                    addLine(card, "Odottanut kotia", `${days} päivää`);
                }
            }
        }

        return card;
    }

    function searchText(item) {
        return [
            clean(item.name),
            clean(item.kind),
            clean(item.colour),
            traitsOf(item).join(" "),
            item.adopted === true ? "adoptoitu" : ""
        ].join(" ").toLowerCase();
    }

    // Piirtää kortit uudelleen: E3:n suodatin toimii kaikelle ladatulle datalle
    function render() {
        const term = searchInput.value.trim().toLowerCase();
        const visible = allItems.filter(item => searchText(item).includes(term));

        animalsEl.replaceChildren(...visible.map(createCard));

        loadMoreBtn.hidden = !nextUrl || loading;

        if (loading) return;

        if (!errorBox.hidden && allItems.length === 0) {
            setStatus("");
        } else if (allItems.length === 0) {
            setStatus("Eläimiä ei löytynyt.");
        } else if (visible.length === 0) {
            setStatus("Haulla ei löytynyt eläimiä.");
        } else {
            setStatus(
                term === "" && total !== null
                    ? `Näytetään ${allItems.length}/${total} eläintä`
                    : `Näytetään ${visible.length} eläintä` +
                      (nextUrl ? " (haku koskee vain ladattuja)" : "")
            );
        }
    }

    async function loadPage(url) {
        if (loading) return;

        loading = true;
        loadMoreBtn.hidden = true;
        errorBox.hidden = true;
        setStatus("Ladataan…");

        try {
            const data = await fetchJson(url, setStatus);

            const list = Array.isArray(data)
                ? data
                : (data && (data.items ?? data.results)) || [];

            allItems = allItems.concat(Array.isArray(list) ? list : []);

            if (data && typeof data.total === "number") total = data.total;

            const next = Array.isArray(data) ? null : (data && data.next);
            nextUrl = next ? toUrl(next) : null;
            failedUrl = null;

        } catch (error) {
            failedUrl = url;
            errorText.textContent = error.message;
            errorBox.hidden = false;
        } finally {
            loading = false;
        }

        render();
    }

    searchInput.addEventListener("input", render);
    loadMoreBtn.addEventListener("click", () => loadPage(nextUrl));
    retryBtn.addEventListener("click", () => loadPage(failedUrl));

    loadPage(itemsUrl());
}


// =========================
// ASIAKKAAN TIEDOT (aukioloajat)
// =========================

const customerBox = document.querySelector("#customerInfo");

if (customerBox) {

    function hoursLines(hours) {
        if (!hours) return [];
        if (typeof hours === "string") return [hours];

        if (Array.isArray(hours)) {
            return hours.map(h => {
                if (typeof h === "string") return h;
                const day = clean(pick(h, ["day", "days", "name"]));
                const time = clean(
                    pick(h, ["hours", "time"]) ??
                    (h && h.open && h.close ? `${h.open}–${h.close}` : "")
                );
                return `${day} ${time}`.trim();
            }).filter(Boolean);
        }

        if (typeof hours === "object") {
            return Object.entries(hours)
                .map(([day, time]) => `${clean(day)}: ${clean(time, "suljettu")}`);
        }

        return [];
    }

    async function loadCustomer() {
        customerBox.textContent = "Ladataan…";

        try {
            const data = await fetchJson(
                customerUrl(),
                message => { customerBox.textContent = message; }
            );

            const lines = hoursLines(
                pick(data, ["openingHours", "opening_hours", "hours", "aukioloajat"])
            );

            if (lines.length === 0) {
                customerBox.textContent = "Aukioloaikoja ei ole saatavilla.";
                return;
            }

            const list = document.createElement("ul");
            lines.forEach(line => {
                const li = document.createElement("li");
                li.textContent = line;
                list.append(li);
            });
            customerBox.replaceChildren(list);

        } catch (error) {
            customerBox.textContent = `${error.message} Aukioloaikoja ei voitu hakea.`;
        }
    }

    loadCustomer();
}


// =========================
// CONTACT-SIVU
// =========================

const form = document.getElementById("contactForm");

if (form) {

    form.addEventListener("submit", function (e) {

        e.preventDefault();

        const name = document.getElementById("name");
        const email = document.getElementById("email");
        const message = document.getElementById("message");

        const nameError = document.getElementById("nameError");
        const emailError = document.getElementById("emailError");
        const messageError = document.getElementById("messageError");
        const formStatus = document.getElementById("formStatus");

        nameError.textContent = "";
        emailError.textContent = "";
        messageError.textContent = "";
        formStatus.textContent = "";

        if (name.value.trim() === "") {
            nameError.textContent = "Anna nimi";
            name.focus();
            return;
        }

        if (email.value.trim() === "") {
            emailError.textContent = "Anna sähköposti";
            email.focus();
            return;
        }

        if (message.value.trim() === "") {
            messageError.textContent = "Kirjoita viesti";
            message.focus();
            return;
        }

        localStorage.setItem("contactName", name.value);
        localStorage.setItem("contactEmail", email.value);

        formStatus.textContent = "Lomake valmis lähetettäväksi.";
    });
}