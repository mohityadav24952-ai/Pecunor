# Official documents used by the case assistant

All were opened on 2026-12-26. The repository holds **no official text**: only short notes in our own words, with a link and the
exact section number, in `server/assistant/documents.json`. The notes are study notes, not legal advice. Read the official page
for the exact wording.

| Document | Version | Link | Reuse terms |
|---|---|---|---|
| Reserve Bank of India (Commercial Banks – Know Your Customer) Directions, 2025. Number RBI/DOR/2025-26/169, dated 28 November 2025 | Updated as on 27 November 2026 | [rbi.org.in](https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=13141) | The RBI website disclaimer allows accurate reproduction with the RBI named as source. Notes only, to treat all sources alike |
| Prevention of Money-laundering (Maintenance of Records) Rules, 2005 | Text on the FIU-IND website, which names the Third Amendment Rules, 2023 | [fiuindia.gov.in](https://fiuindia.gov.in/files/AML_Legislation/notification.html) | The FIU-IND website policy allows free reuse only for some purposes, such as non-commercial research and private study. Not clearly allowed here, so notes and link only |
| Obligations of Entities in Financial Sector under the Prevention of Money Laundering Act, 2002 (FIU-IND brochure) | Version 2.0, no date printed | [fiuindia.gov.in](https://fiuindia.gov.in/pdfs/downloads/Brochures%20on%20FIU.pdf) | Same FIU-IND policy: notes and link only |

## Points to know
- The 2025 RBI Directions replaced the older 2016 Master Direction for commercial banks (paragraph 80). Many websites still
  quote the old one.
- The RBI and FIU-IND texts do not fully agree on the reporting time. Rule 8(2) on the FIU-IND website says "promptly". The FIU-IND
  brochure and questions page also give seven working days. The notes use only "promptly", from the Rules.
- **Left out on purpose:** the FIU-IND guidelines for trust and company service providers. They are for other companies, and the pages
  are marked confidential.
- When a document changes, a person must open the link, compare the notes and change the version and access date.

## Word table for meaning-based search
`server/assistant/words.npz` was made from [potion-base-8M](https://huggingface.co/minishlab/potion-base-8M) by Minish, MIT licence, revision
`bf8b056651a2c21b8d2565580b8569da283cab23`, with `scripts/build_word_vectors.py`. It keeps 21,719 English words with 64 small
numbers each. The licence text is in `server/assistant/WORDS_LICENSE.txt`.
