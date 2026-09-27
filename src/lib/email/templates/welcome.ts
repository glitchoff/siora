export function buildWelcomeEmail(name: string): {
  subject: string;
  html: string;
  text: string;
} {
  const subject = "you're early. that matters.";

  const html = `<!DOCTYPE html>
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

          <!-- header -->
          <tr>
            <td style="padding:48px 48px 0">
              <p style="margin:0 0 32px;font-size:13px;font-weight:600;letter-spacing:0.08em;color:#6366f1;text-transform:uppercase">Siora</p>
              <h1 style="margin:0 0 16px;font-size:32px;font-weight:700;line-height:1.2;color:#fafafa">
                ${name ? `hey ${name},` : "hey,"}<br>you're in.
              </h1>
              <p style="margin:0;font-size:16px;line-height:1.7;color:#a1a1aa">
                You're one of the first people here. I built Siora alone. No team, no funding, just a laptop and a stupid amount of conviction. Every signup is real to me. So genuinely, thank you.
              </p>
            </td>
          </tr>

          <!-- divider -->
          <tr>
            <td style="padding:32px 48px">
              <div style="height:1px;background:#27272a"></div>
            </td>
          </tr>

          <!-- what it does -->
          <tr>
            <td style="padding:0 48px">
              <p style="margin:0 0 20px;font-size:13px;font-weight:600;letter-spacing:0.06em;color:#52525b;text-transform:uppercase">What you can do</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:0 8px">
                ${[
                  ["Search the web", "Real-time results, not stale training data"],
                  ["Run & explain code", "Paste it, break it, fix it"],
                  ["Read academic papers", "arXiv, Semantic Scholar, Crossref"],
                  ["Upload files", "PDFs, images, code — analyzed instantly"],
                  ["Find anything", "Movies, anime, docs, repos"],
                ]
                  .map(
                    ([title, desc]) => `
                <tr>
                  <td style="padding:14px 16px;background:#18181b;border-radius:10px;border:1px solid #27272a">
                    <p style="margin:0;font-size:14px;font-weight:600;color:#fafafa">${title}</p>
                    <p style="margin:4px 0 0;font-size:13px;color:#71717a">${desc}</p>
                  </td>
                </tr>`,
                  )
                  .join("")}
              </table>
            </td>
          </tr>

          <!-- cta -->
          <tr>
            <td style="padding:36px 48px">
              <a href="${getAppUrl()}" style="display:block;background:#6366f1;color:#ffffff;text-decoration:none;padding:16px;border-radius:10px;font-size:15px;font-weight:600;text-align:center;letter-spacing:0.01em">
                Open Siora →
              </a>
            </td>
          </tr>

          <!-- divider -->
          <tr>
            <td style="padding:0 48px">
              <div style="height:1px;background:#27272a"></div>
            </td>
          </tr>

          <!-- personal note -->
          <tr>
            <td style="padding:32px 48px">
              <p style="margin:0 0 4px;font-size:15px;line-height:1.7;color:#a1a1aa">
                If something breaks, feels off, or you just have an idea, reply here. I read every single one.
              </p>
              <p style="margin:20px 0 0;font-size:14px;color:#52525b">Abhay, built Siora</p>
            </td>
          </tr>

          <!-- footer -->
          <tr>
            <td style="padding:20px 48px;background:#0c0c0e;border-top:1px solid #27272a">
              <p style="margin:0;font-size:12px;color:#3f3f46">
                Siora · <a href="${getAppUrl()}" style="color:#3f3f46">sioralabs.com</a> · you're receiving this because you signed up
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `hey${name ? ` ${name}` : ""}, you're in.`,
    "",
    "You're one of the first people here. I built Siora alone. No team, no funding, just a laptop and a stupid amount of conviction. Every signup is real to me. So genuinely, thank you.",
    "",
    "What you can do:",
    "- Search the web — real-time results, not stale training data",
    "- Run & explain code — paste it, break it, fix it",
    "- Read academic papers — arXiv, Semantic Scholar, Crossref",
    "- Upload files — PDFs, images, code analyzed instantly",
    "- Find anything — movies, anime, docs, repos",
    "",
    "Open Siora: " + getAppUrl(),
    "",
    "If something breaks, feels off, or you just have an idea, reply here. I read every single one.",
    "",
    "Abhay, built Siora",
  ].join("\n");

  return { subject, html, text };
}

function getAppUrl(): string {
  return process.env.VITE_PUBLIC_APP_URL ?? "https://sioralabs.com";
}
