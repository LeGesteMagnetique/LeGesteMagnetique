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
let photoUrl = "";
let submissionPending = false;
let responseTimer;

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
  if (event.source !== responseFrame.contentWindow || event.data?.type !== "le-geste-mail-result") return;
  clearTimeout(responseTimer);
  submissionPending = false;
  submitButton.disabled = false;
  formStatus.textContent = event.data.ok
    ? "Votre demande a bien été envoyée."
    : "L’envoi a échoué. Vérifiez les informations ou écrivez-moi directement à legestemagnetique@gmail.com.";
  if (event.data.ok) {
    contactForm.reset();
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl = "";
    previewWrap.hidden = true;
  }
});

contactForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!contactForm.reportValidity() || submissionPending) return;
  const photo = photoInput.files[0];
  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
  if (!photo || !allowedTypes.includes(photo.type) || photo.size > 5 * 1024 * 1024) {
    formStatus.textContent = "Choisissez une photo JPEG, PNG ou WebP de 5 Mo maximum.";
    return;
  }
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(photo);
    });
    photoBase64.value = String(dataUrl).split(",", 2)[1] || "";
    photoFilenameValue.value = photo.name;
    photoMimeType.value = photo.type;
    submissionPending = true;
    submitButton.disabled = true;
    formStatus.textContent = "Envoi en cours…";
    contactForm.submit();
    responseTimer = setTimeout(() => {
      submissionPending = false;
      submitButton.disabled = false;
      formStatus.textContent = "L’envoi prend trop de temps. Vérifiez votre messagerie avant de réessayer.";
    }, 45000);
  } catch {
    submissionPending = false;
    submitButton.disabled = false;
    formStatus.textContent = "La photo n’a pas pu être préparée. Réessayez ou écrivez-moi par e-mail.";
  }
});

