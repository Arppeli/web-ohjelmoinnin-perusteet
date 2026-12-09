// =========================
// ASETUKSET
// =========================
// Kurssin rajapinta (luento 7, dia 41)
const API_BASE = "https://vectorsigma.org/briefer/api/v1";
const CUSTOMER_ID = "5"; // oma asiakasnumerosi

// Omat eläinkuvat: lataa kuvat images/-kansioon ja lisää rivi eläimen id:llä.
// Jos kuvaa ei löydy, käytetään rajapinnan omaa kuvaa.
// Esimerkki:
//   a1: { src: "images/a1.jpg", credit: "Kuvaajan nimi / Unsplash",
//         url: "https://unsplash.com/photos/..." },
const OWN_IMAGES = {
};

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

    // Haku toimii vain JavaScriptillä, joten näytetään se vasta nyt
    const searchTools = document.querySelector("#searchTools");
    if (searchTools) searchTools.hidden = false;

    let allItems = [];
    let nextUrl = null;
    let failedUrl = null;
    let loading = false;
    let queuedMore = false;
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

    // Kokeilee kuvia järjestyksessä; jos mikään ei lataudu, näytetään varateksti
    function createImage(sources, alt, eager) {
        const list = sources.filter(Boolean);
        if (list.length === 0) return createPlaceholder();

        const img = document.createElement("img");
        img.alt = alt;
        // Mitat estävät sivun hyppäämisen kuvien latautuessa (CSS rajaa korkeuden 250 px)
        img.width = 600;
        img.height = 250;
        img.decoding = "async";
        // Ensimmäisen näkymän kuvat ladataan heti, loput vasta lähellä näkymää
        img.loading = eager ? "eager" : "lazy";

        let index = 0;
        img.addEventListener("error", () => {
            index++;
            if (index < list.length) {
                img.src = list[index];
            } else {
                img.replaceWith(createPlaceholder());
            }
        });

        img.src = list[0];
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

    function createCard(item, index) {
        const name = clean(item.name, "Nimetön eläin");
        const kind = clean(item.kind);
        const adopted = item.adopted === true;

        const card = document.createElement("article");
        card.className = "animal-card" + (adopted ? " animal-card--adopted" : "");

        const own = OWN_IMAGES[item.id] || null;

        card.append(createImage(
            [own && own.src, clean(item.image)],
            kind ? `${name}, ${kind}` : name,
            index < 3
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

        if (own && own.credit && /^https?:\/\//.test(own.url || "")) {
            const link = document.createElement("a");
            link.href = own.url;
            link.target = "_blank";
            link.rel = "noopener";
            link.textContent = `Kuva: ${own.credit}`;
            card.append(link);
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

        animalsEl.replaceChildren(...visible.map((item, index) => createCard(item, index)));

        // Nappi pysyy näkyvissä latauksen ajan; se piilotetaan vasta, kun sivuja ei ole enää
        loadMoreBtn.hidden = !nextUrl;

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
        loadMoreBtn.setAttribute("aria-busy", "true");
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
            loadMoreBtn.removeAttribute("aria-busy");
        }

        render();

        // Jos "Näytä lisää" painettiin kesken latauksen, haetaan seuraava sivu nyt
        if (queuedMore) {
            queuedMore = false;
            if (nextUrl && !failedUrl) loadPage(nextUrl);
        }
    }

    searchInput.addEventListener("input", render);
    loadMoreBtn.addEventListener("click", () => {
        if (loading) {
            queuedMore = true; // painallus ei katoa, vaikka edellinen lataus kesken
            return;
        }
        if (nextUrl) loadPage(nextUrl);
    });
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
// UUTISET (etusivu)
// =========================

const newsEl = document.getElementById("news");

if (newsEl) {

    const NEWS_READ_KEY = "tassula-read-news";
    const NEWS_COUNT = 3;

    // Luetut uutiset muistetaan selaimessa (localStorage), myös uudelleenlatauksen jälkeen
    function getReadIds() {
        try {
            const saved = JSON.parse(localStorage.getItem(NEWS_READ_KEY));
            return Array.isArray(saved) ? saved.map(String) : [];
        } catch (error) {
            return [];
        }
    }

    function saveReadId(id) {
        const ids = getReadIds();
        if (!ids.includes(id)) ids.push(id);

        try {
            localStorage.setItem(NEWS_READ_KEY, JSON.stringify(ids));
        } catch (error) {
            // Tallennus ei onnistunut: uutinen pysyy luettuna vain tämän käynnin ajan
        }
    }

    // 2026-12-07 -> 7.12.2026
    function formatNewsDate(day) {
        const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day));
        return match ? `${Number(match[3])}.${Number(match[2])}.${match[1]}` : "";
    }

    function showNewsMessage(message) {
        const p = document.createElement("p");
        p.className = "news-status";
        p.textContent = message;
        newsEl.replaceChildren(p);
    }

    function setRead(article, button) {
        article.dataset.read = "true";
        button.textContent = "Luettu";
        button.setAttribute("aria-disabled", "true");
    }

    function createNewsItem(item, isRead) {
        const article = document.createElement("article");
        article.className = "news-item";
        article.dataset.id = String(item.id);
        article.dataset.read = "false";

        const dateText = formatNewsDate(item.date);
        if (dateText) {
            const dateLine = document.createElement("p");
            dateLine.className = "news-date";

            const time = document.createElement("time");
            time.dateTime = String(item.date).slice(0, 10);
            time.textContent = dateText;

            dateLine.append(time);
            article.append(dateLine);
        }

        // textContent: otsikko ja teksti näkyvät täsmälleen kuten rajapinta ne lähettää (esim. &)
        const title = document.createElement("h3");
        title.textContent = item.title === null || item.title === undefined ? "" : String(item.title);

        const text = document.createElement("p");
        text.textContent = item.text === null || item.text === undefined ? "" : String(item.text);

        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "Merkitse luetuksi";

        article.append(title, text, button);

        if (isRead) setRead(article, button);

        return article;
    }

    newsEl.addEventListener("click", event => {
        const button = event.target.closest("button");
        if (!button) return;

        const article = button.closest("[data-id]");
        if (!article || article.dataset.read === "true") return;

        saveReadId(article.dataset.id);
        setRead(article, button);
    });

    async function loadNews() {
        showNewsMessage("Ladataan uutisia…");

        try {
            const data = await fetchJson(buildUrl("/news"), showNewsMessage);

            const list = Array.isArray(data) ? data : (data && data.items);

            // Rajapinta antaa uusimman ensin: näytetään kolme ensimmäistä
            const items = (Array.isArray(list) ? list : [])
                .filter(item => item && item.id !== null && item.id !== undefined)
                .slice(0, NEWS_COUNT);

            if (items.length === 0) {
                showNewsMessage("Ei uutisia juuri nyt.");
                return;
            }

            const readIds = getReadIds();

            newsEl.replaceChildren(
                ...items.map(item => createNewsItem(item, readIds.includes(String(item.id))))
            );

        } catch (error) {
            // Uutispalvelun virhe ei saa rikkoa muuta etusivua
            showNewsMessage("Uutisia ei voitu ladata juuri nyt. Muu sivusto toimii normaalisti.");
        }
    }

    loadNews();
}


// =========================
// CONTACT-SIVU
// =========================

const form = document.getElementById("contactForm");

if (form) {

    const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    const formStatus = document.getElementById("formStatus");

    const fields = [
        {
            input: document.getElementById("name"),
            error: document.getElementById("nameError"),
            validate: value => value.trim() === "" ? "Anna nimi." : ""
        },
        {
            input: document.getElementById("email"),
            error: document.getElementById("emailError"),
            validate: value => {
                if (value.trim() === "") return "Anna sähköpostiosoite.";
                if (!EMAIL_PATTERN.test(value.trim())) {
                    return "Anna sähköpostiosoite muodossa nimi@esimerkki.fi.";
                }
                return "";
            }
        },
        {
            input: document.getElementById("message"),
            error: document.getElementById("messageError"),
            validate: value => value.trim() === "" ? "Kirjoita viesti." : ""
        }
    ];

    // Näyttää tai tyhjentää kentän virheen ja merkitsee kentän ei-kelvolliseksi
    function showFieldError(field, message) {
        field.error.textContent = message;
        if (message) {
            field.input.setAttribute("aria-invalid", "true");
        } else {
            field.input.removeAttribute("aria-invalid");
        }
    }

    // Virhe katoaa heti, kun kenttä korjataan
    fields.forEach(field => {
        field.input.addEventListener("input", () => {
            if (field.input.getAttribute("aria-invalid") === "true") {
                showFieldError(field, field.validate(field.input.value));
            }
        });
    });

    form.addEventListener("submit", function (e) {

        e.preventDefault();

        formStatus.textContent = "";

        let firstInvalid = null;

        fields.forEach(field => {
            const message = field.validate(field.input.value);
            showFieldError(field, message);
            if (message && !firstInvalid) firstInvalid = field.input;
        });

        // Kaikki virheet näytetään kerralla, ja fokus siirtyy ensimmäiseen virheeseen
        if (firstInvalid) {
            firstInvalid.focus();
            return;
        }

        const name = fields[0].input.value.trim();
        const email = fields[1].input.value.trim();

        try {
            localStorage.setItem("contactName", name);
            localStorage.setItem("contactEmail", email);
        } catch (error) {
            // Tallennus ei ole välttämätön; lomake toimii ilman sitä
        }

        // Yhteenveto live-alueelle ilman sivun latausta
        setTimeout(() => {
            formStatus.textContent =
                `Lomake valmis lähetettäväksi. Nimi: ${name}, sähköposti: ${email}.`;
        }, 50);
    });
}