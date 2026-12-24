# Step 03: Backend

Follow the existing API style. Only these operations:
1. Donor: create/update own profile, including availability.
2. Requester: create a request.
3. Donor: list open requests matching own group and city (only if available).
4. Hospital: list open requests.
5. Donor or hospital: respond to an open request (donor = 1 unit).
6. Requester: view own requests with responses.
7. Requester: mark own request fulfilled or cancelled.

Reject: invalid blood group, units below 1, missing fields, duplicate response, response to a closed request, wrong role, another user's request.

## Done when
- All seven operations work.
- Each rejection case above has been tried and is refused.
- No donor phone number appears in any response it should not.
