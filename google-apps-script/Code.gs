const DESTINATION_EMAIL = 'legestemagnetique@gmail.com';
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const RATE_WINDOW_MS = 60 * 1000;
const RATE_WINDOW_LIMIT = 10;
const REVIEW_PREFIX = 'review_';
const REVIEW_ACTION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

function doGet(e) {
  const params = (e && e.parameter) || {};
  if (params.action === 'moderate') return moderateReview_(params);
  if (params.action === 'published') return publishedReviews_(params.callback);
  return HtmlService.createHtmlOutput('Le Geste Magnétique');
}

function doPost(e) {
  const data = (e && e.parameter) || {};
  const requestNonce = clean_(data.requestNonce, 64);
  try {
    if (data.website) return response_(true, requestNonce);
    if (!reserveRateLimitSlot_()) return response_(false, requestNonce);
    if (data.review === 'yes') return sendReview_(data, requestNonce);

    const nom = clean_(data.nom, 100);
    const prenom = clean_(data.prenom, 100);
    const birthDate = clean_(data.birthDate, 10);
    const email = clean_(data.email, 254);
    const description = clean_(data.description, 3000);
    const mimeType = clean_(data.photoMimeType, 80).toLowerCase();
    const base64 = String(data.photoBase64 || '').replace(/\s/g, '');
    const consent = data.consent === 'yes';
    const birthDateMatch = birthDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const parsedBirthDate = birthDateMatch ? new Date(Date.UTC(
      Number(birthDateMatch[1]), Number(birthDateMatch[2]) - 1, Number(birthDateMatch[3]))) : null;
    const validBirthDate = parsedBirthDate &&
      parsedBirthDate.toISOString().slice(0, 10) === birthDate &&
      birthDate <= Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');

    if (!nom || !prenom || !validBirthDate ||
        !email || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) ||
        !description || !consent) {
      return response_(false, requestNonce);
    }
    const attachments = [];
    if (base64) {
      if (!ALLOWED_IMAGE_TYPES.includes(mimeType) || base64.length > 7 * 1024 * 1024) {
        return response_(false, requestNonce);
      }

      const bytes = Utilities.base64Decode(base64);
      if (!bytes.length || bytes.length > MAX_PHOTO_BYTES || !hasImageSignature_(bytes, mimeType)) {
        return response_(false, requestNonce);
      }

      const extension = mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/png' ? 'png' : 'webp';
      const filename = clean_(data.photoFilename, 150)
        .replace(/[\\/:*?"<>|]/g, '_')
        .replace(/^\.+/, '') || `photo.${extension}`;
      attachments.push(Utilities.newBlob(bytes, mimeType, filename));
    }
    const subject = `${nom} ${prenom} ${birthDate}`.replace(/[\r\n]+/g, ' ').trim();
    const body = [
      'Description :',
      description,
      '',
      `Nom : ${nom}`,
      `Prénom : ${prenom}`,
      `Date de naissance : ${birthDate}`,
      `E-mail : ${email}`
    ].join('\n');

    MailApp.sendEmail({
      to: DESTINATION_EMAIL,
      replyTo: email,
      subject: subject,
      body: body,
      attachments: attachments,
      name: 'Le Geste Magnétique'
    });
    return response_(true, requestNonce);
  } catch (error) {
    return response_(false, requestNonce);
  }
}

function sendReview_(data, requestNonce) {
  const rating = Number(clean_(data.rating, 1));
  const name = clean_(data.reviewName, 50);
  const review = clean_(data.reviewText, 1000);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5 || !name || !review || data.reviewConsent !== 'yes') {
    return response_(false, requestNonce);
  }

  const id = Utilities.getUuid();
  const acceptToken = Utilities.getUuid() + Utilities.getUuid();
  const rejectToken = Utilities.getUuid() + Utilities.getUuid();
  const now = Date.now();
  const record = {
    id: id,
    rating: rating,
    name: name,
    review: review,
    status: 'pending',
    submittedAt: now,
    expiresAt: now + REVIEW_ACTION_TTL_MS,
    acceptHash: tokenHash_(acceptToken),
    rejectHash: tokenHash_(rejectToken)
  };
  const properties = PropertiesService.getScriptProperties();
  properties.setProperty(REVIEW_PREFIX + id, JSON.stringify(record));

  const baseUrl = ScriptApp.getService().getUrl();
  if (!baseUrl) throw new Error('Déploiement Web App introuvable.');
  const acceptUrl = moderationUrl_(baseUrl, acceptToken);
  const rejectUrl = moderationUrl_(baseUrl, rejectToken);
  const subject = '[Avis à valider] ' + rating + '/5 - ' + name;
  const body = [
    'Nouvel avis reçu depuis le site. Il n’est pas publié automatiquement.',
    '',
    'Note : ' + rating + '/5',
    'Prénom ou pseudonyme : ' + name,
    '',
    'Commentaire :',
    review,
    '',
    'La personne a accepté que cet avis puisse être publié après vérification.',
    '',
    'Accepter : ' + acceptUrl,
    'Refuser et supprimer : ' + rejectUrl,
    '',
    'Les liens expirent après 14 jours et ne peuvent être utilisés qu’une fois.'
  ].join('\n');

  MailApp.sendEmail({
    to: DESTINATION_EMAIL,
    subject: subject,
    body: body,
    htmlBody: [
      '<p>Nouvel avis reçu depuis le site. Il n’est pas publié automatiquement.</p>',
      '<p><strong>Note :</strong> ' + rating + '/5<br><strong>Prénom ou pseudonyme :</strong> ' + escapeHtml_(name) + '</p>',
      '<p><strong>Commentaire :</strong><br>' + escapeHtml_(review).replace(/\n/g, '<br>') + '</p>',
      '<p>La personne a accepté que cet avis puisse être publié après vérification.</p>',
      '<p><a href="' + acceptUrl + '" style="display:inline-block;padding:12px 18px;background:#dce7c9;color:#102a20;text-decoration:none;font-weight:bold;border-radius:4px">Accepter l’avis</a></p>',
      '<p><a href="' + rejectUrl + '" style="display:inline-block;padding:12px 18px;background:#f1eeee;color:#503b3b;text-decoration:none;font-weight:bold;border-radius:4px">Refuser et supprimer</a></p>',
      '<p style="font-size:12px;color:#666">Chaque lien est personnel, utilisable une seule fois et expire après 14 jours.</p>'
    ].join(''),
    name: 'Le Geste Magnétique — Avis'
  });
  return response_(true, requestNonce);
}

function moderationUrl_(baseUrl, token) {
  return baseUrl + '?action=moderate&token=' + encodeURIComponent(token);
}

function moderateReview_(params) {
  const token = String(params.token || '');
  if (!/^[\w-]{60,80}$/.test(token)) return moderationPage_('Lien invalide ou incomplet.', false);
  const digest = tokenHash_(token);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return moderationPage_('Réessayez dans quelques instants.', false);
  try {
    const properties = PropertiesService.getScriptProperties();
    const entries = properties.getProperties();
    for (const key of Object.keys(entries)) {
      if (!key.startsWith(REVIEW_PREFIX)) continue;
      let record;
      try { record = JSON.parse(entries[key]); } catch (_) { continue; }
      if (record.status !== 'pending') continue;
      if (Date.now() > Number(record.expiresAt || 0)) {
        properties.deleteProperty(key);
        continue;
      }
      const approve = record.acceptHash && constantTimeEqual_(record.acceptHash, digest);
      const reject = record.rejectHash && constantTimeEqual_(record.rejectHash, digest);
      if (!approve && !reject) continue;
      if (reject) {
        properties.deleteProperty(key);
        return moderationPage_('Avis refusé et supprimé.', true);
      }
      record.status = 'published';
      record.publishedAt = Date.now();
      delete record.acceptHash;
      delete record.rejectHash;
      delete record.expiresAt;
      properties.setProperty(key, JSON.stringify(record));
      return moderationPage_('Avis accepté et publié sur le site.', true);
    }
    return moderationPage_('Ce lien a déjà été utilisé ou a expiré.', false);
  } finally {
    lock.releaseLock();
  }
}

function publishedReviews_(callback) {
  const safeCallback = String(callback || '');
  if (!/^[A-Za-z_$][\w$]{0,80}$/.test(safeCallback)) {
    return ContentService.createTextOutput('/* invalid callback */').setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  const properties = PropertiesService.getScriptProperties().getProperties();
  const reviews = [];
  Object.keys(properties).forEach(function(key) {
    if (!key.startsWith(REVIEW_PREFIX)) return;
    try {
      const record = JSON.parse(properties[key]);
      if (record.status === 'published') {
        reviews.push({ rating: record.rating, name: record.name, review: record.review, publishedAt: record.publishedAt || record.submittedAt });
      }
    } catch (_) {}
  });
  reviews.sort(function(a, b) { return b.publishedAt - a.publishedAt; });
  const output = ContentService.createTextOutput(safeCallback + '(' + JSON.stringify(reviews.slice(0, 100)) + ');');
  return output.setMimeType(ContentService.MimeType.JAVASCRIPT);
}

function tokenHash_(token) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
}

function constantTimeEqual_(left, right) {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let i = 0; i < left.length; i++) mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return mismatch === 0;
}

function escapeHtml_(value) {
  return String(value).replace(/[&<>"']/g, function(char) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
  });
}

function moderationPage_(message, success) {
  const color = success ? '#315b42' : '#654b35';
  return HtmlService.createHtmlOutput(
    '<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Modération des avis — Le Geste Magnétique</title><body style="margin:0;background:#f3f5ef;color:#17382b;font:16px system-ui,sans-serif">' +
    '<main style="max-width:560px;margin:12vh auto;padding:32px;background:#fff;border-top:4px solid ' + color + '"><h1 style="font-size:24px">Le Geste Magnétique</h1><p>' + escapeHtml_(message) + '</p></main></body></html>'
  );
}

function reserveRateLimitSlot_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return false;
  try {
    const properties = PropertiesService.getScriptProperties();
    const now = Date.now();
    let start = Number(properties.getProperty('rateWindowStart') || 0);
    let count = Number(properties.getProperty('rateWindowCount') || 0);
    if (!start || now - start >= RATE_WINDOW_MS) {
      start = now;
      count = 0;
    }
    if (count >= RATE_WINDOW_LIMIT) return false;
    properties.setProperty('rateWindowStart', String(start));
    properties.setProperty('rateWindowCount', String(count + 1));
    return true;
  } finally {
    lock.releaseLock();
  }
}

function hasImageSignature_(bytes, mimeType) {
  const byte = index => bytes[index] & 255;
  if (mimeType === 'image/jpeg') {
    return bytes.length >= 3 && byte(0) === 0xff && byte(1) === 0xd8 && byte(2) === 0xff;
  }
  if (mimeType === 'image/png') {
    const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    return bytes.length >= signature.length && signature.every((value, index) => byte(index) === value);
  }
  if (mimeType === 'image/webp') {
    const riff = String.fromCharCode(...bytes.slice(0, 4).map(value => value & 255));
    const webp = String.fromCharCode(...bytes.slice(8, 12).map(value => value & 255));
    return bytes.length >= 12 && riff === 'RIFF' && webp === 'WEBP';
  }
  return false;
}

function clean_(value, maxLength) {
  return String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLength);
}

function response_(ok, requestNonce) {
  const message = JSON.stringify({ type: 'le-geste-mail-result', ok: ok, nonce: clean_(requestNonce, 64) });
  return HtmlService.createHtmlOutput(
    `<script>window.top.postMessage(${message}, 'https://legestemagnetique.fr');</script>`
  ).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

