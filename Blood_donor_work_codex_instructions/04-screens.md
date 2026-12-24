# Step 04: Screens

Reuse existing layout, components and navigation. Mobile-friendly.

- **Request blood**: short form, then the requester's requests with responses and Fulfilled/Cancel buttons.
- **Donate**: donor profile, availability toggle, matching requests, "I can donate" button.
- **Hospital**: a section in the existing hospital dashboard listing open requests, with units input and submit.

Each list needs loading, empty and error states. Disable submit buttons while sending.
Update lists the same way the ambulance flow already does. Do not add a new realtime system.

## Done when
- The full flow works in the UI for requester, donor and hospital.
- The disclaimer line from the overview is shown.
