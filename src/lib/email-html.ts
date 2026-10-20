/**
 * Email HTML rendering — CLIENT-SAFE (no server imports).
 *
 * Lives apart from `email.ts` (the sender) so the admin composer can preview
 * a message in the browser without dragging the DB or the email binding into
 * the client bundle. `admin-email.ts` (server-only) uses the same functions,
 * so the preview and the delivered message are byte-identical.
 */

/** Escape text for safe inclusion in HTML. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Substitute the template tokens.
 *
 * `{{name}}` falls back to "there" rather than an empty string, because
 * "Hi ," reads like a bug. `{{email}}` is the recipient's own address.
 */
export function fillTokens(body: string, recipient: { name?: string; email?: string }): string {
  const name = recipient.name?.trim()
  return (body ?? '')
    .replace(/\{\{\s*name\s*\}\}/gi, name || 'there')
    .replace(/\{\{\s*email\s*\}\}/gi, recipient.email ?? '')
}

/**
 * Wrap a plain-text body in the app's email chrome.
 *
 * The body is escaped and then given paragraph/line-break structure — an
 * admin writes plain text, and HTML in the composer would be a footgun
 * (and an injection vector).
 */
export function buildEmailHtml(subject: string, body: string): string {
  const paragraphs = escapeHtml(body ?? '')
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map(
      (block) =>
        `<p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:#a1a1aa">${block.replace(/\n/g, '<br>')}</p>`,
    )
    .join('\n')

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body style="margin:0;padding:0;background:#09090b;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#09090b;padding:48px 20px">
    <tr>
      <td align="center">
        <table role="presentation" width="520" cellpadding="0" cellspacing="0" style="background:#111113;border-radius:20px;overflow:hidden;border:1px solid #27272a">
          <tr>
            <td style="padding:40px 40px 0">
              <p style="margin:0 0 24px;font-size:13px;font-weight:600;letter-spacing:0.08em;color:#6366f1;text-transform:uppercase">Siora</p>
              <h1 style="margin:0 0 24px;font-size:24px;font-weight:700;line-height:1.3;color:#fafafa">${escapeHtml(subject ?? '')}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:0 40px 40px">
              ${paragraphs || '<p style="margin:0;font-size:15px;color:#a1a1aa">(no message)</p>'}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 40px;background:#0c0c0e;border-top:1px solid #27272a">
              <p style="margin:0;font-size:12px;color:#3f3f46">
                Siora &middot; you're receiving this because you have a Siora account
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}
