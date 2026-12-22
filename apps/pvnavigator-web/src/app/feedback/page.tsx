import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AccountShell, AccountUnavailable } from "@/components/account/AccountShell";
import { AccountSection } from "@/components/account/AccountUi";
import { FeedbackForm } from "@/components/feedback/FeedbackForm";
import { FeedbackList } from "@/components/feedback/FeedbackList";
import { feedbackHint } from "@/lib/feedback";
import { loadFeedbackCalculations, loadOwnFeedback } from "@/lib/feedbackServer";
import { loadAccountNav } from "@/lib/accountWorkspace";
import { getServerUser } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Feedback & Support | PVNAVIGATOR_",
  description: "Rückmeldung zu den Produkten von PVNAVIGATOR_.",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<{ hinweis?: string | string[] }>;

export default async function FeedbackPage({ searchParams }: { searchParams: SearchParams }) {
  if (!isSupabaseConfigured()) return <AccountUnavailable />;
  const user = await getServerUser();
  if (!user) redirect("/anmelden?next=/feedback");

  const hintParam = await searchParams;
  const hintKey = Array.isArray(hintParam.hinweis) ? hintParam.hinweis[0] : hintParam.hinweis;
  const [feedback, calculations, nav] = await Promise.all([
    loadOwnFeedback(),
    loadFeedbackCalculations(user.id),
    loadAccountNav(),
  ]);

  return (
    <AccountShell
      title="Feedback & Support"
      subtitle="Haben Sie einen Fehler entdeckt oder eine Idee für unsere Produkte? Schreiben Sie uns! Wir freuen uns über Ihre Vorschläge und prüfen jede Rückmeldung."
      nav={nav}
    >
      <div className="ac-stack">
        <AccountSection number={1} id="new-feedback-heading" title="Neue Anfrage">
          <div className="ac-panel-body">
            <FeedbackForm calculations={calculations} hint={feedbackHint(hintKey)} />
          </div>
        </AccountSection>
        <AccountSection
          number={2}
          id="own-feedback-heading"
          title="Meine Anfragen"
          aside={<span>{feedback.status === "ok" ? `${feedback.data.unread} ungelesen` : "—"}</span>}
        >
          {feedback.status === "ok" ? (
            <FeedbackList threads={feedback.data.threads} />
          ) : (
            <p role="alert" className="ac-notice">Die Anfragen konnten nicht geladen werden. Bitte laden Sie die Seite erneut.</p>
          )}
        </AccountSection>
      </div>
    </AccountShell>
  );
}
