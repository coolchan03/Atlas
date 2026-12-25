import type { PageReply } from './pageScript';
import { verifyClick, verifyTyped } from './browserVerify';

/** Result text after a click: verified, inconclusive and failed results read differently on purpose. */
export function clickResultMessage(name: string, reply: PageReply): string {
  const outcome = verifyClick(reply.observed, reply.navigated === true);
  if (outcome.status === 'legacy') return `Pressed ${name}. Call browse_read to see the page now.`;
  if (outcome.status === 'verified') return `Pressed ${name}. ${outcome.detail} Call browse_read to see the page now.`;
  if (outcome.status === 'failed') return `Pressing ${name} failed: ${outcome.detail} Call browse_read to see the page.`;
  return `Could not confirm that pressing ${name} worked: ${outcome.detail} Call browse_read to see the page.`;
}

/** Result text after typing, and after sending a form when submit is true. */
export function typeResultMessage(name: string, reply: PageReply, check: { submit: boolean; text: string }): string {
  const outcome = verifyTyped(reply.observed, check);
  if (outcome.status === 'legacy') {
    return check.submit
      ? `Typed into ${name} and sent the form. Call browse_read to see the result.`
      : `Typed into ${name}. Carry on with the next field, or call browse_read to see the page.`;
  }
  if (!check.submit) {
    if (outcome.status === 'verified') return `Typed into ${name}. ${outcome.detail} Carry on with the next field, or call browse_read to see the page.`;
    if (outcome.status === 'failed') return `Typing into ${name} failed: ${outcome.detail} Call browse_read to see the page.`;
    return `Could not confirm typing into ${name}: ${outcome.detail} Call browse_read to see the page.`;
  }
  if (outcome.status === 'verified') return `Typed into ${name} and sent the form. ${outcome.detail} Call browse_read to see the result.`;
  if (outcome.status === 'failed') return `Typing into ${name} and sending the form failed: ${outcome.detail} Call browse_read to see the page.`;
  return `Typed into ${name} and tried to send the form, but could not confirm it was sent: ${outcome.detail} Call browse_read to see the page.`;
}
