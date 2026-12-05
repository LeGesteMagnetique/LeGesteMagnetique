const contactForm = document.querySelector("#contact-form");
const photoInput = document.querySelector("#photo-input");
const previewWrap = document.querySelector("#photo-preview-wrap");
const photoPreview = document.querySelector("#photo-preview");
const photoFilename = document.querySelector("#photo-filename");
const removePhoto = document.querySelector("#remove-photo");
const photoBase64 = document.querySelector("#photo-base64");
const photoFilenameValue = document.querySelector("#photo-filename-value");
const photoMimeType = document.querySelector("#photo-mime-type");
const formStatus = document.querySelector("#form-status");
const submitButton = contactForm.querySelector(".form-submit");
const reviewForm = document.querySelector("#review-form");
const reviewStatus = document.querySelector("#review-status");
const reviewSubmit = reviewForm.querySelector(".review-submit");
const contactNonceInput = document.querySelector("#contact-request-nonce");
const reviewNonceInput = document.querySelector("#review-request-nonce");
const birthDateInput = contactForm.querySelector('input[name="birthDate"]');
const today = new Date();
today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
birthDateInput.max = today.toISOString().slice(0, 10);
const mobileMenu = document.querySelector(".mobile-menu");
let photoUrl = "";
let submissionPending = false;
let reviewPending = false;
let contactNonce = "";
let reviewNonce = "";
let responseTimer;
let reviewTimer;

window.renderPublishedReviews = function (reviews) {
  const container = document.querySelector(".published-reviews");
  container.replaceChildren();
  if (!Array.isArray(reviews) || reviews.length === 0) {
    container.textContent = "Aucun avis publié pour le moment. Votre retour pourra apparaître ici après validation.";
    return;
  }
  reviews.forEach((review) => {
    if (!review || !Number.isInteger(Number(review.rating)) || Number(review.rating) < 1 || Number(review.rating) > 5) return;
    const card = document.createElement("article");
    card.className = "published-review";
    const stars = document.createElement("div");
    stars.className = "published-review-stars";
    stars.setAttribute("aria-label", `${Number(review.rating)} étoiles sur 5`);
    stars.textContent = "★".repeat(Number(review.rating)) + "☆".repeat(5 - Number(review.rating));
    const quote = document.createElement("blockquote");
    quote.textContent = String(review.review || "");
    const author = document.createElement("p");
    author.className = "published-review-author";
    author.textContent = String(review.name || "");
    card.append(stars, quote, author);
    container.append(card);
  });
  if (!container.childElementCount) container.textContent = "Aucun avis publié pour le moment.";
};

function loadPublishedReviews() {
  const source = new URL(reviewForm.action);
  source.searchParams.set("action", "published");
  source.searchParams.set("callback", "renderPublishedReviews");
  const script = document.createElement("script");
  script.src = source.toString();
  script.async = true;
  script.onerror = () => {
    document.querySelector(".published-reviews").textContent = "Les avis publiés ne sont pas disponibles pour le moment.";
  };
  document.head.append(script);
}

loadPublishedReviews();

function setStatus(element, message, success = false) {
  element.classList.toggle("is-success", success);
  element.textContent = message;
}

function createRequestNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

mobileMenu.querySelectorAll("nav a").forEach((link) => {
  link.addEventListener("click", () => {
    mobileMenu.open = false;
  });
});

function isAppsScriptOrigin(origin) {
  return origin === "https://script.google.com" ||
    origin === "https://script.googleusercontent.com" ||
    /^https:\/\/[a-z0-9-]+-script\.googleusercontent\.com$/i.test(origin);
}

photoInput.addEventListener("change", () => {
  const file = photoInput.files[0];
  if (photoUrl) URL.revokeObjectURL(photoUrl);
  photoUrl = "";
  if (!file) {
    previewWrap.hidden = true;
    return;
  }
  photoUrl = URL.createObjectURL(file);
  photoPreview.src = photoUrl;
  photoFilename.textContent = file.name;
  previewWrap.hidden = false;
});

removePhoto.addEventListener("click", () => {
  photoInput.value = "";
  if (photoUrl) URL.revokeObjectURL(photoUrl);
  photoUrl = "";
  previewWrap.hidden = true;
});

window.addEventListener("message", (event) => {
  if (!isAppsScriptOrigin(event.origin) || event.data?.type !== "le-geste-mail-result" || typeof event.data.ok !== "boolean") return;
  const contactResponse = event.data.nonce === contactNonce ||
    (!event.data.nonce && event.source === document.querySelector("#mail-response-frame").contentWindow);
  const reviewResponse = event.data.nonce === reviewNonce ||
    (!event.data.nonce && event.source === document.querySelector("#review-response-frame").contentWindow);
  if (submissionPending && contactNonce && contactResponse) {
    clearTimeout(responseTimer);
    submissionPending = false;
    contactNonce = "";
    submitButton.disabled = false;
    setStatus(formStatus, event.data.ok
      ? "Merci, votre demande a bien été envoyée."
      : "L’envoi a échoué. Vérifiez les informations ou écrivez-moi directement à legestemagnetique@gmail.com.", event.data.ok);
    if (event.data.ok) {
      contactForm.reset();
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      photoUrl = "";
      previewWrap.hidden = true;
    }
  } else if (reviewPending && reviewNonce && reviewResponse) {
    clearTimeout(reviewTimer);
    reviewPending = false;
    reviewNonce = "";
    reviewSubmit.disabled = false;
    setStatus(reviewStatus, event.data.ok
      ? "Merci pour votre avis ! Il a bien été envoyé à Jérémy pour vérification avant publication."
      : "L’envoi a échoué. Vous pouvez réessayer dans un instant.", event.data.ok);
    if (event.data.ok) reviewForm.reset();
  }
});

contactForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!contactForm.reportValidity() || submissionPending) return;
  submissionPending = true;
  submitButton.disabled = true;
  contactNonce = createRequestNonce();
  contactNonceInput.value = contactNonce;
  const photo = photoInput.files[0];
  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
  if (photo && (!allowedTypes.includes(photo.type) || photo.size > 5 * 1024 * 1024)) {
    submissionPending = false;
    contactNonce = "";
    contactNonceInput.value = "";
    submitButton.disabled = false;
    setStatus(formStatus, "La photo doit être au format JPEG, PNG ou WebP et faire 5 Mo maximum.");
    return;
  }
  setStatus(formStatus, photo ? "Préparation de la photo…" : "Envoi de votre demande…");
  try {
    photoBase64.value = "";
    photoFilenameValue.value = "";
    photoMimeType.value = "";
    if (photo) {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(photo);
      });
      photoBase64.value = String(dataUrl).split(",", 2)[1] || "";
      photoFilenameValue.value = photo.name;
      photoMimeType.value = photo.type;
    }
    setStatus(formStatus, "Envoi de votre demande…");
    contactForm.submit();
    responseTimer = setTimeout(() => {
      submissionPending = false;
      contactNonce = "";
      contactNonceInput.value = "";
      submitButton.disabled = false;
      setStatus(formStatus, "La confirmation tarde. Vérifiez votre boîte mail avant de renvoyer la demande, pour éviter un doublon.");
    }, 45000);
  } catch {
    submissionPending = false;
    contactNonce = "";
    contactNonceInput.value = "";
    submitButton.disabled = false;
    setStatus(formStatus, "La photo n’a pas pu être préparée. Réessayez ou écrivez-moi directement à legestemagnetique@gmail.com.");
  }
});

reviewForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!reviewForm.reportValidity() || reviewPending) return;
  reviewPending = true;
  reviewNonce = createRequestNonce();
  reviewNonceInput.value = reviewNonce;
  reviewSubmit.disabled = true;
  setStatus(reviewStatus, "Envoi de votre avis pour vérification…");
  reviewForm.submit();
  reviewTimer = setTimeout(() => {
    reviewPending = false;
    reviewNonce = "";
    reviewSubmit.disabled = false;
    setStatus(reviewStatus, "La confirmation tarde. Vérifiez votre boîte mail avant de renvoyer l’avis, pour éviter un doublon.");
  }, 30000);
});

