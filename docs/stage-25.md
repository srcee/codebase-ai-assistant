# Stage 25 — Heart of Gold Theme and Character Voices

**Goal:** Give the web UI a switchable naming theme from _The Hitchhiker's Guide to the Galaxy_, and let the chat speak as Marvin and the software factory as Eddie, each behind its own toggle. Names and voices are presentation only: routes, contracts, the database schema, env variables, and code keep their current names.

**Status:** Planned.

**Prerequisites:** Stage 21. Independent of Stages 22 to 24. Eddie's voice ships with SF Stage 7 ([sf-stage-7.md](software-factory/sf-stage-7.md)), which reuses the persona rules from this stage.

## Naming themes

| Term key            | Plain theme           | Heart of Gold theme |
| ------------------- | --------------------- | ------------------- |
| `product`           | Codebase AI Assistant | Heart of Gold       |
| `chat`              | Chat                  | Marvin              |
| `factory`           | Software factory      | Eddie               |
| `privacy.local`     | Private               | Earth               |
| `privacy.shareable` | Public                | Galaxy              |

Heart of Gold is the ship; Marvin is its gloomy android with a brain the size of a planet; Eddie is its relentlessly cheerful shipboard computer. Earth is the one small place where private things stay, and Galaxy is everywhere else.

## Steps

1. Theme dictionary (`apps/web` only):
   - One module maps each term key to its label per theme, including derived forms used in copy (for example "Earth project", "Galaxy projects", "Ask Marvin", "Eddie is working on 3 issues").
   - Every UI label for these terms reads from the dictionary: the header, navigation, page titles, the document title, privacy badges and the privacy-mode dialog, empty states, and errors shown to the user. No component hard-codes them.
   - The theme does not change values sent to or received from the API. The privacy-mode dialog still sends `local` or `shareable`, and the confirmation still asks for the project name.
   - Adding a theme means adding one dictionary entry; a type check makes every theme define every key.
2. Theme switch:
   - Settings and the header menu get a naming theme picker (Plain, Heart of Gold), stored in `localStorage` like the color theme. The default is Heart of Gold.
   - Switching updates the UI at once, without a reload.
3. Persona rules (shared with Eddie):
   - A persona is a short style instruction held on the server, chosen from a closed list (`none`, `marvin`, later `eddie`). Clients send only the persona id, validated with zod in `libs/shared/contracts`; they can never send persona text.
   - The persona instruction goes into the system prompt only, before and outside the evidence boundaries. Retrieved content or user messages cannot switch or change it.
   - A persona changes tone and phrasing only. It never changes facts, numbers, citations, abstention, refusals, warnings, or code. Code blocks, citations, and quoted evidence are never restyled.
   - Persona prompts describe the character's traits in our own words and never quote the books, the radio series, or the films. UI copy for the theme is original as well.
4. Marvin's voice for the chat:
   - The chat request gets an optional `persona` field (`none` or `marvin`, default `none`). Each assistant message stores the persona it was written with (`messages.persona`, text with a CHECK constraint, through a generated migration).
   - The chat header in the Heart of Gold theme shows a "Marvin's voice" toggle, stored in `localStorage` and sent with each turn. Switching to the Plain theme hides the toggle and sends `none`.
   - The persona instruction is short, so it fits the local chat model's context next to the evidence.
5. Evaluation: run the chat evaluation (Stage 18 report format) with the persona off and on. Citation validity, groundedness, and abstention with the persona on must stay within noise of the persona off; otherwise the persona prompt is changed until they do.
6. Update the README: the naming themes, the voice toggle, and the note that names and voices are presentation only.

## Tests

- **Dictionary:** every theme defines every key (type check plus a unit test); both themes render the header, project pages, privacy badges, and chat with the right labels.
- **Contracts:** the privacy-mode dialog sends `local` and `shareable` in both themes; the chat request rejects an unknown persona id or persona text.
- **Prompt:** with `marvin`, the persona instruction sits in the system prompt outside the evidence boundaries; with `none` the prompt is unchanged from today's; a retrieved chunk that asks to change the persona or drop citations does not.
- **Answers:** with the persona on, citations are still validated and abstention still triggers on weak evidence (synthetic fixtures).
- **Storage:** each assistant message records its persona; the theme and toggle survive a reload.
- **Logs:** persona prompts and answers are never logged; the persona id may be.

## Definition of Done

- The UI reads "Heart of Gold", "Marvin", "Eddie", "Earth", and "Galaxy" in the Heart of Gold theme and the plain names in the Plain theme, switchable at any time, with no change to the API, schema, or env names.
- With Marvin's voice on, answers sound like Marvin and keep their citations and abstentions; the evaluation shows no loss beyond noise.
- Lint, test, and build pass for `web`, `api`, and every touched lib.

## Out of scope

- Renaming the repository, Nx projects, packages, Docker images, or the MCP server. That comes at the end, as its own change, once the features are done.
- Voices in anything that leaves the UI: GitHub comments, PR descriptions, specs, reviews, commit messages, exported knowledge, MCP responses, and logs stay neutral.
- Text-to-speech.
