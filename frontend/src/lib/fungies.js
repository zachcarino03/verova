import { Fungies } from '@fungies/fungies-js';

let initialized = false;

function getFungies() {
  if (!initialized) {
    Fungies.Initialize({});
    initialized = true;
  }
  return Fungies;
}

// Opens the Pro plan checkout as an overlay — onSuccess fires once Fungies
// reports the checkout finished. The caller is responsible for refetching
// subscription state, since the real plan change happens via webhook.
export async function openProCheckout({ clerkUserId, onCompleted }) {
  const checkoutUrl = import.meta.env.VITE_FUNGIES_PRO_CHECKOUT_URL;
  if (!checkoutUrl) throw new Error('VITE_FUNGIES_PRO_CHECKOUT_URL is not set');

  const fungies = getFungies();
  fungies.Checkout.open({
    checkoutUrl,
    customFields: { clerk_user_id: clerkUserId },
    settings: { mode: 'overlay' },
    onSuccess: () => onCompleted?.(),
  });
}
