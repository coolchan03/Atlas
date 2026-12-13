# Personal CRM

Platform: Both

## Done (first draft)
- `src/crm/contacts.ts`: people, notes (newest 40), dated next steps, check-in every N days, who is due, find by name.
- `src/crm/contactStore.ts`: saved on the device (500 people at most).
- `src/crm/crmTool.ts`: the `people_crm` chat tool (add, log, next, show, list, due). Off by default; "People to keep in touch with" in the tool groups.
- `src/crm/PeopleScreen.tsx` and a Home tile: add a person, see who is due first, log what was said.
- Tests: `__tests__/unit/crm/crm.test.ts`, `__tests__/rntl/peopleScreen.test.tsx`.

- Edit a person on the screen (`PersonEditor`): role, next step, its date (YYYY-MM-DD, checked), and how often to check in.

## Still to do
- A reminder when someone is due (a scheduled task that reads the due list).
- Fill people from a chat the person picks, with a review step before saving.
- Back up and restore with the rest of the app.
