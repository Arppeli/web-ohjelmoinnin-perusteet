const searchInput = document.querySelector("#search");
const cards = document.querySelectorAll(".animal-card");
const status = document.querySelector("#status");

searchInput.addEventListener("input", () => {
    const searchTerm = searchInput.value.toLowerCase();

    let visibleCount = 0;

    cards.forEach(card => {
        const text = card.textContent.toLowerCase();

        if (text.includes(searchTerm)) {
            card.style.display = "";
            visibleCount++;
        } else {
            card.style.display = "none";
        }
    });

    status.textContent =
        `Näytetään ${visibleCount} eläintä`;
});