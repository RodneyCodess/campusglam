import {
  type Contact,
  contactHref,
  CONTACT_TYPE_NAMES,
  emailHref,
  formatContactValue,
} from "../lib/contact";
import "../styles/contact.css";

// The one way contacts are shown: Instagram links to instagram.com, a
// phone is a tel: link, the email a mailto: link, Other is plain text.
// Links are only built from values that pass the shared format checks
// (contactHref/emailHref), so a bad value is shown as text, never linked.

function ContactRow({
  name,
  text,
  href,
}: {
  name: string;
  text: string;
  href: string | null;
}) {
  const external = href?.startsWith("https://");
  return (
    <li className="contact-row">
      <span className="contact-row-name">{name}</span>
      {href ? (
        <a
          className="contact-row-value"
          href={href}
          {...(external
            ? { target: "_blank", rel: "noopener noreferrer" }
            : {})}
        >
          {text}
        </a>
      ) : (
        <span className="contact-row-value">{text}</span>
      )}
    </li>
  );
}

interface ContactListProps {
  contacts?: (Contact | null | undefined)[];
  email?: string | null;
  address?: string | null;
}

// Renders nothing when there's nothing to show (never "null").
export default function ContactList({
  contacts = [],
  email,
  address,
}: ContactListProps) {
  const shown = contacts.filter((contact): contact is Contact =>
    Boolean(contact && contact.value),
  );
  const trimmedEmail = email?.trim() || null;
  const trimmedAddress = address?.trim() || null;
  if (shown.length === 0 && !trimmedEmail && !trimmedAddress) return null;

  return (
    <ul className="contact-list">
      {shown.map((contact, index) => (
        <ContactRow
          key={`${contact.type}-${index}`}
          name={
            contact.type === "other"
              ? contact.label?.trim() || "Other"
              : CONTACT_TYPE_NAMES[contact.type]
          }
          text={formatContactValue(contact)}
          href={contactHref(contact)}
        />
      ))}
      {trimmedEmail && (
        <ContactRow
          name="Email"
          text={trimmedEmail}
          href={emailHref(trimmedEmail)}
        />
      )}
      {trimmedAddress && (
        <ContactRow name="Address" text={trimmedAddress} href={null} />
      )}
    </ul>
  );
}

interface ReachBoxProps extends ContactListProps {
  title: string;
  // Set these to always show the box, with these lines in place of a
  // missing contact or email (e.g. "No contact given. Use their UB email.").
  // Without them the box is hidden when there's nothing in it.
  noContactText?: string;
  noEmailText?: string;
}

// "Reach your provider" / "Reach your client": a titled ContactList.
export function ReachBox({
  title,
  noContactText,
  noEmailText,
  ...list
}: ReachBoxProps) {
  const hasContact = (list.contacts ?? []).some((contact) => contact?.value);
  const hasEmail = Boolean(list.email?.trim());
  const hasAny = hasContact || hasEmail || Boolean(list.address?.trim());
  const notes = [
    !hasContact ? noContactText : undefined,
    !hasEmail ? noEmailText : undefined,
  ].filter((note): note is string => Boolean(note));
  if (!hasAny && notes.length === 0) return null;
  return (
    <section className="reach-box" aria-label={title}>
      <h4 className="reach-box-title">{title}</h4>
      <ContactList {...list} />
      {notes.map((note) => (
        <p key={note} className="reach-box-note">
          {note}
        </p>
      ))}
    </section>
  );
}
