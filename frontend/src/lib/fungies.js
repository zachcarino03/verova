// Redirects to Fungies' hosted checkout page for the Pro plan — a full page
// navigation rather than an embedded overlay, since the overlay JS
// integration failed to load reliably in testing. Fungies redirects back to
// app.verova.co after purchase (configured in the Fungies dashboard under
// Settings -> Store -> Checkout), and HomePage refetches subscription state
// on mount, so no client-side completion callback is needed here.
export function openProCheckout({ clerkUserId }) {
  const checkoutUrl = import.meta.env.VITE_FUNGIES_PRO_CHECKOUT_URL;
  if (!checkoutUrl) throw new Error('VITE_FUNGIES_PRO_CHECKOUT_URL is not set');

  const url = new URL(checkoutUrl);
  if (clerkUserId) url.searchParams.set('clerk_user_id', clerkUserId);
  window.location.href = url.toString();
}
