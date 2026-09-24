import { getBindings } from '#/lib/bindings'

export interface SendEmailParams {
  to: string | string[]
  subject: string
  html: string
  text: string
}

export interface EmailSendResult {
  messageId: string | null
}

export async function sendEmail({ to, subject, html, text }: SendEmailParams): Promise<EmailSendResult> {
  const { EMAIL } = await getBindings()
  if (!EMAIL) {
    console.warn('Missing EMAIL binding — skipping send')
    return { messageId: null }
  }

  const recipients = Array.isArray(to) ? to : [to]

  try {
    const result = await EMAIL.send({
      to: recipients,
      from: { email: 'welcome@sioralabs.com', name: 'Siora AI' },
      subject,
      html,
      text,
    })

    return { messageId: result.messageId ?? null }
  } catch (err) {
    console.error(`Failed to send to=${recipients.join(', ')} subject="${subject}"`, err instanceof Error ? err.message : err)
    return { messageId: null }
  }
}
