import { actionDestination, classifyAction, isAlwaysSensitive, labelRisk } from '../../../src/services/browser/actionRisk';
import { isSensitive, riskReason, type PageElement } from '../../../src/services/browser/pageSnapshot';

const el = (over: Partial<PageElement>): PageElement => ({ id: 1, kind: 'button', label: '', ...over });

describe('semantic web action risk (B07)', () => {
  it('classifies clear labels and respects delete over send', () => {
    expect(labelRisk('Buy now')).toBe('payment');
    expect(labelRisk('Delete account')).toBe('delete');
    expect(labelRisk('Log in')).toBe('auth');
    expect(labelRisk('Sign out')).toBe('send');
    expect(labelRisk('Learn more')).toBeNull();
    expect(classifyAction(el({ label: 'Delete draft' }), 'click')).toMatchObject({ category: 'delete', sensitive: true, neverAuto: true });
    expect(classifyAction(el({ kind: 'file', label: 'Upload resume', inputType: 'file' }), 'click')).toMatchObject({ category: 'upload', sensitive: true, neverAuto: true });
    expect(classifyAction(el({ label: 'I agree to the terms' }), 'click').sensitive).toBe(true);
  });

  it('requires approval for neutral labels in payment, delete, send and sign-in flows', () => {
    const payment = classifyAction(el({ label: 'Continue', inputType: 'submit', inForm: true, formAction: 'https://shop.example.com/checkout' }), 'click');
    expect(payment).toMatchObject({ category: 'payment', sensitive: true, neverAuto: true });
    expect(payment.reason).toBe('press "Continue" (it targets a payment or order flow)');

    const cardForm = classifyAction(el({ label: 'Continue', inputType: 'submit', inForm: true, formHasPayment: true }), 'click');
    expect(cardForm).toMatchObject({ category: 'payment', sensitive: true, neverAuto: true });
    expect(cardForm.reason).toBe('press "Continue" (it sends a payment form)');

    const del = classifyAction(el({ kind: 'link', label: 'OK', href: 'https://shop.example.com/account/delete' }), 'click');
    expect(del).toMatchObject({ category: 'delete', sensitive: true, neverAuto: true });
    expect(del.reason).toContain('press "OK"');

    const login = classifyAction(el({ kind: 'link', label: 'Continue', href: 'https://shop.example.com/login' }), 'click');
    expect(login).toMatchObject({ category: 'auth', sensitive: true, neverAuto: true });

    const mail = classifyAction(el({ kind: 'link', label: 'Write to us', href: 'mailto:help@example.com' }), 'click');
    expect(mail).toMatchObject({ category: 'send', sensitive: true, neverAuto: true });

    const cvc = classifyAction(el({ kind: 'field', label: 'Security code', name: 'cvc', autocomplete: 'cc-csc', inputType: 'text' }), 'click');
    expect(cvc).toMatchObject({ category: 'payment', sensitive: true, neverAuto: true });
  });

  it('keeps routine links routine and treats a plain submit as approval-gated but not always-sensitive', () => {
    const learn = classifyAction(el({ kind: 'link', label: 'Learn more', href: 'https://example.com/learn' }), 'click');
    expect(learn).toMatchObject({ category: 'routine', sensitive: false, reason: null });

    const save = classifyAction(el({ label: 'Save changes', inputType: 'submit' }), 'click');
    expect(save).toMatchObject({ category: 'form', sensitive: false, neverAuto: false, reason: 'press "Save changes"' });
    expect(isSensitive(el({ label: 'Save changes', inputType: 'submit' }), 'click')).toBe(false);
    expect(riskReason(el({ label: 'Save changes', inputType: 'submit' }), 'click')).toBe('press "Save changes"');

    const apply = classifyAction(el({ label: 'Submit application', inputType: 'submit' }), 'click');
    expect(apply).toMatchObject({ category: 'form', sensitive: false, neverAuto: false });

    const typed = classifyAction(el({ kind: 'field', label: 'Email', inputType: 'email', inForm: true, formAction: 'https://example.com/login' }), 'click');
    expect(typed.reason).toBeNull();
    expect(classifyAction(el({ kind: 'choice', label: 'Remember me', inputType: 'checkbox', inForm: true, formAction: 'https://example.com/login' }), 'click').reason).toBeNull();
  });

  it('shows a safe destination for sensitive targets without leaking query values', () => {
    expect(actionDestination({ kind: 'link', label: 'Pay', href: 'https://shop.example/checkout?token=secret#pay' })).toBe('https://shop.example/checkout');
    expect(actionDestination({ kind: 'link', label: 'Write', href: 'mailto:help@example.com' })).toBe('mailto:help@example.com');
    expect(actionDestination({ kind: 'button', label: 'Pay', formAction: 'https://shop.example/checkout?session=abc' })).toBe('https://shop.example/checkout');
    expect(actionDestination({ kind: 'link', label: 'Buy', href: 'javascript:alert(1)' })).toBe('');
    expect(classifyAction(el({ kind: 'link', label: 'Delete account', href: 'https://shop.example/account/delete?key=secret' }), 'click')).toMatchObject({
      category: 'delete', sensitive: true, neverAuto: true, destination: 'https://shop.example/account/delete',
    });
    expect(classifyAction(el({ kind: 'field', label: 'Email', inputType: 'email', formAction: 'https://shop.example/delete?token=x' }), 'submit')).toMatchObject({
      destination: 'https://shop.example/delete',
    });
  });

  it('exposes matching snapshot helpers and always asks for form submits', () => {
    const place = el({ label: 'Place order', inputType: 'submit' });
    expect(isSensitive(place, 'click')).toBe(true);
    expect(riskReason(place, 'click')).toBe('press "Place order"');
    expect(riskReason(el({ kind: 'field', label: 'Email', inputType: 'email' }), 'submit')).toBe('submit this form');
    expect(isAlwaysSensitive(el({ kind: 'field', label: 'Email', inputType: 'email' }), 'submit')).toBe(true);
    const submit = classifyAction(el({ kind: 'field', label: 'Email', inputType: 'email' }), 'submit');
    expect(submit).toMatchObject({ sensitive: true, neverAuto: true, reason: 'submit this form' });
  });
});
