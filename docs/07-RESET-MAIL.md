# Password reset mail

Resets are off in production until one of these is set on the API service. Gmail is used if both are.

## Gmail (free, no domain)

A small Google Apps Script in your account sends the mail, from your address. Google allows
[100 recipients a day](https://developers.google.com/apps-script/guides/services/quotas) on a gmail.com account.

1. Open [script.new](https://script.new) signed in as the sender. Replace all the code with
   [`gmail-mailer.gs`](../server/scripts/gmail-mailer.gs) and save.
2. Choose `setup` next to **Run**, press **Run** and allow it to send mail. Google warns that it has not verified the
   app, because it is your own: **Advanced → Go to (project name)**. The log then shows the key.
3. **Deploy → New deployment → Web app**. Execute as **Me**, access **Anyone**. Copy the address that ends in `/exec`.
4. Set `GMAIL_SCRIPT_URL` (the address) and `GMAIL_SCRIPT_KEY` (the key).

Anyone can reach the address, but nothing is sent without the key. After changing the script, use
**Manage deployments → Edit → New version**, so that the address stays the same. To replace the key, delete `KEY`
under **Project Settings → Script properties** and run `setup` again.

## Resend (needs your own domain)

Verify the domain at [resend.com](https://resend.com), then set `RESEND_API_KEY` and
`MAIL_FROM=SafeSpend <hello@your-domain>`.

## Check

`APP_URL` must be the web app's address, because the link in the mail opens it. "Forgot password?" now shows on the
connector's sign-in page. If no mail comes, look for `[mail]` in the API's log.

No `[mail]` line means that the mail was accepted, or that the email has no account. With Gmail, an accepted mail is in
the sender's **Sent** folder, and a bounce comes to the sender's inbox. If it was sent and did not bounce, ask the person
to look in their spam folder.
