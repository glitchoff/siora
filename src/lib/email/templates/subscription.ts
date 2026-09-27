export function buildSubscriptionEmail(
  name: string,
  plan: string,
): {
  subject: string;
  html: string;
  text: string;
} {
  const subject = `you're on ${plan}. let's go.`;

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
                ${name ? `${name}, you're` : "you're"} on <span style="color:#6366f1">${plan}</span>.
              </h1>
              <p style="margin:0;font-size:16px;line-height:1.7;color:#a1a1aa">
                Really means a lot. People paying for something I built alone is still surreal. Your ${plan} plan is live, credits are in your account, and everything's ready to go.
              </p>
            </td>
          </tr>

          <!-- divider -->
          <tr>
            <td style="padding:32px 48px">
              <div style="height:1px;background:#27272a"></div>
            </td>
          </tr>

          <!-- what they get -->
          <tr>
            <td style="padding:0 48px">
              <p style="margin:0 0 20px;font-size:13px;font-weight:600;letter-spacing:0.06em;color:#52525b;text-transform:uppercase">What ${plan} includes</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:0 8px">
                ${(plan === "max"
                  ? [
                      ["5,000 SC monthly", "Covers inference, search, and features"],
                      ["All models", "Free + Pro + Max tier included"],
                      ["Top priority", "Fastest inference queue"],
                      ["File uploads", "50 MB per file, unlimited"],
                    ]
                  : [
                      ["1,000 SC monthly", "Covers inference, search, and features"],
                      ["Pro models", "Gemma 4, Mistral Small 3.1, Nemotron 3, GPT OSS Edge"],
                      ["Priority inference", "Faster than free tier"],
                      ["File uploads", "25 MB per file, unlimited"],
                    ]
                )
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
                If something breaks or you have an idea, reply here. I read every email.
              </p>
              <p style="margin:20px 0 0;font-size:14px;color:#52525b">Abhay, built Siora</p>
            </td>
          </tr>

          <!-- footer -->
          <tr>
            <td style="padding:20px 48px;background:#0c0c0e;border-top:1px solid #27272a">
              <p style="margin:0;font-size:12px;color:#3f3f46">
                Siora · <a href="${getAppUrl()}" style="color:#3f3f46">sioralabs.com</a> · you're receiving this because your ${plan} plan activated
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
    `${name ? `${name}, you're` : "you're"} on ${plan}.`,
    "",
    `Really means a lot. People paying for something I built alone is still surreal. Your ${plan} plan is live, credits are in your account, and everything's ready to go.`,
    "",
    `What ${plan} includes:`,
    ...(plan === "max"
      ? [
          "- 5,000 SC monthly credits",
          "- All models (Free + Pro + Max)",
          "- Top priority inference",
          "- File uploads: 50 MB max",
        ]
      : [
          "- 1,000 SC monthly credits",
          "- All Pro models",
          "- Priority inference",
          "- File uploads: 25 MB max",
        ]),
    "",
    "Open Siora: " + getAppUrl(),
    "",
    "If something breaks or you have an idea, reply here. I read every email.",
    "",
    "Abhay, built Siora",
  ].join("\n");

  return { subject, html, text };
}

function getAppUrl(): string {
  return process.env.VITE_PUBLIC_APP_URL ?? "https://sioralabs.com";
}
