# Twiggy Genie

Food ordering through AI assistants: what a user may order, and how they agree to it.

## Language

### What can be ordered

**Orderable**:
Said of a restaurant that is currently taking orders. Its listed opening hours don't affect this.
_Avoid_: Open now, available

**Safe dish**:
A dish that fits the user's diet and contains none of their allergens or exclusions.
_Avoid_: Allowed, suitable

**Exclusion**:
An allergen the user rules out in conversation, for the current cart only. It adds to the allergens in their profile.
_Avoid_: Filter, temporary allergy

**Blocked line**:
A cart line that could be ordered when it was added but no longer can be.
_Avoid_: Invalid item, stale item

### Agreeing to an order

**Preview**:
The exact order shown to the user before they agree: dishes, quantities, prices, total, address and ETA.
_Avoid_: Quote, summary, checkout

**Confirmation**:
Permission to place one previewed order, once, for a short time.
_Avoid_: Approval, consent token

**Acknowledgement**:
The user's agreement to an exact total that is above their budget or above ₹2,000.
_Avoid_: Second confirmation, override
