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
const responseFrame = document.querySelector("#mail-response-frame");
const submitButton = contactForm.querySelector(".form-submit");
const reviewForm = document.querySelector("#review-form");
const reviewFrame = document.querySelector("#review-response-frame");
const reviewStatus = document.querySelector("#review-status");
const reviewSubmit = reviewForm.querySelector(".review-submit");
let photoUrl = "";
let submissionPending = false;
let responseTimer;
let reviewTimer;

function setStatus(element, message, success = false) {
  element.classList.toggle("is-success", success);
  element.textContent = message;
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
  if (event.data?.type !== "le-geste-mail-result") return;
  if (event.source === responseFrame.contentWindow) {
    clearTimeout(responseTimer);
    submissionPending = false;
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
  } else if (event.source === reviewFrame.contentWindow) {
    clearTimeout(reviewTimer);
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
  const photo = photoInput.files[0];
  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
  if (photo && (!allowedTypes.includes(photo.type) || photo.size > 5 * 1024 * 1024)) {
    setStatus(formStatus, "La photo doit être au format JPEG, PNG ou WebP et faire 5 Mo maximum.");
    return;
  }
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
    submissionPending = true;
    submitButton.disabled = true;
    setStatus(formStatus, "Envoi en cours…");
    contactForm.submit();
    responseTimer = setTimeout(() => {
      submissionPending = false;
      submitButton.disabled = false;
      setStatus(formStatus, "L’envoi prend trop de temps. Vérifiez votre messagerie avant de réessayer.");
    }, 45000);
  } catch {
    submissionPending = false;
    submitButton.disabled = false;
    setStatus(formStatus, "La photo n’a pas pu être préparée. Réessayez ou écrivez-moi directement à legestemagnetique@gmail.com.");
  }
});

reviewForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!reviewForm.reportValidity() || reviewSubmit.disabled) return;
  reviewSubmit.disabled = true;
  setStatus(reviewStatus, "Envoi de votre avis…");
  reviewForm.submit();
  reviewTimer = setTimeout(() => {
    reviewSubmit.disabled = false;
    setStatus(reviewStatus, "L’envoi prend trop de temps. Vous pouvez réessayer.");
  }, 45000);
});

