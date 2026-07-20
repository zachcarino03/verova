import { initializePaddle } from '@paddle/paddle-js';

let paddlePromise = null;
let onCompleteHandler = null;

function getPaddle() {
  if (!paddlePromise) {
    const environment = import.meta.env.VITE_PADDLE_ENVIRONMENT;
    const token = import.meta.env.VITE_PADDLE_CLIENT_TOKEN;
    if (!environment) throw new Error('VITE_PADDLE_ENVIRONMENT is not set');
    if (!token) throw new Error('VITE_PADDLE_CLIENT_TOKEN is not set');

    paddlePromise = initializePaddle({
      environment,
      token,
      eventCallback: (event) => {
        if (event?.name === 'checkout.completed' && onCompleteHandler) onCompleteHandler();
      },
    });
  }
  return paddlePromise;
}

// Opens the Pro plan checkout as an overlay. onCompleted fires once Paddle
// reports the checkout finished — the caller is responsible for refetching
// subscription state, since the real plan change happens via webhook.
export async function openProCheckout({ email, clerkUserId, onCompleted }) {
  const priceId = import.meta.env.VITE_PADDLE_PRO_PRICE_ID;
  if (!priceId) throw new Error('VITE_PADDLE_PRO_PRICE_ID is not set');

  onCompleteHandler = onCompleted || null;
  const paddle = await getPaddle();
  paddle.Checkout.open({
    items: [{ priceId, quantity: 1 }],
    ...(email ? { customer: { email } } : {}),
    ...(clerkUserId ? { customData: { clerk_user_id: clerkUserId } } : {}),
    settings: { displayMode: 'overlay', variant: 'one-page', theme: 'light' },
  });
}
