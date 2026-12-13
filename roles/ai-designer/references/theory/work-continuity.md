# Keeping the user's place and intent

Use these comparisons for live lists, editors, nested controls and decisions that can outlast the view where they began. Pick the case where changing one condition would make the same behavior helpful or harmful.

## Reading a view that changes

In a live activity log, someone at the latest entry may want to follow new entries. Someone reading an earlier failure needs that line to stay in place. Try both readers with the same arriving entry. Offer a way back to the latest entry when following is paused. If reading a nested list independently, scrolling it to the end should not also move the enclosing document.

For older items inserted above, follow one identifiable sentence before and after insertion. Preserving its position on screen may require changing the numeric scroll offset. When a section containing that sentence folds, keep a meaningful surviving neighbor in view. For an intentional jump to a search result, moving to the requested destination is the correct outcome.

## Acting on an object that may change

Open a row action on order B while order A is selected. Reorder the list and complete the action. It must still name and affect B, or close if B is gone. Now change the price or quantity of B while an approval is open. The object is still B, but what the person was deciding has changed. Show the new terms and require a decision on them. A change unrelated to the decision, such as a neighboring row's timestamp, is no reason to discard a valid choice.

Try two ways of activating the same action in quick succession. A click followed by Enter while submission is pending should produce one operation. A late result for B should never clear C's draft or label C as saved. In a bulk action with mixed results, keep completed items identifiable and scope any repeat action to the items that still need it.

## Preserving an edit and its meaning

Type a draft, select a word, then change the layout or open and dismiss a helper. Type again. The selected word should be replaced if the edit continued. Merely seeing the old characters on screen cannot establish that the selection and focus survived. If insertions arrive asynchronously, try editing or switching documents while waiting. Offer the returned material for deliberate insertion when its original insertion point is stale.

Identify when the user can safely move on. A rejected submit should leave the text and supporting attachments available. An acknowledged submit can clear its own draft. If a later edit was permitted during the wait, preserve it. For a restored record, distinguish a saved decision from an editable pending request so inspecting history cannot repeat the operation.

## Giving a gesture one owner

With a help popover open above a form, use Escape to close the help. The form and its draft should still be there. With a text input method active, use Enter to accept a candidate. Form submission should remain available as a separate action. Try Enter again on the focused submit control and verify exactly one submission. Apply the same reasoning to Copy with selected text inside an actionable row. Keep the native editing behavior where the gesture belongs to the text.

Use the actual interaction route when the deliverable runs. For a written spec, identify the starting state, the intervening change and what the next action applies to. For a static image, report only the state it depicts.
