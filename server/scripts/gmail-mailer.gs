/**
 * Sends SafeSpend's password reset mail from your own Gmail. Runs in Google Apps Script, not in this server.
 * Setup: docs/07-RESET-MAIL.md
 */

/** Run this once by hand. It asks for permission to send mail and prints the key for the server. */
function setup() {
  const props = PropertiesService.getScriptProperties()
  if (!props.getProperty('KEY')) {
    props.setProperty('KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''))
  }
  console.log('GMAIL_SCRIPT_KEY = ' + props.getProperty('KEY'))
  console.log('Mails left today: ' + MailApp.getRemainingDailyQuota())
}

function doPost(e) {
  let result
  try {
    result = send(JSON.parse(e.postData.contents))
  } catch (err) {
    result = { ok: false, error: String(err) }
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON)
}

function send(mail) {
  const key = PropertiesService.getScriptProperties().getProperty('KEY')
  if (!key || mail.key !== key) return { ok: false, error: 'Wrong key' }
  MailApp.sendEmail({ to: mail.to, subject: mail.subject, body: mail.text, name: 'SafeSpend' })
  return { ok: true }
}
