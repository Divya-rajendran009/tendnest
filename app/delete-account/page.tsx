import type { Metadata } from "next";

// The public link for Google Play's Data safety form: how to delete a TendNest account without the app.
export const metadata: Metadata = {
  title: "Delete your TendNest account",
  description: "How to delete your TendNest account and what happens to your data.",
};

export default function DeleteAccountPage() {
  return (
    <main className="app">
      <article className="static-page">
        <a className="static-brand" href="/">TendNest</a>
        <h1>Delete your TendNest account</h1>
        <p>You can delete your TendNest account and its data at any time, in the app or on this website.</p>

        <a className="button-primary full-button" href="/#delete-account">Log in and delete my account</a>

        <h2>In the app</h2>
        <ol>
          <li>Open TendNest and log in with your phone number.</li>
          <li>Tap <strong>Account</strong>.</li>
          <li>Tap <strong>Delete account</strong> at the bottom, then <strong>Delete my account</strong>.</li>
        </ol>

        <h2>What we delete</h2>
        <ul>
          <li>Your phone number and name</li>
          <li>Addresses, exact locations and notes on your requests</li>
          <li>Your helper profile, skills and location, if you have one</li>
          <li>Your notifications, and comments in reviews you wrote or received</li>
          <li>Any request you haven&apos;t paid for yet</li>
        </ul>

        <h2>What we keep, without your details</h2>
        <ul>
          <li>Each past job&apos;s code, date, amount and payment status, for as long as accounting and tax rules require</li>
          <li>Star ratings, so helpers&apos; ratings stay fair</li>
        </ul>
        <p>None of this is linked to your phone number or name after you delete your account. If you log in again with the same number, you start a new, empty account.</p>

        <h2>Before you delete</h2>
        <ul>
          <li>Cancel any open request, or wait until it&apos;s finished.</li>
          <li>Helpers: finish or hand back any job you&apos;ve accepted. Earnings not yet paid out must be paid first, so you don&apos;t lose them.</li>
        </ul>
      </article>
    </main>
  );
}
