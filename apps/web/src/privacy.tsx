import { offline, syncBuild } from "./finance";
import { useState } from "react";
import { Modal } from "./core";
function PrivateTools() {
  return (
    <p>
      Bank SMS import is optional. Android can read the inbox on this device with permission.
      You can also paste a transaction alert. Raw messages stay on the device. Pending mobile
      drafts are stored locally. Only approved fields are saved to your selected ledger.
      Disable sync in SMS expense review and revoke SMS access in Android settings at any time.
      UPI details are used on this device to draw your QR. Sharing the image discloses the encoded
      payment details. Encrypted card details are local to this installation and excluded from reports
      and SpendMeld backups. Full card mode stores the holder, number, expiry and CVV only in your
      personal device locker. Clear it on each device before removing your account. Never enter a PIN.
    </p>
  );
}
export function Privacy() {
  if (offline)
    return (
      <div className="notice">
        <PrivateTools />
        {syncBuild ? (
          <p>
            Only paired groups sync using device sessions on your chosen relay. Membership, timing and IP
            addresses can be visible to the provider. Group keys and pending changes are excluded from
            backups. Erasing this device leaves hosted history in place.
          </p>
        ) : (
          <p>
            SpendMeld works entirely on this device. There is no server login, tracking, bank connection
            or automatic syncing. Your passphrase unlocks an encrypted local database. Group participants
            are labels on this device.
          </p>
        )}
        <p>
          Reports contain readable financial data. Only share them with people you trust. Backup files
          are encrypted. External copies are controlled by the apps or locations you choose.
        </p>
        <p>
          Open Account settings to erase your vault. Uninstalling or clearing app data may remove your
          only copy. Keep a separate backup.
        </p>
      </div>
    );
  return (
    <div className="notice">
      <PrivateTools />
      <p>
        This self-hosted SpendMeld service stores your name, email, login identifier or password hash,
        budget limits, recurring rules, transaction details, groups and payment confirmations to provide
        your ledger. Session identifiers and temporary hashed request counters support sign-in and abuse
        prevention.
      </p>
      <p>
        Phone sign-in sends your number and verification code to Twilio Verify when enabled. The server
        keeps your verified number for sign-in and invitations. A phone invitation stays inside
        SpendMeld. Other group members see only your display name and member ID for identification. A
        developer inbox uses fictional numbers and stores temporary codes in server memory.
      </p>
      <p>
        With Google sign-in, Google provides a verified email, name and account identifier. The mobile
        client uses the server you choose for this session. Members can see their group’s history,
        balances, member names and participant identifiers. Anyone with a valid invite can join. Personal
        entries stay outside the group. There is no advertising SDK or bank connection. Any report you
        share leaves the service under your control.
      </p>
      <p>
        Records stay on the server until deletion. Voiding keeps a historical row. To remove your
        account, open Account settings and choose Delete account, or use /delete-account on the website.
        Confirm with your password or a recent Google or phone-only login and the word DELETE. Personal
        records and credentials are removed. Shared amounts and dates remain under a former member
        identifier to preserve other users’ balances. Text entered by other people may still identify
        you.
      </p>
      <p>
        If the operator enables database backups, encrypted copies include account and financial records
        for everyone on this server. Copies taken before a deletion can retain those records until the
        operator's retention period ends. Ask the operator how long copies are kept.
      </p>
      <p>
        {import.meta.env.VITE_PRIVACY_CONTACT
          ? `Contact ${import.meta.env.VITE_PRIVACY_CONTACT}`
          : "This installation has no configured privacy contact. Contact the server operator."}
      </p>
      <p>
        {import.meta.env.VITE_PRIVACY_DETAILS ||
          "The operator must disclose hosting providers, access logs, backup retention and support procedures before public release."}
      </p>
    </div>
  );
}
export function PrivacyLink() {
  const [open, set] = useState(false);
  return (
    <>
      <button type="button" className="link" onClick={() => set(true)}>
        Privacy policy
      </button>
      {open && (
        <Modal title="SpendMeld privacy policy" close={() => set(false)}>
          <Privacy />
        </Modal>
      )}
    </>
  );
}
