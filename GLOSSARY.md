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

**Version**:
One of several forms of the same dish on a menu, such as Regular, Large or Combo. Two versions can share a name and still differ in
price, spice or time.
_Avoid_: Variant, size, duplicate

**Exclusion**:
An allergen the user rules out in conversation, for the current cart only. It adds to the allergens in their profile.
_Avoid_: Filter, temporary allergy

**Mentioned allergy**:
An allergen the user brought up in a conversation with Genie. It holds until that conversation ends, and becomes an exclusion on every
cart in it. It is not saved in the profile unless the user chooses to.
_Avoid_: Chat allergy, session allergy

**Blocked line**:
A cart line that could be ordered when it was added but no longer can be.
_Avoid_: Invalid item, stale item

### Agreeing to an order

**Stated budget**:
A limit the user names in a conversation for the total of the current order. It can lower the budget in their profile, never raise it.
_Avoid_: Price filter, max price

**Consent**:
The user's explicit yes to a preview they have already seen. A yes with a change is an edit, not consent.
_Avoid_: Approval, go-ahead

**Preview**:
The exact order shown to the user before they agree: dishes, quantities, prices, total, address and ETA.
_Avoid_: Quote, summary, checkout

**Confirmation**:
Permission to place one previewed order, once, for a short time.
_Avoid_: Approval, consent token

**Acknowledgement**:
The user's agreement to an exact total that is above their budget or above ₹2,000.
_Avoid_: Second confirmation, override

### After ordering

**Active order**:
An order that has been neither delivered nor cancelled.
_Avoid_: Current order, open order, live order

**Usual**:
What a user keeps ordering from one restaurant: dishes that are in at least two of their orders there. Suggested, never ordered without
consent.
_Avoid_: Favourite, preference, reorder
