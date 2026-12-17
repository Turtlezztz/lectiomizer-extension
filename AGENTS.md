# Lectiomizer – noter til agenter

## Før hver release

1. `git fetch && git rebase origin/main`. `npm run release` signerer Firefox-buildet på AMO før den pusher, og
   AMO signerer aldrig samme versionsnummer to gange – fejler pushet, er versionen brændt.
2. Hæv `version` i `package.json`.
3. **Opdatér `CHANGELOG.md`** med en sektion `## <version>` øverst (under indledningen). Den bliver vist for
   eleverne i dialogen "Nyt i Lectiomizer" efter opdateringen (`src/features/whatsnew`), og
   `npm run release` stopper, hvis sektionen mangler.
   - Læs `git log v<forrige version>..HEAD` og skriv det, eleverne mærker – ikke commit-beskederne.
   - Dansk, kort, én linje pr. punkt, skrevet til eleven ("Du kan nu …"). Ingen markdown ud over `- `.
   - Udelad hjemmesiden (`website/`), serveren (`server/`), refaktorering, tests og byggescripts.
     Er der intet, eleverne mærker, så skriv fx "- Små rettelser og forbedringer."
4. Commit, og kør så `npm run release`.

## Pull requests

- Brug `.github/pull_request_template.md` til PR-beskrivelsen: alle overskrifter og hele tjeklisten.
  Sæt kun kryds ved det, der er sandt. Licens-punktet og "står inde for koden" er bidragyderens egne
  erklæringer, så dem krydser du ikke af for dem.
- Repoet har ingen Prettier-config, så kør ikke `prettier --write`. Det formaterer hele filer om og
  giver en kæmpe diff. Følg i stedet stilen i filen, du retter i.
