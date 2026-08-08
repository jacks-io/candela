import "@tanstack/react-start/server-only"
import { PARISH, PUBLIC_SITE_URL } from "@/lib/public-parish"

/**
 * Email for the public sign-up path.
 *
 * Two messages, each shaped by a specific attack rather than by taste.
 *
 * ── Staff alert: an id and a link, and NO submitter content ──────────────────
 * Not a summary, not a name, not a quoted message. Three things follow from
 * that single choice:
 *
 *   * The endpoint cannot be used as a spam relay. Attacker-controlled text
 *     never reaches an outbound body, so it cannot carry a payload to a third
 *     party who did not ask for it.
 *   * Header injection has nothing to inject into.
 *   * Religious affiliation is GDPR Art. 9 special-category data. Echoing it
 *     into email copies it into a staff inbox — likely Gmail — outside the
 *     database whose RLS we just spent the day locking down, where it is
 *     retained indefinitely and searchable by anyone with the mailbox.
 *
 * The queue is one click away. Staff read it there, under the policies.
 *
 * ── Acknowledgement: entirely static ────────────────────────────────────────
 * No name, no echo of what they wrote. Anyone can type anyone's address into a
 * public form; a personalised acknowledgement turns this endpoint into a
 * mailbox-bombing amplifier that speaks with the parish's voice and DKIM
 * signature. Static copy plus one-per-address-per-day means the worst an
 * attacker achieves is one anodyne email a day.
 *
 * ── Failure is always silent to the caller ──────────────────────────────────
 * Nothing here may change what `submitInquiry` returns. The response is uniform
 * on every path precisely so it cannot be used to probe whether an address is
 * known; a "we couldn't email you" would reintroduce exactly that oracle. An
 * unsent email is a worse day for staff. A leaked one is a worse day for the
 * person who wrote in.
 */

const RESEND_ENDPOINT = "https://api.resend.com/emails"

/** From-addresses live on the PRODUCT domain, not the parish's. */
const FROM_ALERT = "Candela <notifications@candela.church>"
const FROM_ACK = `${PARISH.name} <hello@candela.church>`

type NotifyResult = "sent" | "skipped" | "failed"

function apiKey(): string | null {
    // Explicit kill switch, checked BEFORE the key.
    //
    // Absent-key already means "skip", so an environment with no RESEND_API_KEY
    // sends nothing. This exists for the other case: a key IS configured and
    // sending must stop anyway — a first deploy, a flood, a bad send. Turning
    // it off by deleting the key loses the credential; a flag is reversible and
    // greppable, and "why did nobody get emailed" has a findable answer.
    if (process.env.INQUIRY_EMAIL_DISABLED === "true") return null

    const key = process.env.RESEND_API_KEY
    return key && key.length > 0 ? key : null
}

async function send(payload: {
    from: string
    to: string[]
    subject: string
    text: string
}): Promise<NotifyResult> {
    const key = apiKey()
    // Unconfigured is a normal state — local dev, CI, and any environment
    // before DNS is verified. It must not throw and must not be an error.
    if (!key) return "skipped"

    try {
        const res = await fetch(RESEND_ENDPOINT, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${key}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(8000),
        })
        return res.ok ? "sent" : "failed"
    } catch {
        return "failed"
    }
}

/**
 * Tell staff an inquiry arrived. Carries an id and a link. Nothing else.
 */
export async function notifyStaffOfInquiry(
    inquiryId: string,
): Promise<NotifyResult> {
    const to = process.env.INQUIRY_ALERT_TO
    if (!to) return "skipped"

    const queueUrl = `${PUBLIC_SITE_URL}/inquiries`

    return send({
        from: FROM_ALERT,
        to: to
            .split(",")
            .map((a) => a.trim())
            .filter(Boolean),
        subject: "A new inquiry is waiting",
        // Deliberately contentless. See the header.
        text: [
            "Someone has written in through Becoming Catholic.",
            "",
            `Open the queue: ${queueUrl}`,
            "",
            `Reference: ${inquiryId}`,
            "",
            "Their details are not included in this email on purpose — they",
            "stay in Candela, where access is controlled.",
        ].join("\n"),
    })
}

/**
 * Acknowledge to the person who wrote in. Static body, no personalisation.
 */
export async function acknowledgeInquirer(
    email: string | null,
): Promise<NotifyResult> {
    if (!email) return "skipped"

    return send({
        from: FROM_ACK,
        to: [email],
        subject: `We received your note — ${PARISH.name}`,
        text: [
            "Thank you for writing to us.",
            "",
            "Someone here is going to read it — an actual person, at a desk,",
            "in this building. Not a form-letter, not an autoresponder.",
            "",
            "They'll be in touch to find a time to talk. If you don't hear",
            "anything in a couple of weeks, please nudge us — occasionally a",
            "message goes astray, and we'd much rather you chased us than",
            "assumed we weren't interested.",
            "",
            "In the meantime you're welcome at any Mass. You don't have to",
            "tell anyone why you're there, and nobody will ask.",
            "",
            `${PARISH.name}`,
            `${PARISH.email} · ${PARISH.phoneDisplay}`,
            `The office is open ${PARISH.officeHoursShort}.`,
            `${PARISH.address.street}, ${PARISH.address.city}, ${PARISH.address.state} ${PARISH.address.zip}`,
            "",
            "If this wasn't you, someone may have typed your address by",
            "mistake. You can ignore this — we won't write again unless you",
            "get in touch.",
        ].join("\n"),
    })
}

/**
 * Fire both, never rejecting and never blocking the caller's result.
 */
export async function notifyInquiry(input: {
    inquiryId: string | null
    email: string | null
}): Promise<{ staff: NotifyResult; ack: NotifyResult }> {
    const [staff, ack] = await Promise.all([
        input.inquiryId
            ? notifyStaffOfInquiry(input.inquiryId)
            : Promise.resolve<NotifyResult>("skipped"),
        acknowledgeInquirer(input.email),
    ])
    return { staff, ack }
}
