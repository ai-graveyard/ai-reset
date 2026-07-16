"use client";

import { useActionState } from "react";
import { LocalizedText } from "./localized-text";
import { PreferencesControls } from "./preferences-controls";
import { ResultCard } from "./result-card";

type Copy = { en: string; zh: string };

export type TokenActionState = {
  status: "idle" | "success" | "error";
  reason?: "invalid" | "failed";
};

export const initialTokenActionState: TokenActionState = { status: "idle" };

/**
 * Renders a signed-token confirmation step. The email link itself performs no
 * side effect; the subscription change only happens when this form posts to
 * the server action, so mail scanners that prefetch links cannot trigger it.
 */
export function TokenActionCard({
  action,
  token,
  email,
  icon,
  prompt,
  button,
  success,
  failure,
  invalid,
}: {
  action: (state: TokenActionState, formData: FormData) => Promise<TokenActionState>;
  token: string;
  email: string;
  icon: string;
  prompt: { title: Copy; description: Copy };
  button: { idle: Copy; pending: Copy };
  success: { title: Copy; description: Copy };
  failure: Copy;
  invalid: { title: Copy; description: Copy };
}) {
  const [state, formAction, pending] = useActionState(action, initialTokenActionState);

  if (state.status === "success") {
    return <ResultCard success title={success.title} description={success.description} />;
  }

  if (state.status === "error" && state.reason === "invalid") {
    return <ResultCard success={false} title={invalid.title} description={invalid.description} />;
  }

  return (
    <main className="result-page">
      <div className="result-preferences">
        <PreferencesControls compact />
      </div>
      <section className="result-card">
        <span className="result-icon" aria-hidden="true">{icon}</span>
        <p className="result-kicker">AI RESET</p>
        <h1><LocalizedText en={prompt.title.en} zh={prompt.title.zh} /></h1>
        <p><LocalizedText en={prompt.description.en} zh={prompt.description.zh} /></p>
        <p className="result-email">{email}</p>
        <form className="result-action" action={formAction}>
          <input type="hidden" name="token" value={token} />
          <button type="submit" disabled={pending}>
            <LocalizedText
              en={pending ? button.pending.en : button.idle.en}
              zh={pending ? button.pending.zh : button.idle.zh}
            />
          </button>
        </form>
        <p className="result-message" aria-live="polite">
          {state.status === "error" ? <LocalizedText en={failure.en} zh={failure.zh} /> : null}
        </p>
      </section>
    </main>
  );
}
