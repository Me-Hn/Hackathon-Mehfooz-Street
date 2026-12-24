# Step 02: Data model

Follow existing database conventions. Adapt names to match the codebase.

- **Donor profile**: user, blood group, city, phone, is_available.
- **Blood request**: requester, blood group, units (1 or more), hospital/location, city, contact phone, status, created time.
- **Blood response**: request, responder (donor or hospital), units offered, created time. Unique per request and responder.

Reuse existing user and hospital records. Do not duplicate them. If users already have a phone or city, use those fields.

## Done when
- The additive migration (or schema change) runs on the existing database.
- Existing data and the ambulance flow are unaffected.
