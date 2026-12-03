// LISTING-SIVU

const searchInput = document.querySelector("#search");
const cards = document.querySelectorAll(".animal-card");
const status = document.querySelector("#status");

if (searchInput && status) {

    searchInput.addEventListener("input", () => {

        const searchTerm =
            searchInput.value.toLowerCase();

        localStorage.setItem(
            "animalSearch",
            searchTerm
        );

        let visibleCount = 0;

        cards.forEach(card => {

            const text =
                card.textContent.toLowerCase();

            if (
                text.includes(searchTerm)
            ) {

                card.style.display = "";
                visibleCount++;

            } else {

                card.style.display = "none";

            }

        });

        status.textContent =
            `Näytetään ${visibleCount} eläintä`;

    });

}


// CONTACT-SIVU

const form =
    document.getElementById("contactForm");

if (form) {

    form.addEventListener(
        "submit",
        function (e) {

            e.preventDefault();

            const name =
                document.getElementById("name");

            const email =
                document.getElementById("email");

            const message =
                document.getElementById("message");

            const nameError =
                document.getElementById("nameError");

            const emailError =
                document.getElementById("emailError");

            const messageError =
                document.getElementById("messageError");

            const formStatus =
                document.getElementById("formStatus");

            nameError.textContent = "";
            emailError.textContent = "";
            messageError.textContent = "";

            if (
                name.value.trim() === ""
            ) {

                nameError.textContent =
                    "Anna nimi";

                name.focus();
                return;

            }

            if (
                email.value.trim() === ""
            ) {

                emailError.textContent =
                    "Anna sähköposti";

                email.focus();
                return;

            }

            if (
                message.value.trim() === ""
            ) {

                messageError.textContent =
                    "Kirjoita viesti";

                message.focus();
                return;

            }

            localStorage.setItem(
                "contactName",
                name.value
            );

            localStorage.setItem(
                "contactEmail",
                email.value
            );

            formStatus.textContent =
                "Lomake valmis lähetettäväksi.";

        }
    );

}