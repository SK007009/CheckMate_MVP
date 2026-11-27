import { PageSection, PageShell } from '../components/PageShell';
import { AUDIT_DISCLAIMER } from '../lib/complianceJudge';

export function DisclaimerPage() {
  return (
    <PageShell
      eyebrow="Disclaimer"
      title="An audit flag is a question, not a verdict."
      intro="CheckMate is an educational calculator with a compliance lens. It is not a law firm, a lender, an investment adviser or a regulator, and nothing it prints is a formal determination."
    >
      <div className="border-l-2 border-amber-400/50 pl-4 text-[13px] leading-relaxed text-amber-200/90">
        <p className="font-semibold text-amber-200">{AUDIT_DISCLAIMER}</p>
        <p className="mt-2">
          Every flag is generated from numbers read off a screenshot and arithmetic applied to them.
          A merchant may have disclosed the same cost elsewhere on the page, in a Key Fact Statement
          or in an email you did not upload — CheckMate cannot see that, and does not claim it does
          not exist.
        </p>
      </div>

      <PageSection title="Not an adviser, lender or authority">
        <ul className="space-y-2.5">
          {[
            'CheckMate is not a SEBI-registered investment adviser, research analyst or portfolio manager.',
            'CheckMate is not an NBFC, bank, lending service provider or credit bureau, and it arranges no credit.',
            'CheckMate is not a legal authority and cannot establish that a merchant violated any law or regulation.',
            'Scores, APR figures and pattern labels are estimates of disclosure quality, computed from the numbers you approved.',
          ].map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
              <span className="text-[12.5px] leading-relaxed text-slate-300">{item}</span>
            </li>
          ))}
        </ul>
      </PageSection>

      <PageSection title="Verify against the issuer's own disclosure">
        <p>
          For a credit-card EMI the governing rule is the RBI Master Direction on Credit Card and
          Debit Card — Issuance and Conduct, which requires the issuer to disclose the rate of
          interest and every charge up front; credit-card receivables sit outside the Key Facts
          Statement rules for retail loans. The issuer's statement, welcome kit and MITC, not this
          screen, remain the authoritative record of what you owe. If CheckMate and the issuer
          disagree, the issuer's disclosure wins and the screenshot is probably an incomplete view of
          the offer.
        </p>
        <p>
          Before acting on a finding, confirm the tenure, processing fee and whether GST on interest
          was already included in the instalment. Those three fields explain almost every
          disagreement between a banner and a bill.
        </p>
      </PageSection>

      <PageSection title="Trademarks and sample data">
        <p>
          Merchant names, logos and plan wording visible in bundled sample screenshots — Amazon,
          Flipkart, MakeMyTrip and lender names such as HDFC or Flipkart Axis — are the trademarks of
          their respective owners. They appear strictly for educational demonstration of a public
          checkout flow, with no endorsement, partnership or affiliation implied.
        </p>
        <p>
          The bundled samples are anonymised illustrations, and any figures shown in them are
          examples rather than quotes for a live product.
        </p>
      </PageSection>

      <PageSection title="No warranty">
        <p>
          The tool is provided as-is. Arithmetic is unit-tested, but screenshots can be misread,
          offers change without notice, and rules are amended. CheckMate accepts no liability for a
          decision taken on the basis of an automated flag; use it to ask better questions of your
          lender, not to replace their answers.
        </p>
      </PageSection>
    </PageShell>
  );
}
