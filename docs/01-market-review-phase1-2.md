# Dawai (دوائي): Problem & Market Review, Phase 1–2

Date: 2026-12-04 · Project type: **B, own product** · Depth: short (small product, public launch, zero budget)

Labels: FACT · INFERENCE · ASSUMPTION · UNKNOWN

## Known givens

- FACT: A working PWA already exists (repo `jdf55/curative`, live at curative-chi.vercel.app). It runs on one HTML file, stores everything in localStorage, and only sends reminders while the page is open.
- FACT: The owner wants a public launch, even if only to a few users. The UI/UX has to feel professional.
- FACT: The owner wants to spend nothing on hosting or AI.
- FACT: The four features he asked for:
  1. An agentic assistant
  2. Prescription and medicine photo upload with extraction
  3. An adherence coach
  4. Drug-interaction warnings

## Phase 1: Problem definition

1. **The problem, in the customer's words.** "I take more than one medicine on different schedules. I forget doses or can't remember whether I already took one, and I'm never sure whether my medicines are safe to take together."

2. **Who has this problem.**
   - INFERENCE: An adult in Saudi Arabia on 2+ concurrent medicines. The pain comes in the evening, or when a routine breaks (travel, Ramadan, work shifts).
   - INFERENCE: A second user is a family member, usually a son or daughter, managing a parent's medicines.

3. **How people solve it today.**
   - FACT: Phone alarms, memory, and paper boxes or pill organisers.
   - FACT: Sehhaty lists "Medication and Treatment Management" and shows a user's prescriptions. Whether it sends dose reminders is UNKNOWN; the MoH sources found did not confirm it.
   - FACT: Global reminder apps such as Medisafe and MyTherapy, plus many small App Store apps.
   - FACT: An App Store app is already named **"Dawai - Medication Reminder"** (id6779319540), and another is called "DawaTime". This name conflict needs checking before launch.

4. **Why current solutions fall short.**
   - INFERENCE: Alarms don't record what was taken.
   - FACT: Medisafe's interaction warnings are described as US-only, and its premium tier costs USD 39.99 a year (AED 99.99 in the UAE store).
   - ASSUMPTION: Most apps feel translated rather than natively Arabic.
   - ASSUMPTION: No app reads an Arabic prescription or box photo well.

5. **How painful it is: REAL BUT TOLERATED.**
   - FACT: Saudi studies report non-adherence of 38.8% in hypertension patients and 67.9% in older patients in Al-Madinah (2023).
   - INFERENCE: The problem is common, but most people tolerate it with alarms, so it isn't "hair on fire".

6. **How often, and what it costs.**
   - INFERENCE: It comes up every day, on every dose.
   - FACT: Studies link missed doses to worse outcomes for chronic disease. The cost to the user is health, not money.

7. **Evidence the problem is real.**
   - FACT: The academic studies above.
   - FACT: The owner built this app twice: Dawai, plus the Lubna tracker that a real user used.
   - UNKNOWN: Whether anyone outside his circle would install it and keep using it. No user interviews exist yet.

## Phase 2: Target market and customer

1. **Primary segment.**
   - ASSUMPTION: Arabic-speaking adults in KSA aged 25–45 who manage their own or a parent's medicines and are comfortable installing a web app.

2. **Buyer vs user.**
   - INFERENCE: Free for now, so the buyer doesn't apply yet. The user is the patient or a caregiver.

3. **Secondary segment.**
   - INFERENCE: Caregivers following a parent's doses remotely. This needs accounts and sharing, so it comes later.

4. **Excluded.**
   - Hospitals and pharmacies: B2B, regulated, and need integrations.
   - Clinical decision support for doctors.
   - Children's dosing.

5. **Market size.** Not meaningful for a free launch. The real targets are users and retention:
   - ASSUMPTION: 50–300 users in year one, through his own network, university, the AI Club and social media.
   - ASSUMPTION: Price is SAR 0.

6. **Channel.**
   - INFERENCE: WhatsApp and Instagram shares, the university, and the club. A web PWA can launch with no App Store review.

7. **Demand pattern.**
   - INFERENCE: Steady, with spikes at Ramadan (dose times shift around iftar and suhoor) and in flu season.

8. **Local context.**
   - INFERENCE: The app must be RTL Arabic first, show Hijri and Gregorian dates, and handle Ramadan schedules.
   - INFERENCE: Trust signals need a clear "not medical advice" message and a privacy statement.
   - INFERENCE: Medication data is **sensitive personal data under PDPL**.

## Assumptions that could change the conclusion

| # | Assumption | Why it matters |
|---|---|---|
| A1 | Zero cost is possible for AI vision and an agent at 50–300 users | Free AI tiers have rate limits, and some use your data for training. That matters for health data. |
| A2 | Interaction warnings can come from a free, trustworthy source | Free databases (US NLM / openFDA) use US brand names in English. Saudi brand names would need mapping. A wrong warning is a safety risk. |
| A3 | A public health app needs no SFDA or MoH registration | Interaction warnings may count as a "medical device software" function. This is UNKNOWN until checked. |
| A4 | Users accept an account (or no account) | No account means data stays on the phone and there's no PDPL hosting burden. Accounts give sync but make storing health data your responsibility. |
| A5 | The name "Dawai" is free to use | The App Store conflict above. |

## Questions for Yousef (only the ones that change the plan)

1. **Accounts?** (a) No accounts: data stays on the phone, and AI calls send only the current question or photo. (b) Accounts with cloud sync, which makes health data your PDPL responsibility.
2. **Interaction warnings:** OK to launch v1 with *"informational only, confirm with your pharmacist"* wording, using a free US database for generic names? Or drop it from v1 until the SFDA question is answered?
3. **Free AI that may train on inputs:** acceptable if users are told and photos are never stored? Or must it be a provider that doesn't train on data, even if that costs a little later?
4. **Keep the name دوائي / Dawai**, or consider a new name given the App Store conflict?

**Gate:** I stop here. Answer the questions, then say **"Proceed to Market Analysis"** (Phase 3–7). The Architecture Review comes after that.

## Sources

- [Non-adherence among geriatric patients, Al-Madinah (2023)](https://pmc.ncbi.nlm.nih.gov/articles/PMC10630004/)
- [Medication non-adherence, Makkah region (2022)](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9607277/)
- [Medication adherence in chronic diseases, Saudi Arabia](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9408114/)
- [Sehhaty on Google Play](https://play.google.com/store/apps/details?id=com.lean.sehhaty)
- [MoH Medicines & Prescriptions guide](https://www.moh.gov.sa/en/eServices/cards/Documents/Medicines-Prescriptions-EN.pdf)
- [Medisafe, App Store (UAE)](https://apps.apple.com/ae/app/id573916946)
- [Medisafe, App Store (US)](https://apps.apple.com/app/id573916946)
- [Existing "Dawai - Medication Reminder" app](https://apps.apple.com/app/id6779319540)
