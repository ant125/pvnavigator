"use client";

import { useState } from "react";

import { profileIsSaved, type AccountProfileView } from "@/lib/accountProfile";
import { ProfileForm } from "./ProfileForm";

export function ProfilePanel({
  email,
  profile,
  status,
}: {
  email: string;
  profile: AccountProfileView;
  status?: "saved" | "invalid" | null;
}) {
  const saved = profileIsSaved(profile);
  const [editing, setEditing] = useState(!saved || status === "invalid");

  if (saved && !editing) {
    return (
      <div id="profil" className="ac-panel-body hub-account account-profile">
        {status === "saved" ? <p role="status" className="hub-notice">Profil gespeichert.</p> : null}
        <dl>
          <div>
            <dt>Name</dt>
            <dd>{profile.givenName} {profile.familyName}</dd>
          </div>
          {profile.accountKind === "unternehmen" ? (
            <div>
              <dt>Unternehmen</dt>
              <dd>{profile.companyName}</dd>
            </div>
          ) : null}
          <div>
            <dt>Kontoart</dt>
            <dd>{profile.accountKind === "unternehmen" ? "Unternehmen" : "Privatperson"}</dd>
          </div>
          <div>
            <dt>E-Mail</dt>
            <dd>{email}</dd>
          </div>
        </dl>
        <button type="button" className="hub-secondary" onClick={() => setEditing(true)}>Profil bearbeiten</button>
      </div>
    );
  }

  return (
    <div id="profil" className="ac-panel-body hub-account account-profile">
      <div className="account-profile-toolbar">
        <p className="hub-email">{email}</p>
        {saved ? <button type="button" className="hub-secondary" onClick={() => setEditing(false)}>Abbrechen</button> : null}
      </div>
      <p>Angemeldetes PVNAVIGATOR_ Konto</p>
      <div className="mt-4">
        <ProfileForm profile={profile} status={status === "saved" ? null : status} />
      </div>
    </div>
  );
}
